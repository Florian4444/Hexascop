// Calcul du « reste à vivre » d'un ménage : salaires − impôt sur le revenu − loyer + aides au logement − carburant − dépenses courantes
// (ajustées selon la zone de prix et la taille du ménage). Capacité d'achat immobilier selon la règle du HCSF.
import type { Communes, Departement, Meta } from './data';
import { impotMensuelFoyer } from './impot';
import { aidesLogement, raisonSansAides, type AidesLogement, type ZoneApl } from './aides-logement';

export type Logement = 'app' | 'mai';
export type Carburant = 'gazole' | 'e10';

export type Menage = 'seul' | 'couple';

export interface Params {
  /** Composition du ménage : une personne seule ou un couple (marié ou pacsé pour l'impôt), et ses enfants à charge. */
  menage: Menage;
  enfants: number;
  salaire: number;
  /** Salaire net du second adulte d'un couple (0 : sans revenu d'activité) ; en mode « local », celui des emplois locaux. */
  salaire2: number;
  /** « perso » : le salaire saisi ; « local » : le salaire net moyen de chaque lieu (Insee). */
  salaireMode: 'perso' | 'local';
  logement: Logement;
  surface: number;
  /** Kilomètres en voiture par mois, hors trajets domicile-travail quand un lieu de travail est choisi. */
  km: number;
  /** Jours de trajet domicile-travail par mois (aller et retour), quand un lieu de travail est choisi. */
  jours: number;
  carburant: Carburant;
  conso: number; // L/100 km
  panierBase: number; // €/mois au niveau de prix de référence
  /** Déduire l'impôt sur le revenu estimé (foyer du ménage, barème le plus récent). */
  impot: boolean;
  /** Ajouter les aides personnelles au logement estimées (locataire du parc privé). */
  aides: boolean;
  /** Achat : apport personnel (€) et durée du crédit (années, 25 au plus selon le HCSF). */
  apport: number;
  duree: number;
}

/** Échelle d'équivalence de l'Insee (OCDE modifiée) : 1 pour le premier adulte, 0,5 pour le second,
 * 0,3 par enfant de moins de 14 ans. Les dépenses courantes d'une personne seule sont multipliées par ce nombre. */
export function unitesConsommation(p: Pick<Params, 'menage' | 'enfants'>): number {
  return 1 + (p.menage === 'couple' ? 0.5 : 0) + 0.3 * Math.max(0, p.enfants);
}

/** Libellé court du ménage : « personne seule », « couple avec 2 enfants »… */
export function libelleMenage(p: Pick<Params, 'menage' | 'enfants'>): string {
  const e = p.enfants > 0 ? ` avec ${p.enfants} enfant${p.enfants > 1 ? 's' : ''}` : ' sans enfant';
  return p.menage === 'couple' ? `couple${e}` : p.enfants > 0 ? `parent seul${e}` : 'personne seule';
}

/** Seuil retenu pour choisir l'indicateur ANIL T1-T2 ou T3 et plus. */
export const SEUIL_T12_M2 = 55;

/** Trajet en voiture vers le lieu de travail (OSRM, sans embouteillages) ; null : au-delà de la durée calculée. */
export interface Trajet { min: number; km: number }

export interface Detail {
  /** Revenus d'activité nets du ménage (somme des salaires). */
  salaire: number | null;
  /** Salaire de chaque adulte qui en perçoit un. */
  salaires: number[] | null;
  /** Unités de consommation appliquées aux dépenses courantes. */
  uc: number;
  salaireSource: 'perso' | 'commune' | 'epci' | 'departement' | null;
  /** Impôt sur le revenu mensuel moyen ; 0 si le calcul est désactivé. */
  impot: number | null;
  loyerM2: number | null;
  loyer: number | null;
  /** Aides au logement mensuelles estimées ; 0 si le calcul est désactivé, null si elles ne peuvent être estimées. */
  aides: number | null;
  /** Détail du calcul (commune) ; zone des aides au logement ; raison quand elles ne sont pas estimées. */
  aidesDetail?: AidesLogement | null;
  zoneApl?: ZoneApl | null;
  /** Zones de la commune (plusieurs pour une commune nouvelle à cheval sur plusieurs zones). */
  zonesApl?: ZoneApl[];
  aidesRaison?: string | null;
  indicateur: 'app12' | 'app3' | 'mai';
  carbuPrix: number | null;
  carbuLibelle: string;
  /** Kilomètres en voiture par mois retenus pour le carburant (trajets domicile-travail compris). */
  kmMois: number;
  /** Trajet vers le lieu de travail : undefined sans lieu de travail, null s'il est trop loin. */
  trajet?: Trajet | null;
  /** Part des kilomètres du mois due aux trajets domicile-travail. */
  kmTrajets: number;
  carbu: number | null;
  panierCoef: number | null;
  panier: number | null;
  rav: number | null;
  manque: string[];
}

/** Salaires du ménage à partir du salaire du premier adulte (saisi ou local). */
function salairesMenage(p: Params, s1: number | null): number[] | null {
  if (s1 == null) return null;
  if (p.menage !== 'couple') return [s1];
  const s2 = p.salaireMode === 'local' ? (p.salaire2 > 0 ? s1 : 0) : p.salaire2;
  return s2 > 0 ? [s1, s2] : [s1];
}

/** Lieu, au sens des aides au logement : département et zone (commune), ou parts de la population par zone (département). */
type LieuAides = { dep: string; zone: number | null } | { dep: string; parts: Partial<Record<ZoneApl, number>> | null };

function aidesDuLieu(p: Params, salaires: number[] | null, loyer: number | null, lieu: LieuAides): Pick<Detail, 'aides' | 'aidesDetail' | 'zoneApl' | 'zonesApl' | 'aidesRaison'> {
  if (!p.aides) return { aides: 0 };
  if (salaires == null || loyer == null) return { aides: null };
  const raison = raisonSansAides(lieu.dep, p.enfants);
  if (raison) return { aides: null, aidesRaison: raison };
  const m = { couple: p.menage === 'couple', enfants: p.enfants, salaires, loyer, dom: lieu.dep.startsWith('97') };
  if ('zone' in lieu) {
    if (lieu.zone == null) return { aides: null, zoneApl: null, aidesRaison: 'zone des aides au logement inconnue' };
    // Commune nouvelle à cheval sur plusieurs zones (23 : zones 2 et 3) : montant retenu seulement s'il est le même partout.
    const zones = String(lieu.zone).split('').map(Number) as ZoneApl[];
    const parZone = zones.map((z) => aidesLogement({ ...m, zone: z }));
    if (parZone.some((a) => a.montant !== parZone[0].montant)) {
      return { aides: null, zoneApl: null, aidesRaison: `commune à cheval sur les zones ${zones.join(' et ')}, montant selon le quartier` };
    }
    return { aides: parZone[0].montant, aidesDetail: parZone[0], zoneApl: zones.length === 1 ? zones[0] : null, zonesApl: zones };
  }
  // Département : moyenne des aides de chaque zone, pondérée par la population qui y vit.
  const parts = Object.entries(lieu.parts ?? {}) as [string, number][];
  if (!parts.length) return { aides: null, aidesRaison: 'zone des aides au logement inconnue' };
  const tot = parts.reduce((t, [, w]) => t + w, 0);
  return { aides: parts.reduce((t, [z, w]) => t + (w / tot) * aidesLogement({ ...m, zone: Number(z) as ZoneApl }).montant, 0) };
}

function finish(p: Params, sal: { v: number | null; src: Detail['salaireSource'] }, loyerM2: number | null, indicateur: Detail['indicateur'], carb: Departement['carburant'], coef: number | null, lieu: LieuAides, trajet?: Trajet | null): Detail {
  const manque: string[] = [];
  // Trajets domicile-travail : aller et retour, chaque jour de trajet du mois.
  const kmTrajets = trajet ? 2 * trajet.km * p.jours : 0;
  if (trajet === null) manque.push('trajet');
  const kmMois = p.km + kmTrajets;
  if (sal.v == null) manque.push('salaire');
  const salaires = salairesMenage(p, sal.v);
  const total = salaires ? salaires.reduce((a, b) => a + b, 0) : null;
  const impot = salaires == null ? null : p.impot ? impotMensuelFoyer(salaires, { couple: p.menage === 'couple', enfants: p.enfants }) : 0;
  const loyer = loyerM2 != null ? loyerM2 * p.surface : null;
  if (loyer == null) manque.push('loyer');
  const aides = aidesDuLieu(p, salaires, loyer, lieu);
  if (aides.aides == null && salaires != null && loyer != null) manque.push('aides');

  let carbuPrix: number | null = null;
  let carbuLibelle = p.carburant === 'gazole' ? 'gazole' : 'SP95-E10';
  if (kmMois > 0) {
    if (p.carburant === 'gazole') carbuPrix = carb?.gazole ?? null;
    else {
      carbuPrix = carb?.e10 ?? null;
      // Pas d'E10 dans le flux (Corse) : SP95 affiché sous son propre nom, jamais en silence.
      if (carbuPrix == null && carb?.sp95 != null) { carbuPrix = carb.sp95; carbuLibelle = 'SP95 (E10 indisponible)'; }
    }
  }
  // Lieu de travail trop loin : le carburant n'est pas calculé (jamais réduit aux seuls autres kilomètres).
  const carbu = trajet === null ? null : kmMois > 0 ? (carbuPrix != null ? (kmMois * p.conso * carbuPrix) / 100 : null) : 0;
  if (carbu == null && trajet !== null) manque.push('carburant');

  const uc = unitesConsommation(p);
  const panier = coef != null ? p.panierBase * coef * uc : null;
  if (panier == null) manque.push('panier');
  const rav = manque.length ? null : total! - impot! - loyer! + aides.aides! - carbu! - panier!;
  return { salaire: total, salaires, uc, salaireSource: sal.v == null ? null : sal.src, impot, loyerM2, loyer, ...aides, indicateur, carbuPrix, carbuLibelle, kmMois, trajet, kmTrajets, carbu, panierCoef: coef, panier, rav, manque };
}

const indicateurOf = (p: Params): Detail['indicateur'] =>
  p.logement === 'mai' ? 'mai' : p.surface < SEUIL_T12_M2 ? 'app12' : 'app3';

/** loyerForce : loyer au m² à utiliser à la place de l'estimation centrale (bornes de la fourchette d'estimation). */
export function calcCommune(i: number, c: Communes, dep: Departement | undefined, meta: Meta, p: Params, trajet?: Trajet | null, loyerForce?: number): Detail {
  const ind = indicateurOf(p);
  const loyerM2 = loyerForce ?? (ind === 'mai' ? c.lm[i] : ind === 'app12' ? c.la12[i] : c.la3[i]);
  const zone = meta.panier.zones[c.zones[c.z[i]]];
  // Salaire local : celui de la commune, sinon de l'intercommunalité, sinon du département, toujours signalé comme tel.
  const sal = p.salaireMode === 'perso' ? { v: p.salaire, src: 'perso' as const }
    : c.sal[i] != null ? { v: c.sal[i], src: 'commune' as const }
    : c.salx[i] != null ? { v: c.salx[i], src: 'epci' as const }
    : { v: dep?.salaire ?? null, src: 'departement' as const };
  // Zone des aides au logement : colonne absente des données publiées avant leur prise en compte.
  const za = c.za ? c.za[i] : null;
  return finish(p, sal, loyerM2, ind, dep?.carburant ?? null, zone ? 1 + zone.ecart_pct / 100 : null, { dep: c.dep[i], zone: za }, trajet);
}

export function calcDepartement(d: Departement, meta: Meta, p: Params): Detail {
  const ind = indicateurOf(p);
  const loyerM2 = d.loyer[ind];
  // Coefficient de panier pondéré par la population des zones du département.
  const parts = Object.entries(d.zones);
  const coef = parts.length ? parts.reduce((s, [z, w]) => s + w * (1 + meta.panier.zones[z].ecart_pct / 100), 0) : null;
  const sal = p.salaireMode === 'perso' ? { v: p.salaire, src: 'perso' as const } : { v: d.salaire ?? null, src: 'departement' as const };
  return finish(p, sal, loyerM2, ind, d.carburant, coef, { dep: d.code, parts: d.zonesApl ?? null });
}

/** Estimation de loyer fragile au sens fort : modèle peu explicatif (1) ou intervalle de prédiction large (4).
 * Le seul manque d'annonces (2) touche la grande majorité des communes rurales : il appelle la prudence, pas l'exclusion. */
export const FRAGILE_FORT = 5;

/** Bits de fragilité ANIL pour l'indicateur de loyer utilisé. */
export function fragilite(i: number, c: Communes, p: Params): number | null {
  const ind = indicateurOf(p);
  return ind === 'mai' ? c.fm[i] : ind === 'app12' ? c.fa12[i] : c.fa3[i];
}

// ——— Achat : capacité d'emprunt selon la règle du HCSF ———

export interface CapaciteAchat {
  /** Mensualité maximale : taux d'effort maximal × revenus nets mensuels. */
  mensualite: number;
  emprunt: number;
  /** Emprunt + apport, hors frais d'acquisition. */
  budget: number;
  taux: number;
  duree: number;
}

/**
 * Capacité d'achat d'un ménage : mensualité au plus égale à 35 % de ses revenus nets avant impôt (assurance comprise,
 * ici non déduite faute de donnée), sur la durée choisie (25 ans au plus), au taux moyen des crédits à l'habitat.
 */
export function capaciteAchat(revenuMensuel: number | null, p: Pick<Params, 'apport' | 'duree'>, credit: Meta['credit']): CapaciteAchat | null {
  if (revenuMensuel == null || !credit) return null;
  const duree = Math.min(Math.max(1, p.duree), credit.duree_max_ans);
  const mensualite = Math.max(0, revenuMensuel) * credit.taux_effort_max;
  const r = credit.taux / 100 / 12, n = duree * 12;
  const emprunt = r > 0 ? (mensualite * (1 - (1 + r) ** -n)) / r : mensualite * n;
  return { mensualite, emprunt, budget: emprunt + Math.max(0, p.apport), taux: credit.taux, duree };
}
