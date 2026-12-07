// Vue en hexagones (3.6) : une grille de cellules de même surface, calculée dans le navigateur.
// Chaque commune est rattachée à la cellule qui contient son point de référence (coordonnées de la colonne x, y) ;
// la valeur d'une cellule est la moyenne de ses communes pondérée par la population, comme pour les intercommunalités.
// La grille est tracée en projection Web Mercator (celle de la carte) : les cellules y sont régulières, et leur
// surface au sol est exacte à 46,5° de latitude (centre de l'Hexagone), un peu plus grande au nord, plus petite au sud
// (± 10 % entre Lille et Perpignan) ; outre-mer, les cellules sont plus petites au sol (environ −30 %).
import type { Feature, Polygon } from 'geojson';

const R = 6378137;
const LAT0 = (46.5 * Math.PI) / 180;
const K = 1 / Math.cos(LAT0);
const S3 = Math.sqrt(3);

/** Rayons des cellules (km, du centre à un sommet) selon le zoom : grandes cellules en vue d'ensemble, petites de près. */
export const TAILLES_HEX: [zoomMin: number, km: number][] = [[0, 12], [7, 5], [8.8, 2.5]];
export const tailleHex = (zoom: number) => TAILLES_HEX.reduce((t, [z, km]) => (zoom >= z ? km : t), TAILLES_HEX[0][1]);
/** Surface d'une cellule (km²) au centre de l'Hexagone. */
export const surfaceHex = (km: number) => (3 * S3 * km * km) / 2;

const versMerc = (lon: number, lat: number): [number, number] =>
  [(R * lon * Math.PI) / 180, R * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360))];
const versLonLat = (x: number, y: number): [number, number] =>
  [Math.round(((x / R) * 180) / Math.PI * 1e5) / 1e5, Math.round((((2 * Math.atan(Math.exp(y / R)) - Math.PI / 2) * 180) / Math.PI) * 1e5) / 1e5];

/** Cellule (coordonnées axiales q, r) contenant un point, pour des hexagones « pointe en haut » de rayon s (mètres Mercator). */
export function cellule(lon: number, lat: number, s: number): [number, number] {
  const [x, y] = versMerc(lon, lat);
  const qf = ((S3 / 3) * x - y / 3) / s, rf = ((2 / 3) * y) / s;
  // Arrondi en coordonnées cubiques.
  let q = Math.round(qf), r = Math.round(rf);
  const sf = -qf - rf, si = Math.round(sf);
  const dq = Math.abs(q - qf), dr = Math.abs(r - rf), ds = Math.abs(si - sf);
  if (dq > dr && dq > ds) q = -r - si;
  else if (dr > ds) r = -q - si;
  return [q, r];
}

/** Contour d'une cellule (six sommets, anneau fermé). */
export function contour(q: number, r: number, s: number): [number, number][] {
  const cx = s * S3 * (q + r / 2), cy = s * 1.5 * r;
  const pts: [number, number][] = [];
  for (let k = 0; k < 6; k++) {
    const a = (Math.PI / 180) * (60 * k - 30);
    pts.push(versLonLat(cx + s * Math.cos(a), cy + s * Math.sin(a)));
  }
  pts.push(pts[0]);
  return pts;
}

export interface Grille {
  km: number;
  /** Code de la cellule de chaque commune (null : sans coordonnées). */
  cle: (string | null)[];
  /** Contours, avec pour nom la commune la plus peuplée de la cellule. */
  features: Feature<Polygon, { code: string; nom: string }>[];
  emprises: Map<string, [number, number, number, number]>;
}

/** Grille d'une taille donnée pour toutes les communes. */
export function construireGrille(x: (number | null)[], y: (number | null)[], pop: (number | null)[], nom: string[], km: number): Grille {
  const s = km * 1000 * K;
  const cle: (string | null)[] = new Array(x.length).fill(null);
  const cellules = new Map<string, { q: number; r: number; nom: string; pop: number }>();
  for (let i = 0; i < x.length; i++) {
    const lon = x[i], lat = y[i];
    if (lon == null || lat == null) continue;
    const [q, r] = cellule(lon, lat, s);
    const k = `h${km}:${q}:${r}`;
    cle[i] = k;
    const c = cellules.get(k), p = pop[i] ?? 0;
    if (!c) cellules.set(k, { q, r, nom: nom[i], pop: p });
    else if (p > c.pop) { c.nom = nom[i]; c.pop = p; }
  }
  const features: Grille['features'] = [];
  const emprises = new Map<string, [number, number, number, number]>();
  for (const [code, c] of cellules) {
    const anneau = contour(c.q, c.r, s);
    features.push({ type: 'Feature', geometry: { type: 'Polygon', coordinates: [anneau] }, properties: { code, nom: `Autour de ${c.nom}` } });
    const xs = anneau.map((p) => p[0]), ys = anneau.map((p) => p[1]);
    emprises.set(code, [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]);
  }
  return { km, cle, features, emprises };
}
