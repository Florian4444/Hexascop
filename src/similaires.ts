// Communes similaires : plus proches voisines sur dix caractéristiques standardisées (écarts à la moyenne
// divisés par l'écart-type), à poids égaux. Calcul dans le navigateur, sur les colonnes déjà chargées.
import type { Communes } from './data';

export interface Caracteristique { id: string; lib: string; court: string; val: (c: Communes, i: number) => number | null }

const col = (k: keyof Communes) => (c: Communes, i: number) => ((c[k] as (number | null)[] | undefined)?.[i] ?? null);
export const CARACTERISTIQUES: Caracteristique[] = [
  { id: 'pop', lib: 'population (échelle logarithmique)', court: 'population', val: (c, i) => { const p = c.pop[i]; return p != null && p > 0 ? Math.log10(p) : null; } },
  { id: 'rev', lib: 'niveau de vie médian', court: 'niveau de vie', val: col('rev') },
  { id: 'cho', lib: 'taux de chômage', court: 'chômage', val: col('cho') },
  { id: 'ice', lib: 'emplois pour 100 actifs occupés résidents', court: 'emplois sur place', val: col('ice') },
  { id: 'prop', lib: 'part de propriétaires', court: 'propriétaires', val: col('prop') },
  { id: 'rs', lib: 'part de résidences secondaires', court: 'résidences secondaires', val: col('rs') },
  { id: 'apl', lib: 'accès aux médecins généralistes (APL)', court: 'médecins', val: col('apl') },
  { id: 'gar', lib: 'distance à une gare (échelle logarithmique)', court: 'gare', val: (c, i) => { const g = c.gar?.[i]; return g == null ? null : Math.log1p(g); } },
  { id: 'evp', lib: 'évolution annuelle de la population', court: 'évolution de la population', val: col('evp') },
  { id: 'jtc', lib: 'jours très chauds en 2050', court: 'chaleur en 2050', val: col('jtc') },
];
const F = CARACTERISTIQUES.length;
/** Nombre minimal de caractéristiques connues à la fois pour la commune et pour sa voisine. */
export const MIN_COMMUNES = 7;

let cache: { c: Communes; z: Float32Array } | null = null;
/** Matrice n × F des valeurs standardisées (NaN : donnée indisponible), calculée une fois. */
export function standardiser(c: Communes): Float32Array {
  if (cache?.c === c && cache.z.length === c.code.length * F) return cache.z;
  const n = c.code.length;
  const z = new Float32Array(n * F);
  CARACTERISTIQUES.forEach((k, f) => {
    let s = 0, s2 = 0, m = 0;
    for (let i = 0; i < n; i++) { const v = k.val(c, i); if (v != null && Number.isFinite(v)) { s += v; s2 += v * v; m++; } }
    const moy = m ? s / m : 0;
    const et = m > 1 ? Math.sqrt(Math.max(0, s2 / m - moy * moy)) : 0;
    for (let i = 0; i < n; i++) {
      const v = k.val(c, i);
      // Caractéristique constante : connue mais sans pouvoir de distinction (0).
      z[i * F + f] = v == null || !Number.isFinite(v) ? NaN : et > 0 ? (v - moy) / et : 0;
    }
  });
  cache = { c, z };
  return z;
}

/** Distance à vol d'oiseau (km) entre deux points en degrés. */
export function km(x1: number, y1: number, x2: number, y2: number): number {
  const r = Math.PI / 180;
  const a = Math.sin(((y2 - y1) * r) / 2) ** 2 + Math.cos(y1 * r) * Math.cos(y2 * r) * Math.sin(((x2 - x1) * r) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(a)));
}

export interface Voisine { i: number; /** Écart quadratique moyen des valeurs standardisées. */ d: number; km: number | null }

/** Communes les plus semblables à la commune i (sans elle) ; null si elle compte trop peu de caractéristiques connues. */
export function similaires(c: Communes, i: number, { rayon = 0, nombre = 10 }: { rayon?: number; nombre?: number } = {}): Voisine[] | null {
  const z = standardiser(c);
  const n = c.code.length;
  const zi = z.subarray(i * F, i * F + F);
  if (zi.filter((v) => !Number.isNaN(v)).length < MIN_COMMUNES) return null;
  const xi = c.x[i], yi = c.y[i];
  const out: Voisine[] = [];
  for (let j = 0; j < n; j++) {
    if (j === i) continue;
    const xj = c.x[j], yj = c.y[j];
    const dist = xi != null && yi != null && xj != null && yj != null ? km(xi, yi, xj, yj) : null;
    if (rayon && (dist == null || dist > rayon)) continue;
    let s = 0, m = 0;
    for (let f = 0; f < F; f++) {
      const a = zi[f], b = z[j * F + f];
      if (Number.isNaN(a) || Number.isNaN(b)) continue;
      s += (a - b) ** 2; m++;
    }
    if (m < MIN_COMMUNES) continue;
    out.push({ i: j, d: Math.sqrt(s / m), km: dist });
  }
  return out.sort((a, b) => a.d - b.d).slice(0, nombre);
}
