// Risques et chaleur : arrêtés de catastrophe naturelle (base GASPAR), potentiel radon (ASNR)
// et nombre annuel de jours très chauds projeté (Météo-France, Climadiag Commune).
import { download, resolveDataGouv, lines, splitCsv, num, log } from '../lib/util.js';

/** Familles d'arrêtés CatNat, dans l'ordre repris par le site. */
export const FAMILLES_CATNAT = ['inondations', 'secheresse', 'mouvements', 'autres'];
const famille = (risque) => {
  const r = risque.toLowerCase();
  if (r.startsWith('inondation')) return 0;
  // « Sécheresse » désigne les mouvements de terrain différentiels dus au retrait-gonflement des argiles.
  if (r.startsWith('sécheresse') || r.includes('argiles')) return 1;
  if (r.startsWith('mouvement')) return 2;
  return 3;
};

const cacheNom = (res, dossier, nom) => `${dossier}/${nom}-${String(res.last_modified).slice(0, 10)}.csv`;

/**
 * Arrêtés de reconnaissance de l'état de catastrophe naturelle depuis 1982 :
 * Map(code → [inondations, sécheresse, mouvements, autres, année du dernier arrêté]).
 * Les doublons (même commune, même aléa, même période) sont comptés une fois.
 */
export async function loadCatnat(src, normaliser) {
  const res = await resolveDataGouv(src.dataset_id, new RegExp(src.motif, 'i'));
  const file = await download(res.url, cacheNom(res, 'gaspar', 'catnat'));
  const vus = new Set();
  const communes = new Map();
  let lignes = 0, premier = '9999', dernier = '0000';
  for await (const l of lines(file)) {
    const v = splitCsv(l, ';');
    // Fichier sans en-tête : identifiant ; code commune ; libellé ; … ; aléa (13e) ; début ; fin ; date de l'arrêté.
    if (v.length < 16 || !/^[0-9][0-9AB][0-9]{3}$/.test(v[1])) continue;
    lignes++;
    const code = normaliser(v[1]) ?? v[1];
    const cle = `${code}|${v[12]}|${v[13].slice(0, 10)}|${v[14].slice(0, 10)}`;
    if (vus.has(cle)) continue;
    vus.add(cle);
    if (!communes.has(code)) communes.set(code, [0, 0, 0, 0, null]);
    const o = communes.get(code);
    o[famille(v[12])]++;
    const an = v[15].slice(0, 4);
    if (/^\d{4}$/.test(an)) {
      if (o[4] == null || Number(an) > o[4]) o[4] = Number(an);
      if (an > dernier) dernier = an;
      if (an < premier) premier = an;
    }
  }
  if (!lignes) throw new Error('CatNat : aucune ligne lue');
  log(`CatNat : ${lignes} lignes, ${vus.size} arrêtés distincts, ${communes.size} communes (${premier}-${dernier})`);
  return { communes, premier: Number(premier), dernier: Number(dernier) };
}

/** Potentiel radon (catégorie 1 à 3) par commune ; la plus élevée en cas de fusion. */
export async function loadRadon(src, normaliser) {
  const res = await resolveDataGouv(src.dataset_id, /radon\.csv$/i);
  const file = await download(res.url, cacheNom(res, 'asnr', 'radon'));
  const communes = new Map();
  let idx = null;
  for await (const l of lines(file)) {
    const v = splitCsv(l.replace(/^﻿/, ''), ';');
    if (!idx) { idx = Object.fromEntries(v.map((h, i) => [h.trim(), i])); continue; }
    // Les codes des départements 01 à 09 y ont perdu leur zéro initial (1001 pour 01001).
    const brut = v[idx.insee_com]?.trim(), cat = num(v[idx.classe_potentiel]);
    const code = brut && /^\d{4}$/.test(brut) ? brut.padStart(5, '0') : brut;
    if (!code || ![1, 2, 3].includes(cat)) continue;
    const k = normaliser(code) ?? code;
    communes.set(k, Math.max(communes.get(k) ?? 0, cat));
  }
  log(`Radon : ${communes.size} communes`);
  return { communes };
}

/**
 * Jours très chauds par an : Map(code → [référence 1976-2005, 2030, 2050, 2050 bas, 2050 haut, 2100]).
 * Horizons de la trajectoire de réchauffement de référence pour l'adaptation (TRACC), médiane des projections.
 */
export async function loadChaleur(src, normaliser) {
  const res = await resolveDataGouv(src.dataset_id, /-commune\.csv$/i);
  const file = await download(res.url, cacheNom(res, 'meteofrance', 'jours-tres-chauds'));
  const communes = new Map();
  const COL = { '2005': 0, '2030': 1, '2050': 2, '2100': 5 };
  let idx = null;
  for await (const l of lines(file)) {
    const v = splitCsv(l.replace(/^﻿/, ''), ',');
    if (!idx) { idx = Object.fromEntries(v.map((h, i) => [h.trim(), i])); continue; }
    const an = v[idx.date_mesure]?.slice(0, 4);
    const j = COL[an];
    const val = num(v[idx.valeur]);
    if (j == null || val == null) continue;
    const code = v[idx.geocode_commune];
    const k = normaliser(code) ?? code;
    if (!communes.has(k)) communes.set(k, [null, null, null, null, null, null]);
    const o = communes.get(k);
    if (o[j] != null) continue; // commune fusionnée : première commune déléguée retenue
    o[j] = val;
    if (an === '2050') { o[3] = num(v[idx.scenario_bas]); o[4] = num(v[idx.scenario_haut]); }
  }
  log(`Jours très chauds : ${communes.size} communes`);
  return { communes };
}
