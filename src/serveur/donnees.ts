// Données lues à la compilation (pages statiques) depuis public/data, une seule fois pour toutes les pages.
import fs from 'node:fs';
import path from 'node:path';
import { centilesCommune, type ColonneRang } from '../rangs';
import { decoderCommunes, GROUPES, type Communes, type CommunesBrutes, type Departement, type DetailCommune, type Meta } from '../data';
import { calcCommune, calcDepartement, type Detail, type Params } from '../calc';
import { medianePonderee } from '../stats';
import { DEFAUTS, cheminCommune, cheminDepartement } from '../commun';
import type { ContexteFiche } from '../fiche';

const DIR = path.resolve(process.cwd(), 'public/data');
const lire = <T>(f: string): T => JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'));

export interface Base {
  meta: Meta;
  deps: Departement[];
  depByCode: Map<string, Departement>;
  c: Communes;
  idx: Map<string, number>;
  /** Réglages par défaut de la carte (dépenses courantes : base publiée dans meta). */
  params: Params;
  /** Reste à vivre de chaque commune avec ces réglages (NaN si incalculable). */
  ravs: Float64Array;
  reference: { rav: number | null; libelle: string };
  ctx: ContexteFiche;
}

let base: Base | null = null;
export function donnees(): Base {
  if (base) return base;
  if (!fs.existsSync(path.join(DIR, 'meta.json'))) throw new Error('public/data absent : lancer « npm run donnees » (ou « npm run build-data »).');
  const meta = lire<Meta>('meta.json');
  const deps = lire<Departement[]>('departements.json');
  const depByCode = new Map(deps.map((d) => [d.code, d]));
  const c = decoderCommunes(lire<CommunesBrutes>('communes.json'));
  for (const g of Object.keys(GROUPES) as (keyof typeof GROUPES)[]) {
    const b = lire<Record<string, unknown>>(`communes-${g}.json`);
    for (const k of GROUPES[g]) (c as any)[k] = b[k];
  }
  const idx = new Map(c.code.map((x, i) => [x, i]));
  const params: Params = { ...DEFAUTS, panierBase: meta.panier.base_par_defaut.valeur_mensuelle_eur };
  const ravs = new Float64Array(c.code.length);
  for (let i = 0; i < ravs.length; i++) ravs[i] = calcCommune(i, c, depByCode.get(c.dep[i]), meta, params).rav ?? NaN;
  // Même référence que la carte : la commune où vit le Français médian.
  const reference = { rav: medianePonderee(ravs, c.pop), libelle: 'la commune du Français médian' };
  const ctx: ContexteFiche = { c, meta, params, dep: (code) => depByCode.get(code), reference, chezMoi: null };
  base = { meta, deps, depByCode, c, idx, params, ravs, reference, ctx };
  return base;
}

const details = new Map<string, Record<string, DetailCommune>>();
export function detail(dep: string, code: string): DetailCommune | null {
  if (!details.has(dep)) details.set(dep, lire(`detail/${dep}.json`));
  return details.get(dep)![code] ?? null;
}

export const detailDep = (code: string): Detail | null => {
  const b = donnees();
  const d = b.depByCode.get(code);
  return d ? calcDepartement(d, b.meta, b.params) : null;
};

export const urlCommune = (i: number) => { const { c } = donnees(); return cheminCommune(c.nom[i], c.code[i]); };
export const urlDepartement = (code: string) => cheminDepartement(donnees().depByCode.get(code)?.nom ?? code, code);
export const rav = (i: number) => { const v = donnees().ravs[i]; return Number.isNaN(v) ? null : v; };

/** Communes les plus proches (centroïdes), par une grille de 0,2° pour éviter 35 000² distances. */
let grille: Map<string, number[]> | null = null;
const PAS = 0.2;
const cle = (x: number, y: number) => `${Math.floor(x / PAS)}:${Math.floor(y / PAS)}`;
export function voisines(i: number, n = 8): number[] {
  const { c } = donnees();
  if (!grille) {
    grille = new Map();
    for (let k = 0; k < c.code.length; k++) {
      if (c.x[k] == null || c.y[k] == null) continue;
      const g = cle(c.x[k]!, c.y[k]!);
      if (!grille.has(g)) grille.set(g, []);
      grille.get(g)!.push(k);
    }
  }
  const x = c.x[i], y = c.y[i];
  if (x == null || y == null) return [];
  const gx = Math.floor(x / PAS), gy = Math.floor(y / PAS);
  const cos = Math.cos((y * Math.PI) / 180);
  for (let r = 1; r <= 6; r++) {
    const cand: [number, number][] = [];
    for (let a = gx - r; a <= gx + r; a++) for (let b = gy - r; b <= gy + r; b++) {
      for (const k of grille.get(`${a}:${b}`) ?? []) {
        if (k === i) continue;
        const dx = (c.x[k]! - x) * cos, dy = c.y[k]! - y;
        cand.push([dx * dx + dy * dy, k]);
      }
    }
    // Rayon suffisant : les n plus proches sont forcément dans le carré déjà parcouru.
    cand.sort((p, q) => p[0] - q[0]);
    if (cand.length >= n && Math.sqrt(cand[n - 1][0]) <= r * PAS * cos) return cand.slice(0, n).map((p) => p[1]);
    if (r === 6) return cand.slice(0, n).map((p) => p[1]);
  }
  return [];
}

/** Distance à vol d'oiseau en km entre deux communes. */
export function distanceKm(i: number, k: number): number | null {
  const { c } = donnees();
  if (c.x[i] == null || c.x[k] == null) return null;
  const R = 6371, rad = Math.PI / 180;
  const dLat = (c.y[k]! - c.y[i]!) * rad, dLon = (c.x[k]! - c.x[i]!) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(c.y[i]! * rad) * Math.cos(c.y[k]! * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

/** Ce que l'île de simulation d'une page commune embarque : la commune seule (indice 0), son département, son détail
 *  et la référence de la carte. Les métadonnées (communes à toutes les pages) sont lues dans data/meta.json. */
export interface DonneesIle {
  c: Communes;
  dep: Departement | null;
  /** Code Insee : le détail de la commune (detail/{dep}.json) n'est chargé qu'au premier changement de réglage. */
  code: string;
  reference: number | null;
  centiles: Partial<Record<ColonneRang, number>>;
}
/** Colonnes que la fiche d'une page commune ne lit pas (cadre de vie : détail du département ; positions : centiles
 *  précalculés ; séries, famille, intercommunalité, coordonnées : carte seulement). */
const HORS_ILE = new Set(['pf', 'no2', 'tmo', 'gel', 'eau', 'pxe', 'cam', 'vio', 'dpe', 'con', 'cre', 'irv', 'sva', 'svm', 'typ', 'ep', 'x', 'y', 'la', 'fa', 'gar', 'jtc']);
export function donneesIle(i: number): DonneesIle {
  const { c, reference, depByCode } = donnees();
  const un: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(c)) if (Array.isArray(v) && k !== 'zones' && !HORS_ILE.has(k)) un[k] = [v[i]];
  un.zones = [c.zones[c.z[i]]];
  un.z = [0];
  // Du département, la fiche et le calcul n'utilisent que le nom, le salaire moyen (repli) et les carburants.
  const d = depByCode.get(c.dep[i]);
  const dep = d ? ({ code: d.code, nom: d.nom, salaire: d.salaire, carburant: d.carburant } as Departement) : null;
  return { c: un as unknown as Communes, dep, code: c.code[i], reference: reference.rav, centiles: centilesCommune(c, i) };
}

// ——— Historique (journal.json, changements/<département>.json, écrits par scripts/historiser.js) ———
interface ChangementsDep { debut: string; derniere_modif: Record<string, string> }
const cacheChangements = new Map<string, ChangementsDep | null>();
let journalDebut: string | null | undefined;
/** Date de début du suivi des données, ou null si l'historique n'est pas encore publié. */
export function debutSuivi(): string | null {
  if (journalDebut === undefined) {
    const f = path.join(DIR, 'journal.json');
    journalDebut = fs.existsSync(f) ? (JSON.parse(fs.readFileSync(f, 'utf8')) as { debut: string }).debut : null;
  }
  return journalDebut;
}
function changementsDep(dep: string): ChangementsDep | null {
  if (!cacheChangements.has(dep)) {
    const f = path.join(DIR, 'changements', `${dep}.json`);
    cacheChangements.set(dep, fs.existsSync(f) ? lire<ChangementsDep>(`changements/${dep}.json`) : null);
  }
  return cacheChangements.get(dep)!;
}
/**
 * Dernière modification réelle des données d'une commune : date du dernier changement significatif repéré,
 * sinon début du suivi. null sans historique (la date de génération ne dit pas que quelque chose a changé).
 */
export function derniereModif(i: number): string | null {
  const { c } = donnees();
  return changementsDep(c.dep[i])?.derniere_modif[c.code[i]] ?? debutSuivi();
}
/** Dernière modification des données d'un département : la plus récente de ses communes. */
export function derniereModifDep(code: string): string | null {
  const f = changementsDep(code);
  const dates = f ? Object.values(f.derniere_modif) : [];
  return dates.length ? dates.reduce((a, b) => (a > b ? a : b)) : debutSuivi();
}
