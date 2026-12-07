// Cadre de vie (3.9) : qualité de l'air, climat actuel, eau potable (conformité et prix), délinquance enregistrée,
// étiquettes énergie (DPE), construction neuve, créations d'entreprises, bornes de recharge.
// Chaque fonction renvoie des Map indexées par code commune (géographie 2025 après normalisation).
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import readline from 'node:readline';
import unzipper from 'unzipper';
import ExcelJS from 'exceljs';
import { download, lines, splitCsv, resolveDataGouv, getJSON, num, log, warn, CACHE, ROOT } from '../lib/util.js';

const jour = (res) => String(res.last_modified).slice(0, 10);
const r1 = (v) => (v == null ? null : Math.round(v * 10) / 10);

/** Fichiers « indicateurs territoriaux » d'Ecolab (data.gouv.fr) : même schéma pour tous (date_mesure, geocode_commune, valeur…). */
async function ecolab(src, nom) {
  const res = await resolveDataGouv(src.dataset_id, /- commune|commune\.csv$/i);
  const file = await download(res.url, `ecolab/${nom}-${jour(res)}.csv`);
  return { file, maj: jour(res) };
}
async function* lignesCsv(file, sep = ',', opts = {}) {
  let idx = null;
  for await (const l of lines(file, opts)) {
    const v = splitCsv(l.replace(/^﻿/, ''), sep).map((x) => x.trim());
    if (!idx) { idx = Object.fromEntries(v.map((h, i) => [h, i])); continue; }
    yield (k) => v[idx[k]];
  }
}

/** Qualité de l'air (Ineris, modèle CHIMERE + mesures) : moyennes annuelles de fond, dernière année. Map(code → [PM2,5, NO2]) en µg/m³. */
export async function loadAir(src, normaliser) {
  const { file } = await ecolab(src, 'air');
  const parAn = new Map();
  for await (const g of lignesCsv(file)) {
    const an = g('date_mesure')?.slice(0, 4);
    const p = g('polluant');
    if (p !== 'PM2.5' && p !== 'NO2') continue;
    if (!parAn.has(an)) parAn.set(an, new Map());
    const m = parAn.get(an);
    const k = normaliser(g('geocode_commune')) ?? g('geocode_commune');
    if (!m.has(k)) m.set(k, [null, null]);
    const o = m.get(k);
    const j = p === 'PM2.5' ? 0 : 1;
    if (o[j] == null) o[j] = r1(num(g('valeur')));
  }
  const annee = [...parAn.keys()].sort().pop();
  const communes = parAn.get(annee) ?? new Map();
  log(`Qualité de l'air ${annee} : ${communes.size} communes`);
  return { communes, annee: Number(annee) };
}

/**
 * Climat (Météo-France, Climadiag Commune) : température moyenne annuelle (moyenne des quatre saisons ; Hexagone seulement,
 * les saisons des outre-mer n'ont pas la même durée) et jours de gel par an. Map(code → [référence 1976-2005, horizon 2050]).
 */
export async function loadClimat(srcTemp, srcGel, normaliser) {
  const SAISONS = new Set(['hiver', 'printemps', 'été', 'automne']);
  const H = { '2005': 0, '2050': 1 };
  const temp = new Map();
  for await (const g of lignesCsv((await ecolab(srcTemp, 'temperature')).file)) {
    const j = H[g('date_mesure')?.slice(0, 4)];
    if (j == null || !SAISONS.has(g('saison'))) continue;
    const k = normaliser(g('geocode_commune')) ?? g('geocode_commune');
    if (!temp.has(k)) temp.set(k, [[], []]);
    const v = num(g('valeur'));
    if (v != null) temp.get(k)[j].push(v);
  }
  const tm = new Map();
  for (const [k, [ref, h]] of temp) tm.set(k, [ref.length === 4 ? r1(ref.reduce((a, b) => a + b) / 4) : null, h.length === 4 ? r1(h.reduce((a, b) => a + b) / 4) : null]);
  const gel = new Map();
  for await (const g of lignesCsv((await ecolab(srcGel, 'gel')).file)) {
    const j = H[g('date_mesure')?.slice(0, 4)];
    if (j == null) continue;
    const k = normaliser(g('geocode_commune')) ?? g('geocode_commune');
    if (!gel.has(k)) gel.set(k, [null, null]);
    const o = gel.get(k);
    if (o[j] == null) o[j] = Math.round(num(g('valeur')) ?? NaN);
    if (Number.isNaN(o[j])) o[j] = null;
  }
  log(`Climat : température ${tm.size} communes, gel ${gel.size} communes`);
  return { temperature: tm, gel };
}

/**
 * Conformité de l'eau distribuée (contrôle sanitaire, SISPEA via Ecolab) : part des prélèvements conformes aux limites
 * de qualité, microbiologie et physico-chimie. Dernière année couverte à au moins 90 % ; si la commune relève de plusieurs
 * services, le moins conforme. Map(code → [microbiologie, physico-chimie]) en %.
 */
export async function loadEau(srcMicro, srcPc, normaliser) {
  const lire = async (src, nom) => {
    const parAn = new Map();
    for await (const g of lignesCsv((await ecolab(src, nom)).file)) {
      const an = g('date_mesure')?.slice(0, 4);
      const v = num(g('valeur'));
      if (v == null) continue;
      if (!parAn.has(an)) parAn.set(an, new Map());
      const m = parAn.get(an);
      const k = normaliser(g('geocode_commune')) ?? g('geocode_commune');
      m.set(k, Math.min(m.get(k) ?? Infinity, v));
    }
    const max = Math.max(...[...parAn.values()].map((m) => m.size));
    const annee = [...parAn.keys()].filter((a) => parAn.get(a).size >= 0.9 * max).sort().pop();
    return { m: parAn.get(annee), annee: Number(annee) };
  };
  const mi = await lire(srcMicro, 'eau-microbiologie');
  const pc = await lire(srcPc, 'eau-physico-chimie');
  const communes = new Map();
  for (const k of new Set([...mi.m.keys(), ...pc.m.keys()])) communes.set(k, [r1(mi.m.get(k)) ?? null, r1(pc.m.get(k)) ?? null]);
  log(`Conformité de l'eau ${mi.annee}/${pc.annee} : ${communes.size} communes`);
  return { communes, annee: Math.min(mi.annee, pc.annee) };
}

/** Lit une feuille d'un classeur .xls (format binaire) en passant par Python (xlrd) : renvoie les lignes. */
function lireXls(file, feuille) {
  const out = execFileSync('python3', [path.join(ROOT, 'scripts', 'lib', 'xls-csv.py'), file, feuille], { maxBuffer: 1 << 30, encoding: 'utf8' });
  return out.split('\n').filter(Boolean).map((l) => JSON.parse(l));
}

/**
 * Prix de l'eau (SISPEA, Office français de la biodiversité) : prix TTC au m³ pour une consommation de 120 m³ par an,
 * eau potable (D102.0) et assainissement collectif (D204.0), au 1er janvier de l'année suivant l'exercice.
 * Exercice retenu : le plus récent dont le fichier national est complet (au moins 95 % du plus gros des quatre derniers).
 * Map(code → [eau potable, assainissement collectif]) en €/m³ ; moyenne des services si la commune en compte plusieurs.
 */
export async function loadPrixEau(src, normaliser) {
  const liste = await getJSON(`${src.base}/documents/yearly-extraction-files.json`);
  const taille = (s) => { const m = /([\d.]+)\s*(KB|MB)/i.exec(s); return m ? Number(m[1]) * (m[2].toUpperCase() === 'MB' ? 1024 : 1) : 0; };
  const aep = liste.filter((f) => f.competence === 'EauPotable' && f.fileExtension === 'zip').sort((a, b) => b.year.localeCompare(a.year));
  const recents = aep.slice(0, 4);
  const max = Math.max(...recents.map((f) => taille(f.fileSize)));
  const annee = recents.find((f) => taille(f.fileSize) >= 0.95 * max)?.year;
  if (!annee) throw new Error('SISPEA : aucun exercice complet');
  const prix = async (comp, indicateur) => {
    const zip = await download(`${src.base}/documents/openData/SISPEA_FR_${annee}_${comp}.zip`, `sispea/SISPEA_FR_${annee}_${comp}.zip`);
    const dir = await unzipper.Open.file(zip);
    const e = dir.files.find((f) => /\.xls$/i.test(f.path));
    const xls = path.join(CACHE, 'sispea', path.basename(e.path));
    if (!fs.existsSync(xls)) fs.writeFileSync(xls, await e.buffer());
    const rows = lireXls(xls, 'Entités de gestion');
    const h = rows[0];
    const iId = h.findIndex((x) => /^Id SISPEA de l.entit/i.test(x)), iP = h.indexOf(indicateur);
    if (iId < 0 || iP < 0) throw new Error(`SISPEA ${comp} : colonnes introuvables`);
    const parEntite = new Map();
    for (const r of rows.slice(1)) {
      const v = num(r[iP]);
      if (v != null && v > 0 && v < 20) parEntite.set(String(Math.round(Number(r[iId]))), v);
    }
    // Composition communale des services : commune → entités de gestion.
    const zc = await download(`${src.base}/documents/serviceMembers/CompositionCommunaleServices_${comp}_${annee}.zip`, `sispea/composition-${comp}-${annee}.zip`);
    const dc = await unzipper.Open.file(zc);
    const ex = dc.files.find((f) => /\.xlsx$/i.test(f.path));
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await ex.buffer());
    const ws = wb.worksheets[0];
    const entetes = ws.getRow(1).values.map((x) => String(x ?? ''));
    const jCom = entetes.findIndex((x) => /^Code INSEE de la commune/i.test(x));
    const jEnt = entetes.findIndex((x) => /^Identifiant SISPEA de l.entit/i.test(x));
    if (jCom < 0 || jEnt < 0) throw new Error(`SISPEA composition ${comp} : colonnes introuvables`);
    const communes = new Map();
    ws.eachRow((row, i) => {
      if (i === 1) return;
      const c = row.getCell(jCom).value, e = row.getCell(jEnt).value;
      if (c == null || e == null) return;
      const brut = String(typeof c === 'number' ? Math.round(c) : c).trim();
      const code = /^\d+$/.test(brut) ? brut.padStart(5, '0') : brut.toUpperCase();
      const v = parEntite.get(String(Math.round(Number(e))));
      if (v == null) return;
      const k = normaliser(code) ?? code;
      if (!communes.has(k)) communes.set(k, []);
      communes.get(k).push(v);
    });
    return communes;
  };
  const eau = await prix('AEP', 'D102.0');
  const ass = await prix('AC', 'D204.0');
  const moy = (l) => (l?.length ? Math.round((l.reduce((a, b) => a + b) / l.length) * 100) / 100 : null);
  const communes = new Map();
  for (const k of new Set([...eau.keys(), ...ass.keys()])) communes.set(k, [moy(eau.get(k)), moy(ass.get(k))]);
  log(`Prix de l'eau (exercice ${annee}) : eau potable ${eau.size}, assainissement ${ass.size} communes`);
  return { communes, annee: Number(annee) };
}

/** Indicateurs de délinquance retenus : clé de colonne, libellé exact dans la base du SSMSI. */
export const DELITS = [
  ['cam', 'Cambriolages de logement'],
  ['vio', 'Violences physiques hors cadre familial'],
  ['vol', 'Vols sans violence contre des personnes'],
  ['deg', 'Destructions et dégradations volontaires'],
];

/**
 * Délinquance enregistrée par la police et la gendarmerie (SSMSI), selon le lieu de commission, dernière année.
 * Taux pour 1 000 habitants (pour 1 000 logements pour les cambriolages). Les communes où moins de 5 faits ont été
 * enregistrés une des trois dernières années ne sont pas diffusées (secret statistique) : valeur « nd ».
 * Map(code → [taux ou 'nd' pour chaque indicateur de DELITS]) ; france : taux nationaux.
 */
export async function loadDelinquance(src, normaliser) {
  const res = await resolveDataGouv(src.dataset_id, /donnee-data\.gouv-.*\.csv\.gz$/i);
  const file = await download(res.url, `ssmsi/delinquance-communes-${jour(res)}.csv.gz`);
  const index = new Map(DELITS.map(([k, lib], j) => [lib, j]));
  const parAn = new Map();
  // Totaux nationaux : faits diffusés + (nombre moyen des communes non diffusées du département × nombre de ces communes).
  const tot = new Map();
  let codeCol = null;
  for await (const l of lines(file, { gzip: true })) {
    const v = splitCsv(l.replace(/^﻿/, ''), l.includes(';') ? ';' : ',').map((x) => x.replace(/^"|"$/g, '').trim());
    if (!codeCol) { codeCol = Object.fromEntries(v.map((h, i) => [h, i])); codeCol.code = v.findIndex((h) => /^CODGEO/i.test(h)); continue; }
    const j = index.get(v[codeCol.indicateur]);
    if (j == null) continue;
    const an = v[codeCol.annee];
    if (!parAn.has(an)) { parAn.set(an, new Map()); tot.set(an, DELITS.map(() => ({ n: 0, base: 0 }))); }
    const code = v[codeCol.code];
    const k = normaliser(code) ?? code;
    const m = parAn.get(an);
    if (!m.has(k)) m.set(k, DELITS.map(() => null));
    const diffuse = v[codeCol.est_diffuse] === 'diff';
    const taux = num(v[codeCol.taux_pour_mille]);
    m.get(k)[j] = diffuse ? (taux == null ? null : Math.round(taux * 10) / 10) : 'nd';
    const base = num(v[j === 0 ? codeCol.insee_log : codeCol.insee_pop]) ?? 0;
    const n = diffuse ? num(v[codeCol.nombre]) : num(v[codeCol.complement_info_nombre]);
    const t = tot.get(an)[j];
    if (n != null && base > 0) { t.n += n; t.base += base; }
  }
  const annee = [...parAn.keys()].sort().pop();
  const communes = parAn.get(annee) ?? new Map();
  const france = tot.get(annee).map((t) => (t.base ? Math.round((t.n / t.base) * 10000) / 10 : null));
  log(`Délinquance ${annee} : ${communes.size} communes ; France ${france.join(' / ')} ‰`);
  return { communes, annee: Number(annee), france };
}

/**
 * Étiquettes énergie (ADEME, DPE des logements existants depuis juillet 2021) : nombre de DPE par commune et part
 * classée F ou G. Comptage par département avec l'API d'agrégation de data.ademe.fr. Map(code → [nombre, part F-G %]).
 */
export async function loadDpe(src, departements, normaliser) {
  const cache = path.join(CACHE, 'ademe', `dpe-${new Date().toISOString().slice(0, 7)}.json`);
  let brut;
  if (fs.existsSync(cache)) brut = JSON.parse(fs.readFileSync(cache, 'utf8'));
  else {
    brut = {};
    for (const dep of departements) {
      const url = `${src.api}/values_agg?field=code_insee_ban;etiquette_dpe&agg_size=1000&size=0&qs=${encodeURIComponent(`code_departement_ban:"${dep}"`)}`;
      const d = await getJSON(url);
      if (d.total_other > 0) warn(`DPE ${dep} : ${d.total_other} DPE hors agrégation`);
      for (const a of d.aggs) brut[a.value] = Object.fromEntries(a.aggs.map((e) => [e.value, e.total]));
    }
    fs.mkdirSync(path.dirname(cache), { recursive: true });
    fs.writeFileSync(cache, JSON.stringify(brut));
  }
  const parCode = new Map();
  for (const [code, et] of Object.entries(brut)) {
    const k = normaliser(code) ?? code;
    const o = parCode.get(k) ?? { n: 0, fg: 0 };
    for (const [e, n] of Object.entries(et)) { if (!/^[A-G]$/.test(e)) continue; o.n += n; if (e === 'F' || e === 'G') o.fg += n; }
    parCode.set(k, o);
  }
  const communes = new Map([...parCode].map(([k, o]) => [k, [o.n, o.n ? r1((o.fg / o.n) * 100) : null]]));
  let n = 0, fg = 0;
  for (const o of parCode.values()) { n += o.n; fg += o.fg; }
  log(`DPE : ${communes.size} communes, ${n} diagnostics, ${r1((fg / n) * 100)} % en F ou G`);
  return { communes, france: r1((fg / n) * 100), total: n };
}

/** Logements commencés (Sitadel, SDES, via Ecolab) : moyenne annuelle sur les cinq dernières années. Map(code → logements/an). */
export async function loadConstruction(src, normaliser) {
  const { file } = await ecolab(src, 'logements-commences');
  const parAn = new Map();
  for await (const g of lignesCsv(file)) {
    const an = g('date_mesure')?.slice(0, 4);
    const v = num(g('valeur'));
    if (v == null) continue;
    if (!parAn.has(an)) parAn.set(an, new Map());
    const k = normaliser(g('geocode_commune')) ?? g('geocode_commune');
    parAn.get(an).set(k, (parAn.get(an).get(k) ?? 0) + v);
  }
  const annees = [...parAn.keys()].sort().slice(-5);
  const communes = new Map();
  for (const an of annees) for (const [k, v] of parAn.get(an)) communes.set(k, (communes.get(k) ?? 0) + v / annees.length);
  for (const [k, v] of communes) communes.set(k, r1(v));
  log(`Construction ${annees[0]}-${annees.at(-1)} : ${communes.size} communes`);
  return { communes, debut: Number(annees[0]), fin: Number(annees.at(-1)) };
}

/** Créations d'entreprises (Insee, SIDE) : unités légales créées dans l'année, toutes activités. Map(code → nombre). */
export async function loadCreations(src, normaliser) {
  const zip = await download(src.url, `insee/${path.basename(src.url)}`);
  const dir = await unzipper.Open.file(zip);
  const e = dir.files.find((f) => /_data\.csv$/i.test(f.path));
  const rl = readline.createInterface({ input: e.stream(), crlfDelay: Infinity });
  const parAn = new Map();
  let idx = null;
  for await (const l of rl) {
    const v = l.split(';').map((x) => x.replace(/^"|"$/g, ''));
    if (!idx) { idx = Object.fromEntries(v.map((h, i) => [h, i])); continue; }
    if (v[idx.GEO_OBJECT] !== 'COM' && v[idx.GEO_OBJECT] !== 'ARM') continue;
    if (v[idx.ACTIVITY] !== '_T' || v[idx.LEGAL_FORM] !== '_T') continue;
    const an = v[idx.TIME_PERIOD];
    if (!parAn.has(an)) parAn.set(an, new Map());
    const k = normaliser(v[idx.GEO]) ?? v[idx.GEO];
    parAn.get(an).set(k, (parAn.get(an).get(k) ?? 0) + (num(v[idx.OBS_VALUE]) ?? 0));
  }
  const annee = [...parAn.keys()].sort().pop();
  const communes = parAn.get(annee) ?? new Map();
  log(`Créations d'entreprises ${annee} : ${communes.size} communes`);
  return { communes, annee: Number(annee) };
}

/**
 * Bornes de recharge ouvertes au public (base nationale IRVE consolidée) : points de charge par commune (doublons
 * retirés) et stations, pour la distance à la plus proche. { communes: Map(code → points de charge), stations: [{lon, lat}] }.
 */
export async function loadIrve(src, normaliser) {
  const res = await resolveDataGouv(src.dataset_id, src.motif ? new RegExp(src.motif, 'i') : /statique/i);
  const file = await download(res.url, `irve/irve-statique-${jour(res)}.csv`);
  const vusPdc = new Set(), stations = new Map(), communes = new Map();
  for await (const g of lignesCsv(file)) {
    const pdc = g('id_pdc_itinerance') || g('id_pdc_local');
    if (pdc && vusPdc.has(pdc)) continue;
    if (pdc) vusPdc.add(pdc);
    let lon = num(g('consolidated_longitude')), lat = num(g('consolidated_latitude'));
    if (lon == null || lat == null) {
      const m = /\[?\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*\]?/.exec(g('coordonneesXY') ?? '');
      if (m) { lon = Number(m[1]); lat = Number(m[2]); }
    }
    const code = (g('code_insee_commune') ?? '').trim().toUpperCase();
    if (/^\d[\dAB]\d{3}$/.test(code)) {
      const k = normaliser(code) ?? code;
      communes.set(k, (communes.get(k) ?? 0) + 1);
    }
    const st = g('id_station_itinerance') || `${lon},${lat}`;
    if (lon != null && lat != null && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && !stations.has(st)) stations.set(st, { lon, lat });
  }
  log(`Bornes de recharge : ${vusPdc.size} points de charge, ${stations.size} stations, ${communes.size} communes`);
  return { communes, stations: [...stations.values()], maj: jour(res), points: vusPdc.size };
}
