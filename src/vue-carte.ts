// Carte : instance, couches départements et communes, calcul des valeurs affichées, marges.
import type { Geometry } from 'geojson';
import { loadCommuneShapes } from './data';
import { fragilite } from './calc';
import { Carte, SEUIL_ZOOM_COMMUNES, type F } from './map';
import { couleurEcart, couleurSeq } from './scale';
import { etat, detailCommune, detailDepartement, ecartRef } from './etat';
import { INDICATEURS, bornesIndicateur } from './indicateurs';
import { medianePonderee } from './stats';
import { $, mobile } from './dom';
import { afficherInfobulle } from './infobulle';
import { ouvrirFiche, tiroir } from './tiroir';
import { estompee, selectionActive } from './filtres';

export const depFeatures: F[] = [];
export const communeFeatures: F[] = [];
export const depBbox = new Map<string, [number, number, number, number]>();
export const depsCharges = new Set<string>();

export const carte = new Carte($('carte'), {
  onHover: (f, x, y, niveau) => afficherInfobulle(f, x, y, niveau),
  onClick: (f, niveau) => {
    if (niveau === 'departement') {
      const b = depBbox.get(f.properties.code);
      if (b) carte.flyTo([(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], 8);
    } else {
      const i = etat.idx.get(f.properties.code);
      if (i != null) ouvrirFiche(i, false);
    }
  },
  onView: (zoom, bounds) => { if (zoom >= SEUIL_ZOOM_COMMUNES - 0.4) chargerCommunesVisibles(bounds); },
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

/** Couleur selon l'indicateur : écart de reste à vivre (divergente) ou indicateur choisi (séquentielle). */
export function encodage() {
  const ind = INDICATEURS[etat.indicateur];
  const seq = etat.indicateur !== 'rav';
  const bornes = seq ? bornesIndicateur(etat.indicateur) : [];
  return {
    ind,
    couleur: (rav: number | null, v: number | null) => (seq ? couleurSeq(v, bornes) : couleurEcart(ecartRef(rav))),
  };
}

/** Calcule u (valeurs, couleur) pour des communes affichées. */
export function majUnites(features: F[]) {
  const c = etat.communes;
  if (!c) return;
  const { ind, couleur } = encodage();
  for (const f of features) {
    const i = etat.idx.get(f.properties.code);
    if (i == null) { f.properties.u = undefined; continue; }
    const r = Number.isNaN(ravs[i]) ? null : ravs[i];
    f.properties.u = { code: c.code[i], nom: c.nom[i], rav: r, ecart: ecartRef(r), fragile: fragilite(i, c, etat.params), rgb: couleur(r, ind.commune(i)), estompe: selectionActive() && estompee(i) };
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
