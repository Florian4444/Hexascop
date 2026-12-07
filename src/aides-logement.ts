// Aides personnelles au logement estimées pour un ménage locataire d'un logement du parc privé (allocation de logement,
// ou APL si le logement est conventionné : même barème locatif). Reprend le calcul du code de la construction et de
// l'habitation (art. D823-16 et suivants) tel que le met en œuvre OpenFisca-France, modèle de référence ouvert
// (openfisca_france/model/prestations/aides_logement.py), avec les paramètres en vigueur :
//  - plafonds de loyer, forfait de charges et participation minimale : arrêté du 27 septembre 2019 modifié,
//    revalorisés de 1,15 % au 1er octobre 2026 ;
//  - abattement forfaitaire R0 : arrêté du 30 décembre 2024 (année 2025), non revalorisé en 2026 (arrêté du 28 décembre 2025) ;
//  - taux de participation (TF, TL), dégressivité selon le loyer, minoration de 5 €, seuil de versement de 10 €, CRDS 0,5 %.
// Ressources : salaires imposables des douze derniers mois, diminués de la déduction forfaitaire de 10 % (ou des frais
// réels), arrondies à la centaine d'euros supérieure. Le salaire saisi est supposé perçu depuis un an au moins.
import { ABATTEMENT, netImposable } from './impot';

export type ZoneApl = 1 | 2 | 3;

export interface Bareme {
  /** Plafonds de loyer mensuels : personne seule, couple sans personne à charge, une personne à charge, par personne à charge en plus. */
  plafonds: Record<ZoneApl, readonly number[]>;
  /** Forfait de charges mensuel et majoration par personne à charge : métropole, outre-mer. */
  charges: { metropole: readonly number[]; dom: readonly number[] };
  /** Participation minimale P0 : le plus élevé de 8,5 % du loyer et des charges retenus, et du forfait. */
  p0: { taux: number; forfait: number };
  /** Abattement annuel R0 : personne seule, couple, 1 à 6 personnes à charge, par personne à charge au-delà de 6. */
  r0: readonly number[];
  /** Taux famille TF (métropole) : personne seule, couple, 1 à 6 personnes à charge, par personne à charge au-delà de 6. */
  tfMetropole: readonly number[];
  /** Taux famille TF (départements d'outre-mer) : personne seule, couple, 1 à 7 personnes à charge, par personne au-delà de 7. */
  tfDom: readonly number[];
  /** Taux loyer TL selon le rapport RL entre le loyer retenu et le loyer de référence (plafond de la zone 2). */
  tl: { seuil1: number; seuil2: number; taux2: number; taux3: number };
  /** Dégressivité : l'aide baisse quand le loyer dépasse le plafond × degr., et s'annule au-delà du plafond × suppr. */
  degressivite: Record<ZoneApl, { degr: number; suppr: number }>;
  minoration: number;
  seuilVersement: number;
  crds: number;
  /** Abattement pour double activité : couple dont chacun a perçu au moins 12 BMAF de revenus d'activité dans l'année. */
  doubleActivite: { abattement: number; seuil: number };
}

/** Barème en vigueur depuis le 1er octobre 2026. */
export const BAREME: Bareme = {
  plafonds: { 1: [336.97, 406.4, 459.32, 66.65], 2: [293.68, 359.47, 404.49, 58.88], 3: [275.25, 333.67, 374.13, 53.62] },
  charges: { metropole: [61.29, 13.9], dom: [41.15, 10.59] },
  p0: { taux: 0.085, forfait: 40.01 },
  r0: [5_235, 7_501, 8_947, 9_148, 9_498, 9_851, 10_202, 10_554, 346],
  tfMetropole: [0.0283, 0.0315, 0.027, 0.0238, 0.0201, 0.0185, 0.0179, 0.0173, -0.0006],
  tfDom: [0.0281, 0.0299, 0.0238, 0.0217, 0.0194, 0.018, 0.0169, 0.0162, 0.0167, -0.0006],
  tl: { seuil1: 0.45, seuil2: 0.75, taux2: 0.0045, taux3: 0.0068 },
  degressivite: { 1: { degr: 3.4, suppr: 4 }, 2: { degr: 2.5, suppr: 3.1 }, 3: { degr: 2.5, suppr: 3.1 } },
  minoration: 5,
  seuilVersement: 10,
  crds: 0.005,
  doubleActivite: { abattement: 95, seuil: 12 * 478.16 },
};
/** Date d'effet du barème, pour l'affichage. */
export const BAREME_DEPUIS = '2026-10-01';

export interface MenageAides {
  couple: boolean;
  enfants: number;
  /** Salaires nets mensuels avant impôt de chaque adulte. */
  salaires: number[];
  /** Loyer mensuel du logement. */
  loyer: number;
  zone: ZoneApl;
  /** Département d'outre-mer (Guadeloupe, Martinique, Guyane, La Réunion). */
  dom: boolean;
}

export interface AidesLogement {
  /** Montant mensuel versé, arrondi à l'euro inférieur (0 sous le seuil de versement ou au-delà du loyer de suppression). */
  montant: number;
  /** Ressources annuelles retenues et abattement R0. */
  ressources: number;
  r0: number;
  plafond: number;
  loyerRetenu: number;
  charges: number;
  participation: number;
  /** Coefficient de dégressivité appliqué (1 : aucune baisse, 0 : loyer trop élevé). */
  degressivite: number;
}

/** Raison pour laquelle l'aide n'est pas estimée pour ce ménage, ou null. */
export function raisonSansAides(dep: string, enfants: number): string | null {
  if (dep === '976') return 'Mayotte : barème propre, non repris ici';
  // L'abattement R0 propre à l'outre-mer pour une personne à charge n'est pas publié en données ouvertes au-delà de 2023.
  if (dep.startsWith('97') && Math.floor(enfants) === 1) return 'outre-mer avec un enfant : abattement en vigueur non vérifié';
  return null;
}

/** Ressources annuelles retenues : salaires imposables annuels moins la déduction de 10 %, centaine d'euros supérieure. */
const cacheRessources = new Map<string, number>();
export function ressourcesAides(salaires: number[], couple: boolean, b: Bareme = BAREME): number {
  if (b !== BAREME) return calculerRessources(salaires, couple, b);
  const cle = `${couple ? 1 : 0}|${salaires.join('|')}`;
  let r = cacheRessources.get(cle);
  if (r === undefined) {
    r = calculerRessources(salaires, couple, b);
    if (cacheRessources.size > 50_000) cacheRessources.clear();
    cacheRessources.set(cle, r);
  }
  return r;
}

function calculerRessources(salaires: number[], couple: boolean, b: Bareme): number {
  const imposables = salaires.filter((s) => s > 0).map((s) => netImposable(s) * 12);
  let r = imposables.reduce((t, s) => t + Math.max(0, s - Math.round(Math.min(ABATTEMENT.max, Math.max(ABATTEMENT.min, s * ABATTEMENT.taux)))), 0);
  if (couple && imposables.length === 2 && imposables.every((s) => s >= b.doubleActivite.seuil)) r = Math.max(0, r - b.doubleActivite.abattement);
  return Math.ceil(Math.round(r * 100) / 10_000) * 100;
}

/** Valeur d'un tableau [seul, couple, 1 … max personnes à charge, majoration au-delà] pour une composition familiale. */
function selonFamille(t: readonly number[], couple: boolean, pac: number): number {
  const max = t.length - 3;
  return (pac === 0 ? t[couple ? 1 : 0] : t[1 + Math.min(pac, max)]) + t[t.length - 1] * Math.max(0, pac - max);
}

function plafondLoyer(b: Bareme, zone: ZoneApl, couple: boolean, pac: number): number {
  const p = b.plafonds[zone];
  return pac > 0 ? p[2] + (pac - 1) * p[3] : couple ? p[1] : p[0];
}

const arrondi = (x: number, d: number) => Math.round(x * 10 ** d) / 10 ** d;

/** Aide au logement mensuelle d'un ménage locataire, dans le parc privé non meublé. `ressources` : base annuelle déjà connue. */
export function aidesLogement(m: MenageAides, b: Bareme = BAREME, ressources = ressourcesAides(m.salaires, m.couple, b)): AidesLogement {
  const pac = Math.max(0, Math.floor(m.enfants));
  const plafond = plafondLoyer(b, m.zone, m.couple, pac);
  const loyerRetenu = Math.min(m.loyer, plafond);
  const [cg, cm] = m.dom ? b.charges.dom : b.charges.metropole;
  const charges = cg + pac * cm;
  // Participation personnelle : P0 + TP × (R − R0), avec TP = TF + TL.
  const p0 = Math.max(b.p0.taux * (loyerRetenu + charges), b.p0.forfait);
  const rl = arrondi((loyerRetenu / plafondLoyer(b, 2, m.couple, pac)) * 100, 2) / 100;
  const { seuil1, seuil2, taux2, taux3 } = b.tl;
  const tl = arrondi(rl >= seuil2 ? taux3 * (rl - seuil2) + taux2 * (seuil2 - seuil1) : Math.max(0, taux2 * (rl - seuil1)), 5);
  const tp = selonFamille(m.dom ? b.tfDom : b.tfMetropole, m.couple, pac) + tl;
  const r0 = selonFamille(b.r0, m.couple, pac);
  const participation = p0 + tp * Math.max(0, ressources - r0);
  let montant = Math.max(0, loyerRetenu + charges - participation);
  if (montant < b.seuilVersement) montant = 0;
  // Dégressivité au-delà d'un loyer égal à plusieurs fois le plafond, suppression au-delà d'un second seuil.
  const d = b.degressivite[m.zone];
  const loyerDegr = arrondi(plafond * d.degr, 2), loyerSuppr = arrondi(plafond * d.suppr, 2);
  const degressivite = m.loyer <= loyerDegr ? 1 : m.loyer <= loyerSuppr ? 1 - (m.loyer - loyerDegr) / (loyerSuppr - loyerDegr) : 0;
  const brut = Math.max(0, montant * degressivite - b.minoration);
  const crds = Math.floor(arrondi(brut * 100 * b.crds, 6)) / 100;
  return { montant: Math.floor(arrondi(brut - crds, 6)), ressources, r0, plafond, loyerRetenu, charges, participation, degressivite };
}
