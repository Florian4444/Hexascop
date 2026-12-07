// Échelles de couleur : divergente (écart de reste à vivre avec la référence) et séquentielle (indicateurs).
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

/** Classe d'écart (indice dans classesLegende : 0 = le plus cher … 10 = le moins cher), -1 si indisponible. */
export function classeEcart(ecart: number | null): number {
  if (ecart == null || Number.isNaN(ecart)) return -1;
  const a = Math.abs(ecart);
  if (a < BORNES[0]) return STEPS;
  let k = 0;
  while (k < BORNES.length - 1 && a >= BORNES[k + 1]) k++;
  return ecart < 0 ? STEPS - 1 - k : STEPS + 1 + k;
}

/** Classe séquentielle (0 à 6) d'une valeur, -1 si indisponible. */
export function classeSeq(v: number | null, bornes: number[]): number {
  if (v == null || Number.isNaN(v)) return -1;
  let k = 0;
  while (k < bornes.length && v >= bornes[k]) k++;
  return k;
}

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

export const ACCENT: RGB = [242, 193, 78];

// Rampe séquentielle (indicateurs de niveau) : une seule teinte violette, du plus clair (valeurs basses)
// au plus foncé (valeurs hautes). Violet plutôt qu'orange ou bleu, pour ne pas reprendre les pôles
// « plus cher » / « moins cher » de l'échelle divergente. Construite en OKLCH (L 0,92 → 0,48, teinte 305° → 295°) :
// luminosité monotone, écart ΔL ≈ 0,07 entre classes voisines, classe la plus foncée à 2,5:1 sur #0d1830.
export const SEQ = ['#ebdefd', '#d6c2f4', '#c0a7ea', '#aa8ddd', '#9374cf', '#7c5cbd', '#6646a8'];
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
    // Un seuil égal au minimum laisserait la première classe vide (« moins de 0 % ») : il est sauté.
    if (b <= v[0]) continue;
    if (!out.length || b > out[out.length - 1]) out.push(b);
  }
  // Valeurs toutes égales : un seul seuil, à cette valeur.
  if (!out.length) out.push(Math.round(v[0] / pas) * pas);
  return out;
}

// Carte bivariée : palette 3 × 3 construite en OKLab. Ligne = tercile de l'indicateur principal (bas → haut, vers le vert),
// colonne = tercile de l'indicateur croisé (bas → haut, vers le violet) ; indice = 3 × ligne + colonne. Luminosité
// décroissante avec chaque indicateur (L 0,95 → 0,51). Sur les 36 paires de cases : ΔE OKLab ≥ 10,5 en protanopie et
// deutéranopie (la palette de Stevens tombe à 2,2 entre « rose » et « bleu »), ≥ 13,1 en vision normale ; case la plus
// foncée à 3,2:1 sur #0d1830. Chaque case porte en plus son effectif et l'info-bulle nomme les deux terciles.
export const BIV = ['#eeeeee', '#c9c3f9', '#a795ff', '#b1d7a9', '#8daeb7', '#6c85bf', '#71be60', '#4a9877', '#237182'];
const BIV_RGB: RGB[] = BIV.map((h) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16)) as RGB);
export const couleurBiv = (k: number): RGB => (k < 0 ? INDISPO_RGB : BIV_RGB[k]);

/** Terciles (deux seuils) des valeurs finies, arrondis au pas si l'arrondi ne les confond pas. */
export function terciles(valeurs: ArrayLike<number>, pas: number): [number, number] | null {
  const v = Float64Array.from(valeurs).filter((x) => Number.isFinite(x)).sort();
  if (v.length < 3) return null;
  const q = (t: number) => v[Math.floor(t * (v.length - 1))];
  const b1 = q(1 / 3), b2 = q(2 / 3);
  const r1 = Math.round(b1 / pas) * pas, r2 = Math.round(b2 / pas) * pas;
  return r1 > v[0] && r2 > r1 ? [r1, r2] : [b1, b2];
}

/** Tercile (0, 1, 2) d'une valeur, -1 si indisponible. */
export const classeTercile = (v: number | null, b: [number, number]) => (v == null || Number.isNaN(v) ? -1 : v < b[0] ? 0 : v < b[1] ? 1 : 2);

// Familles de communes : palette catégorielle de référence (8 teintes, version fond sombre), dans l'ordre validé.
// Sur une carte, toutes les paires comptent et huit teintes ne peuvent pas toutes se distinguer pour une vision
// des couleurs atypique : la légende nomme chaque famille, permet de n'en montrer qu'une, et l'info-bulle la nomme.
// Ordre des teintes pour les familles (triées des plus peuplées aux plus petites communes) : les paires les
// plus proches (rose / rouge, jaune / orange) vont à des familles de tailles éloignées ; les familles sont
// recalculées à chaque mise à jour des données, la légende et l'info-bulle portent toujours leur nom.
export const CAT = ['#e24d8b', '#9887ef', '#00a888', '#d28e05', '#338ced', '#0aac23', '#e76624', '#eb6263'];
const CAT_RGB: RGB[] = CAT.map((h) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16)) as RGB);
export const couleurCat = (k: number | null): RGB => (k == null || k < 0 || Number.isNaN(k) ? INDISPO_RGB : CAT_RGB[k % CAT_RGB.length]);
