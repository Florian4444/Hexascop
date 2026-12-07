// Carte : instance, couches départements et communes, calcul des valeurs affichées, marges.
import type { Geometry } from 'geojson';
import { loadCommuneShapes, loadRegionShapes, loadEpciShapes, chargerGroupes, loadIris, type ProprietesIris } from './data';
import { fragilite } from './calc';
import { Carte, SEUIL_ZOOM_COMMUNES, SEUIL_ZOOM_IRIS, type F, type ModeNiveau } from './map';
import { couleurEcart, couleurSeq, couleurBiv, couleurCat } from './scale';
import { etat, detailCommune, detailDepartement, ecartRef, type IndicateurId } from './etat';
import { INDICATEURS, bornesIndicateur } from './indicateurs';
import { medianePonderee } from './stats';
import { $, mobile } from './dom';
import { afficherInfobulle } from './infobulle';
import { ouvrirFiche, tiroir } from './tiroir';
import { estompee, selectionActive, cleEpci, valeurs, valeurs2, uniteEstompee, croisement, bornesBiv, classeUnite, retenues, filtreActif } from './filtres';
import { nomRegion } from './regions';
import { construireGrille, tailleHex, type Grille } from './hexagones';

export const depFeatures: F[] = [];
export const communeFeatures: F[] = [];
export const depBbox = new Map<string, [number, number, number, number]>();
export const depsCharges = new Set<string>();
export const regionFeatures: F[] = [];
export const epciFeatures: F[] = [];
/** Emprise de chaque région et intercommunalité (clé « niveau:code »), pour zoomer au clic. */
const emprises = new Map<string, [number, number, number, number]>();

export const carte = new Carte($('carte'), {
  onHover: (f, x, y, niveau) => afficherInfobulle(f, x, y, niveau),
  onClick: (f, niveau) => {
    if (niveau === 'departement') {
      const b = depBbox.get(f.properties.code);
      if (b) carte.flyTo([(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], 8);
    } else if (niveau === 'region' || niveau === 'epci' || niveau === 'hexagone') {
      const b = emprises.get(`${niveau}:${f.properties.code}`);
      if (b) carte.cadrer(b);
    } else {
      const i = etat.idx.get(niveau === 'iris' ? (f.properties as unknown as ProprietesIris).m : f.properties.code);
      if (i != null) ouvrirFiche(i, false);
    }
  },
  onView: (zoom, bounds) => {
    if (zoom >= SEUIL_ZOOM_COMMUNES - 0.4) chargerCommunesVisibles(bounds);
    if (zoom >= SEUIL_ZOOM_IRIS - 0.5 && irisDisponible()) chargerIrisVisibles(bounds);
    if (etat.niveau === 'hexagone' && grille?.km !== tailleHex(zoom)) { poserGrille(zoom); majAgregats(); carte.refresh(); }
  },
});

// ——— Calculs ———
/** Reste à vivre de chaque commune pour les paramètres courants (NaN : indisponible), recalculé une fois par mise à jour. */
export let ravs = new Float64Array(0);

export function calculerRavs() {
  const c = etat.communes;
  if (!c) return;
  if (ravs.length !== c.code.length) ravs = new Float64Array(c.code.length);
  for (let i = 0; i < ravs.length; i++) ravs[i] = detailCommune(i).rav ?? NaN;
}

export function calculerReference() {
  const c = etat.communes;
  if (etat.chezMoi && c && etat.idx.has(etat.chezMoi.code)) {
    const r = ravs[etat.idx.get(etat.chezMoi.code)!];
    etat.reference = { rav: Number.isNaN(r) ? null : r, libelle: etat.chezMoi.nom };
    return;
  }
  // Par défaut : la commune où vit le Français médian (pondération par la population).
  let rav: number | null;
  if (c) rav = medianePonderee(ravs, c.pop);
  else {
    const v = etat.deps.map((d) => detailDepartement(d.code)?.rav ?? NaN);
    rav = medianePonderee(v, etat.deps.map((d) => d.pop));
  }
  etat.reference = { rav, libelle: 'la commune du Français médian' };
}

/** Couleur selon l'indicateur : écart de reste à vivre (divergente), indicateur choisi (séquentielle),
 *  ou croisement de deux indicateurs (bivariée, terciles). `ind2` : indicateur croisé, s'il y en a un. */
export function encodage() {
  const ind = INDICATEURS[etat.indicateur];
  const ind2 = bornesBiv ? croisement() : null;
  const seq = etat.indicateur !== 'rav';
  const cat = !!ind.categoriel;
  const bornes = seq && !ind2 && !cat ? bornesIndicateur(etat.indicateur) : [];
  return {
    ind,
    ind2,
    couleur: (rav: number | null, v: number | null, v2: number | null = null) => (cat ? couleurCat(v) : ind2 ? couleurBiv(classeUnite(rav, v, v2))
      : seq ? couleurSeq(v, bornes) : couleurEcart(ecartRef(rav))),
  };
}

/** Calcule u (valeurs, couleur) pour des communes affichées. */
export function majUnites(features: F[]) {
  const c = etat.communes;
  if (!c) return;
  const { ind, ind2, couleur } = encodage();
  const nn = (x: number) => (Number.isNaN(x) ? null : x);
  for (const f of features) {
    const i = etat.idx.get(f.properties.code);
    if (i == null) { f.properties.u = undefined; continue; }
    const r = nn(ravs[i]);
    const v = i < valeurs.length ? nn(valeurs[i]) : ind.commune(i);
    f.properties.u = { code: c.code[i], nom: c.nom[i], rav: r, ecart: ecartRef(r), fragile: fragilite(i, c, etat.params), rgb: couleur(r, v, ind2 ? nn(valeurs2[i]) : null), estompe: selectionActive() && estompee(i) };
  }
}

// ——— Régions et intercommunalités ———
export interface Agregat { nom: string; rav: number | null; v: number | null; v2: number | null; pop: number; n: number }
/** Valeurs des régions et intercommunalités : moyennes des communes (ou des départements) pondérées par la population. */
export const agregats = { region: new Map<string, Agregat>(), epci: new Map<string, Agregat>(), hexagone: new Map<string, Agregat>() };

// ——— Hexagones ———
/** Grilles déjà calculées (une par taille) et grille affichée. */
const grilles = new Map<number, Grille>();
export let grille: Grille | null = null;
/** Calcule (une fois par taille) et affiche la grille adaptée au zoom. */
function poserGrille(zoom = carte.zoom) {
  const c = etat.communes;
  if (!c) return;
  const km = tailleHex(zoom);
  let g = grilles.get(km);
  if (!g) {
    g = construireGrille(c.x, c.y, c.pop, c.nom, km);
    for (const [k, b] of g.emprises) emprises.set(`hexagone:${k}`, b);
    grilles.set(km, g);
  }
  grille = g;
  carte.setHexagones(String(km), g.features as unknown as F[]);
}

type Entree = [cle: string, nom: string, pop: number, rav: number, v: number, v2: number];
function moyennes(cles: Iterable<Entree>): Map<string, Agregat> {
  const acc = new Map<string, { nom: string; s: number[]; w: number[]; pop: number; n: number }>();
  for (const [k, nom, pop, ...x] of cles) {
    let a = acc.get(k);
    if (!a) acc.set(k, (a = { nom, s: [0, 0, 0], w: [0, 0, 0], pop: 0, n: 0 }));
    a.n++; a.pop += pop;
    for (let j = 0; j < 3; j++) if (!Number.isNaN(x[j])) { a.s[j] += x[j] * pop; a.w[j] += pop; }
  }
  const m = (a: { s: number[]; w: number[] }, j: number) => (a.w[j] ? a.s[j] / a.w[j] : null);
  return new Map([...acc].map(([k, a]) => [k, { nom: a.nom, rav: m(a, 0), v: m(a, 1), v2: m(a, 2), pop: a.pop, n: a.n }]));
}

/** Recalcule les valeurs et couleurs des régions et intercommunalités. */
export function majAgregats() {
  const { ind, ind2, couleur } = encodage();
  const rav = etat.indicateur === 'rav';
  agregats.region = moyennes(etat.deps.map((d) => [d.reg, nomRegion(d.reg), d.pop ?? 0, detailDepartement(d.code)?.rav ?? NaN, ind.departement(d.code) ?? NaN, ind2?.departement(d.code) ?? NaN]));
  const c = etat.communes;
  if (c?.ep && valeurs.length === c.code.length) {
    const noms = new Map((etat.meta.epcis ?? []).map(([k, n]) => [k, n]));
    agregats.epci = moyennes((function* () {
      for (let i = 0; i < c.code.length; i++) {
        const k = cleEpci(i);
        const p = c.pop[i] ?? 0;
        yield [k, noms.get(k) ?? c.nom[i], p, ravs[i], rav ? ravs[i] : valeurs[i], ind2 ? valeurs2[i] : NaN] as Entree;
      }
    })());
  }
  const g = etat.niveau === 'hexagone' ? grille : null;
  const retenuesHex = new Set<string>();
  if (g && c && valeurs.length === c.code.length) {
    const noms = new Map(g.features.map((f) => [f.properties.code, f.properties.nom]));
    agregats.hexagone = moyennes((function* () {
      for (let i = 0; i < c.code.length; i++) {
        const k = g.cle[i];
        if (k == null) continue;
        if (retenues[i]) retenuesHex.add(k);
        yield [k, noms.get(k) ?? '', c.pop[i] ?? 0, ravs[i], rav ? ravs[i] : valeurs[i], ind2 ? valeurs2[i] : NaN] as Entree;
      }
    })());
  }
  // Familles de communes : la famille la plus répandue (en nombre de communes) de la région ou de l'intercommunalité, pas une moyenne.
  if (ind.categoriel && c?.typ) {
    const acc = { region: new Map<string, Map<number, number>>(), epci: new Map<string, Map<number, number>>(), hexagone: new Map<string, Map<number, number>>() };
    for (let i = 0; i < c.code.length; i++) {
      const t = c.typ[i];
      if (t == null) continue;
      const cles = [['region', etat.depByCode.get(c.dep[i])?.reg ?? ''], ...(c.ep ? [['epci', cleEpci(i)]] : []), ...(g?.cle[i] ? [['hexagone', g.cle[i]]] : [])] as ['region' | 'epci' | 'hexagone', string][];
      for (const [niv, k] of cles) {
        const m = acc[niv].get(k) ?? new Map<number, number>();
        m.set(t, (m.get(t) ?? 0) + 1);
        acc[niv].set(k, m);
      }
    }
    for (const niv of ['region', 'epci', 'hexagone'] as const) for (const [k, a] of agregats[niv]) {
      const m = acc[niv].get(k);
      a.v = m ? [...m].sort((x, y) => y[1] - x[1])[0][0] : null;
    }
  }
  const hexFeatures = (g?.features ?? []) as unknown as F[];
  for (const [niveau, fs] of [['region', regionFeatures], ['epci', epciFeatures], ['hexagone', hexFeatures]] as const) {
    for (const f of fs) {
      const code = f.properties.code;
      const a = agregats[niveau].get(code);
      if (!a) { f.properties.u = undefined; continue; }
      f.properties.u = { code, nom: a.nom, rav: a.rav, ecart: ecartRef(a.rav), fragile: null, rgb: couleur(a.rav, a.v, a.v2),
        estompe: uniteEstompee(niveau, code, a.rav, a.v, a.v2, filtreActif() ? retenuesHex : undefined) };
    }
  }
}

export function cadrerUnite(niveau: 'region' | 'epci' | 'hexagone', code: string) {
  const b = emprises.get(`${niveau}:${code}`);
  if (b) carte.cadrer(b);
}

/** Choisit le niveau de la carte ; charge au besoin les contours et la colonne d'intercommunalité. */
export async function choisirNiveau(m: ModeNiveau, apres: () => void) {
  if (m === 'region' && !regionFeatures.length) {
    const fc = await loadRegionShapes();
    for (const f of fc.features as unknown as F[]) { emprises.set(`region:${f.properties.code}`, bbox(f.geometry)); regionFeatures.push(f); }
    carte.setRegions(regionFeatures);
  }
  if (m === 'epci' && !epciFeatures.length) {
    const [fc] = await Promise.all([loadEpciShapes(), etat.communes ? chargerGroupes(etat.communes, ['epci']) : null]);
    for (const f of fc.features as unknown as F[]) { emprises.set(`epci:${f.properties.code}`, bbox(f.geometry)); epciFeatures.push(f); }
    carte.setEpcis(epciFeatures);
  }
  etat.niveau = m;
  if (m === 'hexagone') poserGrille();
  carte.setMode(m);
  apres();
}

// ——— Quartiers IRIS (communes d'au moins 10 000 habitants) ———
/** Indicateurs disponibles à l'IRIS : rang de la valeur dans le tableau `v` des propriétés. */
export const INDICATEURS_IRIS: Partial<Record<IndicateurId, number>> = { revenu: 0, chomage: 1, proprietaires: 2, sociaux: 3, vacants: 4 };
export const irisFeatures: F[] = [];
const irisCharges = new Set<string>();
/** IRIS montrés au zoom : carte automatique, indicateur disponible à ce niveau, sans croisement. */
export const irisDisponible = () => etat.niveau === 'auto' && INDICATEURS_IRIS[etat.indicateur] != null && !croisement() && !!etat.meta?.sources.iris;

/** Valeurs et couleurs des IRIS chargés (même échelle que les communes). */
export function majIris(features: F[] = irisFeatures) {
  const actif = irisDisponible();
  carte.setIrisActif(actif);
  if (!actif) return;
  const k = INDICATEURS_IRIS[etat.indicateur]!;
  const { couleur } = encodage();
  const sel = selectionActive();
  for (const f of features) {
    const p = f.properties as unknown as ProprietesIris;
    const v = p.v[k] ?? null;
    const i = etat.idx.get(p.m);
    f.properties.u = { code: p.code, nom: p.n, rav: null, ecart: null, fragile: null, rgb: couleur(null, v, null), estompe: sel && (i == null || estompee(i)) };
  }
}

async function chargerIrisVisibles([w, s, e, n]: [number, number, number, number]) {
  const avecIris = new Set<string>(etat.meta.sources.iris?.deps ?? []);
  const nouveaux = [...depBbox].filter(([c, b]) => avecIris.has(c) && !irisCharges.has(c) && b[0] < e && b[2] > w && b[1] < n && b[3] > s).map(([c]) => c);
  for (const dep of nouveaux) {
    irisCharges.add(dep);
    loadIris(dep).then((fc) => {
      const f = fc.features as unknown as F[];
      majIris(f);
      irisFeatures.push(...f);
      carte.ajouterIris(dep, f);
    }, () => irisCharges.delete(dep));
  }
}

// ——— Chargement progressif des communes ———
export async function chargerCommunesVisibles([w, s, e, n]: [number, number, number, number]) {
  if (!etat.communes) return;
  const visibles = [...depBbox].filter(([, b]) => b[0] < e && b[2] > w && b[1] < n && b[3] > s).map(([c]) => c);
  const nouveaux = visibles.filter((c) => !depsCharges.has(c));
  if (!nouveaux.length) return;
  nouveaux.forEach((c) => depsCharges.add(c));
  // Les départements demandés ensemble forment un seul calque (moins d'appels de dessin à chaque image).
  const fcs = await Promise.all(nouveaux.map((dep) => loadCommuneShapes(dep).catch(() => { depsCharges.delete(dep); return null; })));
  const f: F[] = [];
  for (const fc of fcs) if (fc) f.push(...(fc.features as unknown as F[]));
  majUnites(f);
  communeFeatures.push(...f);
  carte.ajouterCommunes(nouveaux.join('-'), f);
}

export function bbox(g: Geometry): [number, number, number, number] {
  let w = 180, s = 90, e = -180, n = -90;
  const visit = (c: any) => {
    if (typeof c[0] === 'number') { w = Math.min(w, c[0]); e = Math.max(e, c[0]); s = Math.min(s, c[1]); n = Math.max(n, c[1]); }
    else c.forEach(visit);
  };
  visit((g as any).coordinates);
  return [w, s, e, n];
}

/** Marges de la carte : panneaux latéraux et tiroir ouvert. */
export function margesCarte() {
  const w = window.innerWidth, h = window.innerHeight;
  if (mobile()) {
    // Entre la barre d'outils et la légende (en bas), ou le tiroir quand il est ouvert (la légende se masque alors).
    const haut = document.querySelector('.outils')!.getBoundingClientRect().bottom;
    const bas = tiroir ? Math.round(h * 0.5) : Math.round(h - $('legende').getBoundingClientRect().top);
    return { top: Math.round(haut + 10), bottom: bas + 10, left: 0, right: 0 };
  }
  const droite = tiroir ? (tiroir.type === 'comparateur' ? Math.min(600, w * 0.5) : 400) + 20 : Math.min(320, w * 0.22);
  if (w < 1100 && h > w) {
    // Tablette en portrait : la carte occupe toute la largeur sous la barre d'outils.
    const haut = document.querySelector('.outils')!.getBoundingClientRect().bottom;
    return { top: Math.round(haut + 10), bottom: 60, left: 20, right: tiroir ? droite : 20 };
  }
  return { top: 70, bottom: 60, left: Math.min(380, w * 0.26), right: droite };
}
