// Niveau IRIS (3.7) pour les communes d'au moins 10 000 habitants : contours IGN (Contours… IRIS®, service WFS de la
// Géoplateforme), niveau de vie médian (Filosofi, Insee) et indicateurs du recensement (logement, activité).
// Sortie : public/data/iris/<département>.json (TopoJSON simplifié, valeurs dans les propriétés), chargé par la carte
// au zoom. Un IRIS absent d'une source (géographie différente d'un millésime à l'autre, secret statistique) n'a pas de
// valeur pour cet indicateur : jamais d'estimation.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import mapshaper from 'mapshaper';
import { download, unzipEntry, lines, splitCsv, fetchRetry, log, warn, CACHE, OUT } from '../lib/util.js';

/** Population minimale d'une commune (ou d'un arrondissement de Paris, Lyon, Marseille) pour la découper en IRIS. */
export const SEUIL_IRIS = 10_000;
/** Colonnes des valeurs d'un IRIS, dans l'ordre du tableau `v` des propriétés. */
export const VARIABLES_IRIS = ['rev', 'cho', 'prop', 'hlm', 'vac', 'pop'];

const nombre = (s) => {
  if (s == null || s === '' || /^(s|nd|ns)$/i.test(s)) return null;
  const v = Number(String(s).replace(',', '.'));
  return Number.isFinite(v) ? v : null;
};
const part = (n, d) => (n != null && d ? Math.round((n / d) * 1000) / 10 : null);

async function* csv(file, sep = ';') {
  let idx = null;
  for await (const l of lines(file)) {
    const v = splitCsv(l.replace(/^﻿/, ''), sep);
    if (!idx) { idx = Object.fromEntries(v.map((h, i) => [h.trim().toUpperCase(), i])); continue; }
    yield (k) => v[idx[k]];
  }
}
const fichierInsee = async (url, motif, nom) => unzipEntry(await download(url, `insee/${path.basename(url)}`), motif, `insee/${nom}`);

/** Valeurs par code IRIS : niveau de vie médian, chômage, propriétaires, HLM, vacance, population des ménages. */
async function valeursIris(src) {
  const m = new Map();
  const get = (k) => { let x = m.get(k); if (!x) m.set(k, (x = [null, null, null, null, null, null])); return x; };
  const fRev = await fichierInsee(src.iris_revenus.url, /^BASE_TD_FILO_IRIS_\d+_DISP\.csv$/i, path.basename(src.iris_revenus.url, '.zip') + '.csv');
  let colMed = null;
  for await (const g of csv(fRev)) {
    colMed ??= ['DISP_MED21', 'DISP_MED22', 'DISP_MED23', 'DISP_MED20'].find((k) => g(k) !== undefined);
    const v = nombre(g(colMed));
    if (v != null) get(g('IRIS'))[0] = v;
  }
  const fAct = await fichierInsee(src.iris_activite.url, /^base-ic-activite-residents-\d+\.csv$/i, path.basename(src.iris_activite.url, '.zip') + '.csv');
  let an = null;
  for await (const g of csv(fAct)) {
    an ??= ['P22', 'P23', 'P21', 'P24'].find((p) => g(`${p}_ACT1564`) !== undefined);
    const act = nombre(g(`${an}_ACT1564`)), cho = nombre(g(`${an}_CHOM1564`));
    if (act) get(g('IRIS'))[1] = part(cho, act);
  }
  const fLog = await fichierInsee(src.iris_logement.url, /^base-ic-logement-\d+\.csv$/i, path.basename(src.iris_logement.url, '.zip') + '.csv');
  for await (const g of csv(fLog)) {
    const rp = nombre(g(`${an}_RP`)), lg = nombre(g(`${an}_LOG`));
    const x = get(g('IRIS'));
    if (rp) { x[2] = part(nombre(g(`${an}_RP_PROP`)), rp); x[3] = part(nombre(g(`${an}_RP_LOCHLMV`)), rp); }
    if (lg) x[4] = part(nombre(g(`${an}_LOGVAC`)), lg);
    const pm = nombre(g(`${an}_PMEN`));
    if (pm != null) x[5] = Math.round(pm);
  }
  return { valeurs: m, recensement: an ? Number(`20${an.slice(1)}`) : null, filosofi: colMed ? Number(`20${colMed.slice(-2)}`) : null };
}

/** Contours IRIS des communes d'un département (WFS, mis en cache par département et par mois). */
async function contoursDep(src, dep, codes) {
  const mois = new Date().toISOString().slice(0, 7);
  const dest = path.join(CACHE, 'ign', 'iris', `${dep}-${mois}.geojson`);
  if (fs.existsSync(dest) && fs.statSync(dest).size > 0) return JSON.parse(await fsp.readFile(dest, 'utf8'));
  await fsp.mkdir(path.dirname(dest), { recursive: true });
  const features = [];
  // Requêtes de 40 communes au plus (longueur de l'adresse), 5 000 objets par page.
  for (let k = 0; k < codes.length; k += 40) {
    const filtre = `code_insee IN (${codes.slice(k, k + 40).map((c) => `'${c}'`).join(',')})`;
    for (let debut = 0; ; debut += 5000) {
      const u = `${src.iris_contours.wfs}?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&TYPENAMES=${src.iris_contours.couche}`
        + `&OUTPUTFORMAT=application/json&SRSNAME=EPSG:4326&COUNT=5000&STARTINDEX=${debut}&CQL_FILTER=${encodeURIComponent(filtre)}`;
      const r = await fetchRetry(u);
      if (!r.ok) throw new Error(`HTTP ${r.status} pour les IRIS du département ${dep}`);
      const fc = await r.json();
      features.push(...fc.features);
      if (fc.features.length < 5000) break;
    }
  }
  const fc = { type: 'FeatureCollection', features };
  await fsp.writeFile(dest, JSON.stringify(fc));
  return fc;
}

/**
 * Écrit les fichiers IRIS par département. `communes` : [{ code, dep, pop }] (arrondissements compris, communes PLM exclues).
 * Renvoie les métadonnées (sources, couverture) pour meta.json.
 */
export async function buildIris(src, communes, { interval = 25, quantization = 100000 } = {}) {
  const retenues = communes.filter((c) => (c.pop ?? 0) >= SEUIL_IRIS);
  const parDep = new Map();
  for (const c of retenues) { if (!parDep.has(c.dep)) parDep.set(c.dep, []); parDep.get(c.dep).push(c.code); }
  const { valeurs, recensement, filosofi } = await valeursIris(src);
  const dossier = path.join(OUT, 'iris');
  await fsp.mkdir(dossier, { recursive: true });
  let nIris = 0, total = 0;
  const avec = [0, 0, 0, 0, 0, 0];
  const communesIris = new Set();
  for (const [dep, codes] of [...parDep].sort()) {
    let fc;
    try { fc = await contoursDep(src, dep, codes); } catch (e) { warn(`IRIS du département ${dep} indisponibles : ${e.message}`); continue; }
    const features = [];
    for (const f of fc.features) {
      const p = f.properties ?? {};
      const code = p.code_iris ?? `${p.code_insee}${p.iris}`;
      // Commune non découpée (un seul IRIS, code en 0000) : sans intérêt à ce niveau.
      if (!f.geometry || /0000$/.test(code)) continue;
      const v = valeurs.get(code) ?? [null, null, null, null, null, null];
      v.forEach((x, k) => { if (x != null) avec[k]++; });
      communesIris.add(p.code_insee);
      features.push({ type: 'Feature', geometry: f.geometry, properties: { c: code, n: p.nom_iris ?? '', m: p.code_insee, t: p.type_iris ?? '', v: JSON.stringify(v) } });
    }
    if (!features.length) continue;
    const res = await mapshaper.applyCommands(
      `-i iris.json -simplify interval=${interval} keep-shapes -clean -o format=topojson quantization=${quantization} id-field=c out.json`,
      { 'iris.json': { type: 'FeatureCollection', features } },
    );
    // Valeurs remises en tableau (mapshaper n'exporte que des propriétés simples).
    const topo = JSON.parse(res['out.json']);
    for (const o of Object.values(topo.objects)) for (const g of o.geometries ?? []) if (g.properties) g.properties.v = JSON.parse(g.properties.v);
    const txt = JSON.stringify(topo);
    await fsp.writeFile(path.join(dossier, `${dep}.json`), txt);
    nIris += features.length;
    total += Buffer.byteLength(txt);
  }
  log(`IRIS : ${nIris} IRIS dans ${communesIris.size} communes de plus de ${SEUIL_IRIS} habitants (${retenues.length} visées), ${(total / 1024 / 1024).toFixed(1)} Mo ; avec valeur : ${VARIABLES_IRIS.map((k, i) => `${k} ${avec[i]}`).join(', ')}`);
  return { seuil: SEUIL_IRIS, communes: communesIris.size, visees: retenues.length, iris: nIris, deps: [...parDep.keys()].sort(), recensement, filosofi, couverture: Object.fromEntries(VARIABLES_IRIS.map((k, i) => [k, avec[i]])) };
}
