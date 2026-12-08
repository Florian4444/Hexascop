// État de l'application dans l'adresse : réglages, indicateur et panneau ouvert, pour partager un lien
// et revenir en arrière avec le bouton du navigateur. Seules les valeurs différentes des défauts sont écrites.
import type { Params } from './calc';
import { DEFAUTS, type IndicateurId } from './etat';
import { INDICATEURS } from './indicateurs';

export type Vue =
  | { type: 'aucune' }
  | { type: 'fiche'; code: string }
  | { type: 'comparateur'; codes: string[] }
  | { type: 'classements' }
  | { type: 'trouver' }
  | { type: 'tableau' }
  | { type: 'lieux' }
  | { type: 'catalogue' };

export interface EtatUrl {
  params: Partial<Params>;
  indicateur: IndicateurId | null;
  vue: Vue;
  /** Critères de « Trouver ma commune » (texte compact, lu par filtres.ts). */
  filtre: string | null;
  /** Niveau imposé de la carte. */
  niveau: 'auto' | 'region' | 'departement' | 'epci' | 'hexagone';
  /** Année du curseur temporel (prix d'achat au m²). */
  annee: number | null;
  /** Indicateur croisé (carte bivariée). */
  croiser: IndicateurId | null;
  /** Poids modifiés des indices synthétiques (texte compact, lu par indices.ts). */
  poids: string | null;
  /** Code Insee du lieu de travail. */
  travail: string | null;
}

type Champ = { cle: string; lire: (v: string) => unknown; ecrire: (v: any) => string };
const nombre = (min: number, max: number): Champ['lire'] => (v) => {
  const n = Number(v.replace(',', '.'));
  return Number.isFinite(n) && n >= min && n <= max ? n : undefined;
};
const choix = (map: Record<string, string>): Pick<Champ, 'lire' | 'ecrire'> => ({
  lire: (v) => Object.entries(map).find(([, u]) => u === v)?.[0],
  ecrire: (v) => map[v],
});

const CHAMPS: { [K in keyof Params]: Champ } = {
  menage: { cle: 'menage', ...choix({ seul: 'seul', couple: 'couple' }) },
  enfants: { cle: 'enfants', lire: (v) => { const n = nombre(0, 8)(v) as number | undefined; return n == null ? undefined : Math.round(n); }, ecrire: String },
  salaire: { cle: 'salaire', lire: nombre(0, 50_000), ecrire: String },
  salaire2: { cle: 'salaire-2', lire: nombre(0, 50_000), ecrire: String },
  salaireMode: { cle: 'salaire-de', ...choix({ perso: 'moi', local: 'emplois-locaux' }) },
  logement: { cle: 'logement', ...choix({ app: 'appartement', mai: 'maison' }) },
  surface: { cle: 'surface', lire: nombre(9, 250), ecrire: String },
  km: { cle: 'km', lire: nombre(0, 4000), ecrire: String },
  jours: { cle: 'jours', lire: (v) => { const n = nombre(0, 31)(v) as number | undefined; return n == null ? undefined : Math.round(n); }, ecrire: String },
  carburant: { cle: 'carburant', ...choix({ gazole: 'gazole', e10: 'e10' }) },
  conso: { cle: 'conso', lire: nombre(2, 20), ecrire: String },
  panierBase: { cle: 'depenses', lire: nombre(0, 10_000), ecrire: String },
  apport: { cle: 'apport', lire: nombre(0, 5_000_000), ecrire: String },
  duree: { cle: 'duree', lire: (v) => { const n = nombre(5, 25)(v) as number | undefined; return n == null ? undefined : Math.round(n); }, ecrire: String },
  impot: { cle: 'impot', ...choix({ true: 'oui', false: 'non' }), lire: (v) => (v === 'non' ? false : v === 'oui' ? true : undefined) },
  aides: { cle: 'aides-logement', ...choix({ true: 'oui', false: 'non' }), lire: (v) => (v === 'non' ? false : v === 'oui' ? true : undefined) },
};
const CLES_VUE = ['commune', 'comparer', 'classements', 'tableau', 'trouver', 'lieux', 'cartes', 'filtre', 'niveau', 'carte', 'annee', 'croiser', 'poids', 'travail'];
const NIVEAUX = ['region', 'departement', 'epci', 'hexagone'] as const;
const CODE = /^[0-9AB]{5}$/;

export function lireUrl(): EtatUrl {
  const q = new URLSearchParams(location.search);
  const params: Partial<Params> = {};
  for (const [k, ch] of Object.entries(CHAMPS) as [keyof Params, Champ][]) {
    const v = q.get(ch.cle);
    if (v == null) continue;
    const x = ch.lire(v);
    if (x !== undefined) (params as any)[k] = x;
  }
  const ind = q.get('carte');
  const indicateur = ind && ind in INDICATEURS ? (ind as IndicateurId) : null;
  let vue: Vue = { type: 'aucune' };
  const commune = q.get('commune');
  const comparer = q.get('comparer');
  if (commune && CODE.test(commune)) vue = { type: 'fiche', code: commune };
  else if (comparer != null) {
    const codes = [...new Set(comparer.split(',').filter((x) => CODE.test(x)))].slice(0, 4);
    if (codes.length) vue = { type: 'comparateur', codes };
  } else if (q.has('classements')) vue = { type: 'classements' };
  else if (q.has('tableau')) vue = { type: 'tableau' };
  else if (q.has('trouver')) vue = { type: 'trouver' };
  else if (q.has('lieux')) vue = { type: 'lieux' };
  else if (q.has('cartes')) vue = { type: 'catalogue' };
  const n = q.get('niveau');
  const an = Number(q.get('annee'));
  const cr = q.get('croiser');
  return {
    params, indicateur, vue, filtre: q.get('filtre'), niveau: NIVEAUX.find((x) => x === n) ?? 'auto',
    annee: indicateur === 'achat' && Number.isInteger(an) && an >= 2000 && an <= 2100 ? an : null,
    croiser: cr && cr in INDICATEURS && cr !== (indicateur ?? 'rav') ? (cr as IndicateurId) : null,
    poids: q.get('poids'),
    travail: CODE.test(q.get('travail') ?? '') ? q.get('travail') : null,
  };
}

/** Met l'adresse à jour ; `nouvelleEntree` crée une étape d'historique (ouverture ou fermeture d'un panneau). */
export function ecrireUrl(params: Params, indicateur: IndicateurId, vue: Vue, nouvelleEntree: boolean, filtre = '', niveau = 'auto',
  annee: number | null = null, croiser: IndicateurId | null = null, poids = '', travail = '') {
  const q = new URLSearchParams(location.search);
  for (const ch of Object.values(CHAMPS)) q.delete(ch.cle);
  for (const k of CLES_VUE) q.delete(k);
  for (const [k, ch] of Object.entries(CHAMPS) as [keyof Params, Champ][]) {
    if (params[k] !== DEFAUTS[k]) q.set(ch.cle, ch.ecrire(params[k]));
  }
  if (indicateur !== 'rav') q.set('carte', indicateur);
  if (vue.type === 'fiche') q.set('commune', vue.code);
  else if (vue.type === 'comparateur' && vue.codes.length) q.set('comparer', vue.codes.join(','));
  else if (vue.type === 'classements') q.set('classements', '');
  else if (vue.type === 'tableau') q.set('tableau', '');
  else if (vue.type === 'trouver') q.set('trouver', '');
  else if (vue.type === 'lieux') q.set('lieux', '');
  else if (vue.type === 'catalogue') q.set('cartes', '');
  if (filtre) q.set('filtre', filtre);
  if (niveau !== 'auto') q.set('niveau', niveau);
  if (annee != null && indicateur === 'achat') q.set('annee', String(annee));
  if (croiser && croiser !== indicateur) q.set('croiser', croiser);
  if (poids) q.set('poids', poids);
  if (travail) q.set('travail', travail);
  const s = q.toString().replace(/=(?=&|$)/g, '').replace(/%2C/g, ',').replace(/%3A/g, ':');
  const url = `${location.pathname}${s ? `?${s}` : ''}${location.hash}`;
  if (url === `${location.pathname}${location.search}${location.hash}`) return;
  if (nouvelleEntree) history.pushState(null, '', url);
  else history.replaceState(null, '', url);
}
