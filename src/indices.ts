// Indices synthétiques : chaque variable devient un rang centile orienté (part des communes qui font moins bien),
// puis les rangs sont moyennés avec des poids publics et modifiables. Un score n'est calculé que si au moins
// 75 % du poids est renseigné ; en dessous de 100 %, il est « partiel ». Rien n'est imputé.
import type { Communes } from './data';

export type IndiceId = 'ilogement' | 'iservices' | 'idynamisme' | 'iattractivite' | 'iclimat';

export interface VariableIndice {
  id: string;
  lib: string;
  /** 1 : une valeur haute compte comme meilleure (ou plus exposée pour l'exposition climatique) ; −1 : l'inverse. */
  sens: 1 | -1;
  valeur: (c: Communes, i: number) => number | null;
}
export interface Indice {
  id: IndiceId;
  court: string;
  lib: string;
  /** Ce que mesure l'indice, et ses limites. */
  note: string;
  variables: VariableIndice[];
  /** Moyenne géométrique : un très bon rang ne compense pas un très mauvais. */
  geometrique?: boolean;
  /** Score de risque : plus haut = plus exposé. */
  risque?: boolean;
}

const col = (k: keyof Communes) => (c: Communes, i: number) => ((c[k] as (number | null)[] | undefined)?.[i] ?? null);
const rapport = (a: number | null, b: number | null) => (a == null || b == null || b <= 0 ? null : a / b);

export const INDICES: Indice[] = [
  {
    id: 'ilogement', court: 'Logement abordable', lib: 'Logement abordable au regard des revenus des habitants',
    note: 'Prix et loyers rapportés au niveau de vie médian des habitants de la commune. Le prix des maisons est utilisé, celui des appartements à défaut (DVF manque dans la plupart des communes pour les appartements).',
    variables: [
      { id: 'achat', lib: 'Prix d’une maison de 70 m², en années de niveau de vie médian', sens: -1, valeur: (c, i) => { const m2 = c.pm?.[i] ?? c.pa?.[i] ?? null; return rapport(m2 == null ? null : m2 * 70, c.rev?.[i] ?? null); } },
      { id: 'loyer', lib: 'Loyer annuel d’un appartement de 50 m², en part du niveau de vie médian', sens: -1, valeur: (c, i) => rapport(c.la?.[i] == null ? null : c.la[i]! * 50 * 12, c.rev?.[i] ?? null) },
    ],
  },
  {
    id: 'iservices', court: 'Services', lib: 'Accès aux services : médecins, fibre, gare', geometrique: true,
    note: 'Moyenne géométrique : un très bon accès à la fibre ne compense pas un désert médical. Les écoles, commerces et équipements ne sont pas encore inclus.',
    variables: [
      { id: 'apl', lib: 'Accès aux médecins généralistes (APL)', sens: 1, valeur: col('apl') },
      { id: 'fib', lib: 'Locaux raccordables à la fibre', sens: 1, valeur: col('fib') },
      { id: 'gar', lib: 'Distance à la gare desservie la plus proche', sens: -1, valeur: col('gar') },
    ],
  },
  {
    id: 'idynamisme', court: 'Dynamisme économique', lib: 'Dynamisme économique : emploi et chômage',
    note: 'Évolution du nombre d’emplois situés dans la commune, chômage des habitants et concentration d’emploi, d’après le recensement.',
    variables: [
      { id: 'eve', lib: 'Évolution du nombre d’emplois', sens: 1, valeur: col('eve') },
      { id: 'cho', lib: 'Taux de chômage', sens: -1, valeur: col('cho') },
      { id: 'ice', lib: 'Emplois pour 100 actifs occupés résidents', sens: 1, valeur: col('ice') },
    ],
  },
  {
    id: 'iattractivite', court: 'Attractivité', lib: 'Attractivité : ce que les ménages choisissent',
    note: 'Préférences révélées (croissance de la population, hausse des prix, peu de logements vacants) : l’attractivité ne dit pas qu’on y vit mieux, et ne s’ajoute pas aux autres indices.',
    variables: [
      { id: 'evp', lib: 'Évolution annuelle de la population', sens: 1, valeur: col('evp') },
      { id: 'evol', lib: 'Évolution du prix des maisons (des appartements à défaut)', sens: 1, valeur: (c, i) => c.evm?.[i] ?? c.eva?.[i] ?? null },
      { id: 'vac', lib: 'Part des logements vacants', sens: -1, valeur: col('vac') },
    ],
  },
  {
    id: 'iclimat', court: 'Exposition climatique', lib: 'Exposition aux risques naturels et climatiques', risque: true,
    note: 'Score de risque : plus il est haut, plus la commune est exposée. Un score bas ne veut pas dire « sans risque ». Les zones inondables, les feux de forêt et le recul du trait de côte ne sont pas encore inclus.',
    variables: [
      { id: 'cat', lib: 'Arrêtés de catastrophe naturelle depuis 1982', sens: 1, valeur: col('cat') },
      { id: 'jtc', lib: 'Jours très chauds par an vers 2050', sens: 1, valeur: col('jtc') },
      { id: 'rad', lib: 'Potentiel radon', sens: 1, valeur: col('rad') },
    ],
  },
];
export const indice = (id: IndiceId) => INDICES.find((x) => x.id === id)!;
export const SEUIL_POIDS = 0.75;
/** Version des poids, incrémentée à chaque changement (caches). */
export const versionDesPoids = () => versionPoids;
export const POIDS_DEFAUT = 1;

// ——— Poids (modifiables, 0 à 3) ———
/** Poids choisis, « indice.variable » → poids ; une variable absente garde le poids par défaut. */
export const poids: Record<string, number> = {};
export const poidsDe = (ind: IndiceId, v: string) => poids[`${ind}.${v}`] ?? POIDS_DEFAUT;
let versionPoids = 0;
export function choisirPoids(ind: IndiceId, v: string, w: number) {
  const k = `${ind}.${v}`;
  if (w === POIDS_DEFAUT) delete poids[k]; else poids[k] = w;
  versionPoids++;
}
export function poidsParDefaut(ind?: IndiceId) {
  for (const k of Object.keys(poids)) if (!ind || k.startsWith(`${ind}.`)) delete poids[k];
  versionPoids++;
}
/** Poids en texte compact pour l'adresse : « iservices.apl:2,iclimat.rad:0 ». */
export const poidsEnTexte = () => Object.entries(poids).map(([k, w]) => `${k}:${w}`).join(',');
export function lirePoids(t: string | null) {
  for (const k of Object.keys(poids)) delete poids[k];
  for (const p of (t ?? '').split(',')) {
    const [k, w] = p.split(':');
    const [ind, v] = (k ?? '').split('.');
    const i = INDICES.find((x) => x.id === ind);
    if (i && i.variables.some((x) => x.id === v) && /^[0-3]$/.test(w ?? '')) choisirPoids(i.id, v, Number(w));
  }
  versionPoids++;
}

// ——— Rangs centiles ———
/** Rang centile orienté de chaque commune pour une variable (NaN : donnée indisponible), ex aequo comptés pour moitié. */
export function centiles(valeurs: (number | null)[], sens: 1 | -1): Float32Array {
  const n = valeurs.length;
  const out = new Float32Array(n).fill(NaN);
  const idx: number[] = [];
  for (let i = 0; i < n; i++) if (valeurs[i] != null && Number.isFinite(valeurs[i]!)) idx.push(i);
  idx.sort((a, b) => sens * (valeurs[a]! - valeurs[b]!));
  const N = idx.length;
  if (N < 2) { for (const i of idx) out[i] = 50; return out; }
  for (let k = 0; k < N;) {
    let e = k;
    while (e + 1 < N && valeurs[idx[e + 1]] === valeurs[idx[k]]) e++;
    // k communes font moins bien ; (e − k) ex aequo comptent pour moitié.
    const p = (100 * (k + (e - k) / 2)) / (N - 1);
    for (let j = k; j <= e; j++) out[idx[j]] = p;
    k = e + 1;
  }
  return out;
}

const cacheCentiles = new Map<string, { c: Communes; p: Float32Array }>();
/** Rangs centiles d'une variable d'indice (calculés une fois par jeu de colonnes). */
export function centilesVariable(c: Communes, ind: Indice, v: VariableIndice): Float32Array {
  const k = `${ind.id}.${v.id}`;
  const e = cacheCentiles.get(k);
  if (e?.c === c) return e.p;
  const p = centiles(Array.from({ length: c.code.length }, (_, i) => v.valeur(c, i)), v.sens);
  cacheCentiles.set(k, { c, p });
  return p;
}

export interface Score { score: number | null; /** Part du poids renseignée (0 à 1). */ couverture: number; manquantes: string[] }

/** Agrège des rangs centiles avec leurs poids (moyenne arithmétique ou géométrique). */
export function agreger(p: ArrayLike<number>, w: ArrayLike<number>, geometrique = false): { score: number | null; couverture: number } {
  let tot = 0, conn = 0, s = 0;
  for (let k = 0; k < p.length; k++) {
    tot += w[k];
    if (Number.isNaN(p[k]) || !w[k]) continue;
    conn += w[k];
    s += geometrique ? w[k] * Math.log(Math.max(p[k], 1)) : w[k] * p[k];
  }
  const couverture = tot ? conn / tot : 0;
  if (!tot || couverture < SEUIL_POIDS - 1e-9) return { score: null, couverture };
  return { score: geometrique ? Math.exp(s / conn) : s / conn, couverture };
}

const cacheScores = new Map<IndiceId, { c: Communes; version: number; s: Float32Array }>();
/** Scores de toutes les communes (NaN : indisponible), recalculés quand les poids changent. */
export function scores(c: Communes, id: IndiceId): Float32Array {
  const e = cacheScores.get(id);
  if (e?.c === c && e.version === versionPoids) return e.s;
  const ind = indice(id);
  const ps = ind.variables.map((v) => centilesVariable(c, ind, v));
  const w = ind.variables.map((v) => poidsDe(id, v.id));
  const s = new Float32Array(c.code.length);
  const p = new Float64Array(ps.length);
  for (let i = 0; i < s.length; i++) {
    for (let k = 0; k < ps.length; k++) p[k] = ps[k][i];
    s[i] = agreger(p, w, ind.geometrique).score ?? NaN;
  }
  cacheScores.set(id, { c, version: versionPoids, s });
  return s;
}

/** Score d'une commune, couverture et variables manquantes. */
export function scoreCommune(c: Communes, id: IndiceId, i: number): Score {
  const ind = indice(id);
  const p = ind.variables.map((v) => centilesVariable(c, ind, v)[i]);
  const w = ind.variables.map((v) => poidsDe(id, v.id));
  const r = agreger(p, w, ind.geometrique);
  return { ...r, manquantes: ind.variables.filter((v, k) => w[k] && Number.isNaN(p[k])).map((v) => v.lib) };
}

/** Générateur pseudo-aléatoire à graine (mulberry32), pour des fourchettes reproductibles. */
function alea(graine: number) {
  let a = graine >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Rang { rang: number; sur: number; bas: number; haut: number }
/**
 * Rang de la commune i parmi `groupe` (1 = meilleur score, ou le plus exposé pour un risque), et fourchette :
 * les poids varient au hasard de ±20 % `tirages` fois ; on garde les rangs atteints dans 90 % des tirages.
 */
export function rangEtFourchette(c: Communes, id: IndiceId, i: number, groupe: number[], tirages = 100): Rang | null {
  const ind = indice(id);
  const K = ind.variables.length;
  const ps = ind.variables.map((v) => centilesVariable(c, ind, v));
  const w0 = ind.variables.map((v) => poidsDe(id, v.id));
  // Rangs du groupe en matrice (logarithmes pour la moyenne géométrique) ; NaN : inconnu.
  const n = groupe.length;
  const m = new Float64Array(n * K);
  groupe.forEach((j, g) => { for (let k = 0; k < K; k++) { const p = ps[k][j]; m[g * K + k] = ind.geometrique && !Number.isNaN(p) ? Math.log(Math.max(p, 1)) : p; } });
  const pi = ps.map((p) => (ind.geometrique && !Number.isNaN(p[i]) ? Math.log(Math.max(p[i], 1)) : p[i]));
  const score = (x: ArrayLike<number>, o: number, w: number[], tot: number) => {
    let s = 0, conn = 0;
    for (let k = 0; k < K; k++) { const v = x[o + k]; if (Number.isNaN(v) || !w[k]) continue; s += w[k] * v; conn += w[k]; }
    return conn / tot < SEUIL_POIDS - 1e-9 ? NaN : s / conn;
  };
  const rangAvec = (w: number[]) => {
    const tot = w.reduce((a, b) => a + b, 0);
    if (!tot) return null;
    const si = score(pi, 0, w, tot);
    if (Number.isNaN(si)) return null;
    let mieux = 0, sur = 0;
    for (let g = 0; g < n; g++) { const s = score(m, g * K, w, tot); if (Number.isNaN(s)) continue; sur++; if (s > si) mieux++; }
    return { rang: mieux + 1, sur };
  };
  const base = rangAvec(w0);
  if (!base) return null;
  const r = alea(1000 + i);
  const rangs: number[] = [];
  for (let t = 0; t < tirages; t++) {
    const x = rangAvec(w0.map((w) => w * (0.8 + 0.4 * r())));
    if (x) rangs.push(x.rang);
  }
  rangs.sort((a, b) => a - b);
  const q = (f: number) => rangs[Math.min(rangs.length - 1, Math.floor(f * rangs.length))];
  return { rang: base.rang, sur: base.sur, bas: Math.min(base.rang, q(0.05)), haut: Math.max(base.rang, q(0.95)) };
}

/** Corrélation de Pearson entre deux séries de rangs (paires complètes seulement), soit une corrélation de Spearman. */
export function correlation(a: Float32Array, b: Float32Array): number | null {
  let n = 0, sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i], y = b[i];
    if (Number.isNaN(x) || Number.isNaN(y)) continue;
    n++; sa += x; sb += y; saa += x * x; sbb += y * y; sab += x * y;
  }
  if (n < 3) return null;
  const cov = sab / n - (sa / n) * (sb / n);
  const d = Math.sqrt((saa / n - (sa / n) ** 2) * (sbb / n - (sb / n) ** 2));
  return d ? cov / d : null;
}
