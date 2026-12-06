// Position d'une commune parmi toutes les communes : part des communes dont la valeur est plus basse.
import type { Communes } from './data';

/** Colonnes dont la fiche donne la position nationale. */
export const COLONNES_RANG = ['la12', 'la3', 'lm', 'pa', 'pm', 'rev', 'sal', 'cho', 'apl', 'cat', 'jtc', 'gar'] as const;
export type ColonneRang = typeof COLONNES_RANG[number];

const tris = new WeakMap<readonly (number | null)[], Float64Array>();

/** Centile (0 à 100) de la valeur v parmi les valeurs non nulles de la colonne ; les égalités comptent pour moitié. */
export function centile(col: readonly (number | null)[] | undefined, v: number | null | undefined): number | null {
  if (!col || v == null) return null;
  let s = tris.get(col);
  if (!s) {
    s = Float64Array.from(col.filter((x): x is number => x != null)).sort();
    tris.set(col, s);
  }
  if (s.length < 2) return null;
  let lo = 0, hi = s.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (s[m] < v) lo = m + 1; else hi = m; }
  let lo2 = lo, hi2 = s.length;
  while (lo2 < hi2) { const m = (lo2 + hi2) >> 1; if (s[m] <= v) lo2 = m + 1; else hi2 = m; }
  return ((lo + (lo2 - lo) / 2) / s.length) * 100;
}

/** Centiles d'une commune pour toutes les colonnes de COLONNES_RANG (arrondis à l'unité). */
export function centilesCommune(c: Communes, i: number): Partial<Record<ColonneRang, number>> {
  const out: Partial<Record<ColonneRang, number>> = {};
  for (const k of COLONNES_RANG) {
    const p = centile(c[k], c[k]?.[i]);
    if (p != null) out[k] = Math.round(p);
  }
  return out;
}
