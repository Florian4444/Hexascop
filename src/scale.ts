// Échelles : couleur divergente (écart au « chez moi ») et hauteur (reste à vivre).
import { oklchToRgb, toHex, type RGB } from './oklch';

// Rampe divergente construite en OKLCH : luminosité monotone sur chaque bras,
// gris neutre au centre, pôles chaud (plus cher) et froid (moins cher).
// Validée pour les daltoniens (ΔE OKLab protan 22,8 entre pôles) sur le fond #0d1830.
const STEPS = 5;
const MID = { L: 0.4, C: 0.012, h: 260 };
const WARM = { L: 0.76, C: 0.16, h: 45 };
const COOL = { L: 0.76, C: 0.13, h: 240 };
const arm = (end: typeof WARM): RGB[] =>
  Array.from({ length: STEPS }, (_, i) => {
    const t = (i + 1) / STEPS;
    return oklchToRgb(MID.L + (end.L - MID.L) * t, MID.C + (end.C - MID.C) * t, end.h);
  });

const WARM_ARM = arm(WARM); // du plus proche du centre au plus saturé
const COOL_ARM = arm(COOL);
export const NEUTRE: RGB = oklchToRgb(MID.L, MID.C, MID.h);
export const INDISPO_RGB: RGB = [52, 60, 78];

/** Bornes des classes d'écart mensuel (en €), identiques des deux côtés. */
export const BORNES = [50, 150, 300, 500, 800];

/** Couleur d'une commune selon son écart de reste à vivre avec « chez moi ». */
export function couleurEcart(ecart: number | null): RGB {
  if (ecart == null) return INDISPO_RGB;
  const a = Math.abs(ecart);
  if (a < BORNES[0]) return NEUTRE;
  let k = 0;
  while (k < BORNES.length - 1 && a >= BORNES[k + 1]) k++;
  return ecart > 0 ? COOL_ARM[k] : WARM_ARM[k];
}

/** Classes de la légende, de « bien plus cher » à « bien moins cher ». */
export function classesLegende(): { couleur: string; de: number | null; a: number | null }[] {
  const out: { couleur: string; de: number | null; a: number | null }[] = [];
  for (let k = STEPS - 1; k >= 0; k--) out.push({ couleur: toHex(WARM_ARM[k]), de: -(BORNES[k + 1] ?? Infinity), a: -BORNES[k] });
  out.push({ couleur: toHex(NEUTRE), de: -BORNES[0], a: BORNES[0] });
  for (let k = 0; k < STEPS; k++) out.push({ couleur: toHex(COOL_ARM[k]), de: BORNES[k], a: BORNES[k + 1] ?? Infinity });
  return out;
}

/** Hauteur en « euros » : le reste à vivre, nul s'il est négatif. Multipliée par l'échelle du calque. */
export const hauteur = (rav: number | null) => (rav == null ? 0 : Math.max(0, rav));

/** Mètres par euro selon le niveau d'agrégation (la légende indique la correspondance). */
export const ECHELLE = { departement: 140, commune: 10 };

export const ACCENT: RGB = [242, 193, 78];

// Rampe séquentielle (vue 2D, indicateurs de niveau) : une seule teinte chaude, luminosité croissante.
// Construite en OKLCH (L 0,46 → 0,92, teinte 32° → 58°), validée : luminosité monotone,
// écart ΔL ≥ 0,06 entre classes voisines, classe la plus sombre à 2,4:1 sur #0d1830.
export const SEQ = ['#7c483d', '#9f5743', '#c06949', '#dd7f53', '#f39a68', '#ffb98a', '#ffd8b0'];
const SEQ_RGB: RGB[] = SEQ.map((h) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16)) as RGB);

/** Couleur séquentielle : bornes = 6 seuils croissants pour 7 classes. */
export function couleurSeq(v: number | null, bornes: number[]): RGB {
  if (v == null) return INDISPO_RGB;
  let k = 0;
  while (k < bornes.length && v >= bornes[k]) k++;
  return SEQ_RGB[k];
}

/** Seuils de classes par quantiles (communes), arrondis à un pas lisible. */
export function bornesQuantiles(valeurs: number[], pas: number): number[] {
  const v = valeurs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return [];
  const out: number[] = [];
  for (let k = 1; k < SEQ.length; k++) {
    const b = Math.round(v[Math.floor((k / SEQ.length) * (v.length - 1))] / pas) * pas;
    if (!out.length || b > out[out.length - 1]) out.push(b);
  }
  return out;
}
