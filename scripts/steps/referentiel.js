// Référentiel des communes (géographie au 1er janvier 2025) : contours Etalab,
// arrondissements municipaux de Paris, Lyon et Marseille, populations, unités urbaines.
import fs from 'node:fs';
import zlib from 'node:zlib';
import ExcelJS from 'exceljs';
import { download, unzipEntry, lines, splitCsv, num, log, CACHE } from '../lib/util.js';
import path from 'node:path';

export const PLM = { '75056': '75', '69123': '69', '13055': '13' };
export const isArm = (code) => /^(751\d\d|6938\d|132\d\d)$/.test(code);
export const plmParent = (code) =>
  code.startsWith('751') ? '75056' : code.startsWith('6938') ? '69123' : code.startsWith('132') ? '13055' : null;

function readGeojsonGz(file) {
  return JSON.parse(zlib.gunzipSync(fs.readFileSync(file)).toString('utf8'));
}

export async function loadContours(src) {
  const fCom = await download(src.communes, 'geo/communes-50m-2025.geojson.gz');
  const fDep = await download(src.departements, 'geo/departements-50m-2025.geojson.gz');
  const fReg = await download(src.regions, 'geo/regions-50m-2025.geojson.gz');
  const fArm = await download(src.arrondissements_municipaux, 'geo/arrondissements-municipaux.geojson');

  const com = readGeojsonGz(fCom);
  const arm = JSON.parse(fs.readFileSync(fArm, 'utf8'));
  // Départements uniquement (métropole et DROM) : les collectivités d'outre-mer sont écartées.
  const isDep = (code) => /^(\d\d|2A|2B|971|972|973|974|976)$/.test(code);
  const departements = readGeojsonGz(fDep);
  departements.features = departements.features.filter((f) => isDep(f.properties.code));
  const regionsFc = readGeojsonGz(fReg);
  regionsFc.features = regionsFc.features.filter((f) => !/^(97[5-9]|98)/.test(f.properties.code) && Number(f.properties.code) < 100);
  const depCodes = new Set(departements.features.map((f) => f.properties.code));
  const features = [];
  let horsDep = 0;
  for (const f of com.features) {
    const p = f.properties;
    if (PLM[p.code]) continue; // remplacées par les arrondissements
    if (!depCodes.has(p.departement)) { horsDep++; continue; } // collectivités d'outre-mer
    features.push({ type: 'Feature', properties: { code: p.code, nom: p.nom, dep: p.departement, reg: p.region }, geometry: f.geometry });
  }
  // Le fichier Etalab contient déjà les arrondissements municipaux ; l'API Découpage
  // administratif ne sert que de secours si l'un d'eux manquait.
  const present = new Set(features.map((f) => f.properties.code));
  let armEtalab = 0, armSecours = 0;
  for (const f of arm.features) {
    const p = f.properties;
    if (present.has(p.code)) { armEtalab++; continue; }
    armSecours++;
    features.push({ type: 'Feature', properties: { code: p.code, nom: p.nom, dep: p.codeDepartement, reg: p.codeRegion }, geometry: f.geometry });
  }
  log(`contours : ${com.features.length} entités 2025 (dont ${horsDep} hors départements, écartées) ; arrondissements municipaux : ${armEtalab} dans Etalab, ${armSecours} ajoutés depuis geo.api.gouv.fr → ${features.length} unités`);
  return {
    communes: { type: 'FeatureCollection', features },
    departements,
    regions: regionsFc,
  };
}

/** Populations de référence 2023 (géographie 2025), arrondissements PLM inclus. */
export async function loadPopulation(src) {
  const zip = await download(src.url, 'insee/populations-2023.zip');
  const csv = await unzipEntry(zip, /donnees_communes\.csv$/, 'insee/populations-2023-communes.csv');
  const pop = new Map();
  let header;
  for await (const line of lines(csv)) {
    const v = splitCsv(line, ';');
    if (!header) { header = v; continue; }
    const r = Object.fromEntries(header.map((h, i) => [h, v[i]]));
    pop.set(r.COM, num(r.PMUN));
  }
  log(`populations : ${pop.size} communes / arrondissements`);
  return pop;
}

/** Unités urbaines 2020 (géographie 2025) : code commune → code UU. */
export async function loadUnitesUrbaines(src) {
  const zip = await download(src.url, 'insee/uu2020-2025.zip');
  const xlsx = await unzipEntry(zip, /\.xlsx$/, 'insee/uu2020-2025.xlsx');
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(xlsx);
  const ws = wb.getWorksheet('Composition_communale');
  const uu = new Map();
  let cols = null;
  ws.eachRow((row) => {
    const v = row.values.slice(1).map((x) => (x == null ? '' : String(x)));
    if (!cols) {
      if (v.includes('CODGEO') && v.includes('UU2020')) cols = { code: v.indexOf('CODGEO'), uu: v.indexOf('UU2020') };
      return;
    }
    uu.set(v[cols.code], v[cols.uu]);
  });
  log(`unités urbaines : ${uu.size} communes`);
  return uu;
}

/** Événements du COG : table de correspondance ancien code → code en vigueur à une date. */
export async function loadCogMouvements(src) {
  const file = await download(src.url, 'insee/v_mvt_commune_2026.csv');
  const events = [];
  let header;
  for await (const line of lines(file)) {
    const v = splitCsv(line, ',');
    if (!header) { header = v; continue; }
    const r = Object.fromEntries(header.map((h, i) => [h, v[i]]));
    events.push(r);
  }
  return events;
}

/**
 * Construit une fonction qui ramène un code commune (d'une géographie antérieure)
 * vers la géographie de référence, en appliquant les fusions et changements de code
 * intervenus jusqu'à `dateMax` incluse. Ne touche pas un code déjà valide.
 */
export function makeCodeMapper(events, validCodes, dateMax) {
  const next = new Map();
  for (const e of events) {
    if (e.DATE_EFF > dateMax) continue;
    if (e.TYPECOM_AP !== 'COM' || e.COM_AV === e.COM_AP) continue;
    if (!['COM', 'COMA', 'COMD'].includes(e.TYPECOM_AV)) continue;
    if (!['31', '32', '33', '34', '41', '50'].includes(e.MOD)) continue;
    next.set(e.COM_AV, e.COM_AP);
  }
  return (code) => {
    if (validCodes.has(code)) return code;
    let c = code;
    for (let i = 0; i < 10 && next.has(c); i++) {
      c = next.get(c);
      if (validCodes.has(c)) return c;
    }
    return null;
  };
}
