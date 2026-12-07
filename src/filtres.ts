// « Trouver ma commune » : critères combinés, et classe de couleur choisie dans la légende.
// Les communes qui ne répondent pas sont estompées sur la carte ; la liste des autres s'affiche dans le panneau.
import { etat, ecartRef, trajetCommune } from './etat';
import { INDICATEURS, bornesIndicateur, type Indicateur } from './indicateurs';
import { classeEcart, classeSeq, classeTercile, terciles } from './scale';
import { TAILLES } from './classements';
import { groupesPresents, TOUS_GROUPES, type Communes } from './data';

type Col = keyof Communes;
export interface Critere {
  id: string;
  lib: string;
  /** « min » : au moins la valeur choisie ; « max » : au plus. */
  sens: 'min' | 'max';
  options: [number, string][];
  valeur: (i: number, rav: number) => number | null;
  /** Critère proposé seulement dans certains cas (trajet : lieu de travail choisi). */
  dispo?: () => boolean;
}

const col = (k: Col) => (i: number) => ((etat.communes as any)?.[k]?.[i] ?? null) as number | null;
const nf = (v: number) => v.toLocaleString('fr-FR');

export const CRITERES: Critere[] = [
  { id: 'rav', lib: 'Reste à vivre d’au moins', sens: 'min', valeur: (_i, r) => (Number.isNaN(r) ? null : r),
    options: [0, 200, 400, 600, 800, 1000, 1500].map((v) => [v, `${nf(v)} € par mois`]) },
  { id: 'trajet', lib: 'Trajet vers le travail d’au plus', sens: 'max', valeur: (i) => trajetCommune(i)?.min ?? null, dispo: () => !!etat.travail,
    options: [15, 20, 30, 45].map((v) => [v, `${v} min en voiture`]) },
  { id: 'achat', lib: 'Prix d’achat au m² d’au plus', sens: 'max', valeur: (i) => (etat.params.logement === 'mai' ? col('pm')(i) : col('pa')(i)),
    options: [1000, 1500, 2000, 2500, 3000, 4000, 5000].map((v) => [v, `${nf(v)} €/m²`]) },
  { id: 'medecins', lib: 'Accès aux médecins généralistes', sens: 'min', valeur: col('apl'),
    options: [2, 3, 4, 5].map((v) => [v, `au moins ${v} consultations par an`]) },
  { id: 'gare', lib: 'Gare SNCF à moins de', sens: 'max', valeur: col('gar'),
    options: [2, 5, 10, 20].map((v) => [v, `${v} km`]) },
  { id: 'fibre', lib: 'Locaux raccordables à la fibre', sens: 'min', valeur: col('fib'),
    options: [50, 80, 95].map((v) => [v, `au moins ${v} %`]) },
  { id: 'chomage', lib: 'Taux de chômage d’au plus', sens: 'max', valeur: col('cho'),
    options: [6, 8, 10, 12].map((v) => [v, `${v} %`]) },
  { id: 'chaleur', lib: 'Jours très chauds en 2050', sens: 'max', valeur: col('jtc'),
    options: [2, 5, 10, 20].map((v) => [v, `au plus ${v} par an`]) },
  { id: 'catnat', lib: 'Arrêtés de catastrophe naturelle', sens: 'max', valeur: col('cat'),
    options: [2, 5, 10].map((v) => [v, `au plus ${v}`]) },
  { id: 'particules', lib: 'Particules fines PM2,5', sens: 'max', valeur: col('pf'),
    options: [5, 7, 10].map((v) => [v, `au plus ${v} µg/m³`]) },
  { id: 'eau', lib: 'Eau du robinet conforme (physico-chimie)', sens: 'min', valeur: col('eau'),
    options: [95, 99, 100].map((v) => [v, `au moins ${v} % des prélèvements`]) },
  { id: 'bornes', lib: 'Borne de recharge à moins de', sens: 'max', valeur: col('irv'),
    options: [0, 2, 5, 10].map((v) => [v, v === 0 ? 'dans la commune' : `${v} km`]) },
];

/** Critères choisis (seuil par critère), taille de commune, région et département. */
export const filtres = { seuils: {} as Record<string, number>, taille: 0, region: '', dep: '' };
/** Classe de couleur choisie dans la légende (null : toutes). */
export let classeChoisie: number | null = null;
export function choisirClasse(k: number | null) { classeChoisie = k; }

export const filtreActif = () => Object.keys(filtres.seuils).some((k) => CRITERES.find((x) => x.id === k)?.dispo?.() ?? true) || filtres.taille > 0 || !!filtres.region || !!filtres.dep;
export const selectionActive = () => filtreActif() || classeChoisie != null;
/** Les critères lisent des colonnes chargées à la demande. */
export const colonnesFiltres = () => !etat.communes || groupesPresents(etat.communes, TOUS_GROUPES);

// ——— Résultats, recalculés à chaque mise à jour de la carte ———
/** Valeur de l'indicateur affiché, par commune (NaN : indisponible). */
export let valeurs = new Float64Array(0);
/** Valeur de l'indicateur croisé (carte bivariée), par commune. */
export let valeurs2 = new Float64Array(0);
/** Terciles de l'indicateur principal et de l'indicateur croisé (null : carte d'un seul indicateur). */
export let bornesBiv: { a: [number, number]; b: [number, number] } | null = null;
/** Indicateur croisé avec l'indicateur affiché, s'il y en a un. */
export const croisement = (): Indicateur | null => (etat.croiser && etat.croiser !== etat.indicateur && etat.indicateur !== 'famille' && etat.croiser !== 'famille' ? INDICATEURS[etat.croiser] : null);
/** Classe bivariée (0 à 8 : 3 × tercile principal + tercile croisé), -1 si l'une des deux valeurs manque. */
export function classeBiv(v: number | null, v2: number | null): number {
  if (!bornesBiv) return -1;
  const a = classeTercile(v, bornesBiv.a), b = classeTercile(v2, bornesBiv.b);
  return a < 0 || b < 0 ? -1 : 3 * a + b;
}
/** Classe de couleur d'une unité (commune, département, agrégat) selon son reste à vivre, sa valeur et sa valeur croisée. */
export function classeUnite(rav: number | null, v: number | null, v2: number | null = null): number {
  const rv = etat.indicateur === 'rav';
  if (INDICATEURS[etat.indicateur].categoriel) return v == null || Number.isNaN(v) ? -1 : Math.round(v);
  if (bornesBiv && croisement()) return classeBiv(rv ? rav : v, v2);
  return rv ? classeEcart(ecartRef(rav)) : classeSeq(v, bornesIndicateur(etat.indicateur));
}
/** Classe de couleur de chaque commune (-1 : donnée indisponible). */
export let classes = new Int8Array(0);
/** 1 si la commune répond aux critères (sans tenir compte de la classe choisie). */
export let retenues = new Uint8Array(0);
/** Nombre de communes par classe de couleur, parmi les communes retenues. */
export let effectifs: number[] = [];
export let nbRetenues = 0;
/** Départements, régions et intercommunalités comptant au moins une commune retenue. */
export const depsRetenus = new Set<string>();
export const regionsRetenues = new Set<string>();
export const epcisRetenus = new Set<string>();

/** Clé d'intercommunalité d'une commune (code SIREN) ; une commune sans intercommunalité est sa propre unité. */
export function cleEpci(i: number): string {
  const e = etat.communes?.ep?.[i];
  return e != null ? etat.meta.epcis?.[e]?.[0] ?? etat.communes!.code[i] : etat.communes!.code[i];
}
let trie: Float64Array | null = null;
let indicateurCalcule = '';

export function calculerFiltres(ravs: Float64Array) {
  const c = etat.communes;
  if (!c) return;
  const n = c.code.length;
  if (valeurs.length !== n) { valeurs = new Float64Array(n); valeurs2 = new Float64Array(n); classes = new Int8Array(n); retenues = new Uint8Array(n); }
  const ind = INDICATEURS[etat.indicateur];
  const ind2 = croisement();
  // Autre indicateur ou autre croisement : autres classes, la classe choisie n'a plus de sens.
  const cleCalcul = `${etat.indicateur}|${ind2?.id ?? ''}`;
  if (cleCalcul !== indicateurCalcule) { classeChoisie = null; indicateurCalcule = cleCalcul; }
  const rav = etat.indicateur === 'rav';
  for (let i = 0; i < n; i++) {
    valeurs[i] = rav ? ravs[i] : ind.commune(i) ?? NaN;
    if (ind2) valeurs2[i] = ind2.id === 'rav' ? ravs[i] : ind2.commune(i) ?? NaN;
  }
  const ta = ind2 ? terciles(valeurs, ind.pas) : null, tb = ind2 ? terciles(valeurs2, ind2.pas) : null;
  bornesBiv = ta && tb ? { a: ta, b: tb } : null;
  const cat = !!ind.categoriel;
  const bornes = rav || bornesBiv || cat ? [] : bornesIndicateur(etat.indicateur);
  const nbClasses = cat ? etat.meta.typologie?.familles.length ?? 0 : bornesBiv ? 9 : rav ? 11 : bornes.length + 1;
  effectifs = new Array(nbClasses).fill(0);
  depsRetenus.clear(); regionsRetenues.clear(); epcisRetenus.clear();
  nbRetenues = 0;
  const avecEpci = !!c.ep;
  trie = null;
  const actifs = colonnesFiltres() ? CRITERES.filter((k) => k.id in filtres.seuils && (k.dispo?.() ?? true)) : [];
  const [, pmin, pmax] = TAILLES[filtres.taille] ?? TAILLES[0];
  for (let i = 0; i < n; i++) {
    const v = valeurs[i];
    classes[i] = cat ? (Number.isNaN(v) ? -1 : v) : bornesBiv ? classeBiv(v, valeurs2[i]) : rav ? classeEcart(ecartRef(Number.isNaN(v) ? null : v)) : classeSeq(v, bornes);
    let ok = true;
    if (filtres.dep && c.dep[i] !== filtres.dep) ok = false;
    else if (filtres.region && etat.depByCode.get(c.dep[i])?.reg !== filtres.region) ok = false;
    else if (filtres.taille) { const p = c.pop[i]; ok = p != null && p >= pmin && p < pmax; }
    if (ok) for (const k of actifs) {
      const x = k.valeur(i, ravs[i]);
      const s = filtres.seuils[k.id];
      if (x == null || (k.sens === 'min' ? x < s : x > s)) { ok = false; break; }
    }
    retenues[i] = ok ? 1 : 0;
    if (ok) {
      nbRetenues++;
      if (!depsRetenus.has(c.dep[i])) { depsRetenus.add(c.dep[i]); regionsRetenues.add(etat.depByCode.get(c.dep[i])?.reg ?? ''); }
      if (avecEpci) epcisRetenus.add(cleEpci(i));
      if (classes[i] >= 0) effectifs[classes[i]]++;
    }
  }
}

/** Commune estompée sur la carte. */
export const estompee = (i: number) => !retenues[i] || (classeChoisie != null && classes[i] !== classeChoisie);

/** Unité estompée (département, région, intercommunalité) : aucune commune retenue,
 *  ou classe de sa propre valeur différente de la classe choisie. */
export function uniteEstompee(niveau: 'departement' | 'region' | 'epci' | 'hexagone', code: string, rav: number | null, v: number | null, v2: number | null = null,
  retenuesHex?: Set<string>): boolean {
  const retenues = niveau === 'region' ? regionsRetenues : niveau === 'epci' ? epcisRetenus : niveau === 'hexagone' ? retenuesHex : depsRetenus;
  if (filtreActif() && retenues && !retenues.has(code)) return true;
  if (classeChoisie == null) return false;
  return classeUnite(rav, v, v2) !== classeChoisie;
}

/** Part des communes (en %) dont la valeur de l'indicateur affiché est inférieure ; les égalités comptent pour moitié. */
export function centileCourant(v: number | null): number | null {
  if (v == null || !valeurs.length) return null;
  if (!trie) trie = valeurs.filter((x) => !Number.isNaN(x)).sort();
  const s = trie;
  if (s.length < 2) return null;
  let lo = 0, hi = s.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (s[m] < v) lo = m + 1; else hi = m; }
  let lo2 = lo, hi2 = s.length;
  while (lo2 < hi2) { const m = (lo2 + hi2) >> 1; if (s[m] <= v) lo2 = m + 1; else hi2 = m; }
  return ((lo + (lo2 - lo) / 2) / s.length) * 100;
}

// ——— Adresse ———
/** Filtre en texte compact pour l'adresse : « rav:400,gare:10,taille:2,reg:53,dep:35 ». */
export function filtreEnTexte(): string {
  const p = Object.entries(filtres.seuils).map(([k, v]) => `${k}:${v}`);
  if (filtres.taille) p.push(`taille:${filtres.taille}`);
  if (filtres.region) p.push(`reg:${filtres.region}`);
  if (filtres.dep) p.push(`dep:${filtres.dep}`);
  return p.join(',');
}
export function lireFiltre(t: string | null) {
  filtres.seuils = {}; filtres.taille = 0; filtres.region = ''; filtres.dep = '';
  for (const p of (t ?? '').split(',')) {
    const [k, v] = p.split(':');
    if (!k || v == null) continue;
    const crit = CRITERES.find((x) => x.id === k);
    if (crit && crit.options.some(([o]) => String(o) === v)) filtres.seuils[k] = Number(v);
    else if (k === 'taille' && /^[1-4]$/.test(v)) filtres.taille = Number(v);
    else if (k === 'reg' && /^\d{2}$/.test(v)) filtres.region = v;
    else if (k === 'dep' && /^(\d{2,3}|2[AB])$/.test(v)) filtres.dep = v;
  }
}
