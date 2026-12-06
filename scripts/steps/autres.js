// Revenus (Filosofi), carburants (flux instantané), taxe foncière (REI).
import fs from 'node:fs';
import { CACHE, download, unzipEntry, resolveDataGouv, lines, splitCsv, num, median, round, log, warn } from '../lib/util.js';

/** Filosofi 2023 : niveau de vie médian (€/an) par commune, arrondissement et département. */
export async function loadFilosofi(src) {
  const zip = await download(src.url, 'insee/filosofi-2023.zip');
  const csv = await unzipEntry(zip, /_data\.csv$/, 'insee/filosofi-2023-data.csv');
  const communes = new Map();
  const departements = new Map();
  let france = null;
  let header;
  for await (const line of lines(csv)) {
    const v = splitCsv(line, ';');
    if (!header) { header = v; continue; }
    const r = Object.fromEntries(header.map((h, i) => [h, v[i]]));
    if (r.FILOSOFI_MEASURE !== src.mesure) continue;
    const val = num(r.OBS_VALUE);
    if (r.GEO_OBJECT === 'COM' || r.GEO_OBJECT === 'ARM') communes.set(r.GEO, val);
    else if (r.GEO_OBJECT === 'DEP') departements.set(r.GEO, val);
    else if (r.GEO_OBJECT === 'FRANCE' || r.GEO_OBJECT === 'FRA' || r.GEO_OBJECT === 'FRMETRO') france = val;
  }
  const dispo = [...communes.values()].filter((x) => x != null).length;
  log(`Filosofi : ${communes.size} communes/arrondissements listés, ${dispo} avec une médiane diffusée`);
  return { communes, departements, france };
}

/** Département d'un point de vente à partir de son code postal. */
function depFromCp(cp) {
  if (!cp || cp.length < 5) return null;
  if (cp.startsWith('97')) return cp.slice(0, 3);
  if (cp.startsWith('20')) return Number(cp) < 20200 ? '2A' : '2B';
  return cp.slice(0, 2);
}

/** Prix médian du gazole et du SP95-E10 par département (flux instantané). */
export async function loadCarburants(src) {
  const zip = await download(src.url, 'carb/instantane.zip', { force: !process.env.CACHE_CARBURANTS });
  const xml = await unzipEntry(zip, /\.xml$/i, `carb/instantane-${Date.now()}.xml`);
  const text = fs.readFileSync(xml, 'latin1');
  fs.unlinkSync(xml);
  const prix = Object.fromEntries(Object.keys(src.carburants).map((k) => [k, new Map()]));
  let maxDate = '';
  const pdvs = [];
  for (const m of text.matchAll(/<pdv\b([^>]*)>([\s\S]*?)<\/pdv>/g)) {
    const cp = /cp="(\d+)"/.exec(m[1])?.[1];
    const items = [];
    for (const p of m[2].matchAll(/<prix\b[^>]*nom="([^"]+)"[^>]*maj="([^"]+)"[^>]*valeur="([\d.]+)"/g)) {
      items.push({ nom: p[1], maj: p[2], valeur: Number(p[3]) });
      if (p[2] > maxDate) maxDate = p[2];
    }
    pdvs.push({ dep: depFromCp(cp), items });
  }
  const limite = new Date(new Date(maxDate.replace(' ', 'T')).getTime() - src.fraicheur_jours * 86400e3)
    .toISOString().slice(0, 10);
  let stations = 0;
  for (const { dep, items } of pdvs) {
    if (!dep) continue;
    stations++;
    for (const [key, nom] of Object.entries(src.carburants)) {
      const it = items.find((i) => i.nom === nom);
      if (!it || it.maj.slice(0, 10) < limite) continue;
      // Les prix > 10 sont en millièmes d'euro dans d'anciennes versions du flux.
      const val = it.valeur > 10 ? it.valeur / 1000 : it.valeur;
      if (!prix[key].has(dep)) prix[key].set(dep, []);
      prix[key].get(dep).push(val);
    }
  }
  const departements = new Map();
  const all = new Set(Object.values(prix).flatMap((m) => [...m.keys()]));
  for (const dep of all) {
    const o = {};
    for (const k of Object.keys(prix)) {
      const arr = prix[k].get(dep) ?? [];
      o[k] = arr.length ? round(median(arr), 3) : null;
      o[`${k}_n`] = arr.length;
    }
    departements.set(dep, o);
  }
  log(`carburants : ${stations} stations, ${departements.size} départements, prix au ${maxDate}`);
  return { departements, date: maxDate, limite };
}

/** Taux de taxe foncière sur les propriétés bâties (REI, dernier millésime publié). */
export async function loadRei(src) {
  const res = await resolveDataGouv(src.dataset_id, /REI-(\d{4})/);
  const annee = /REI-(\d{4})/.exec(res.title)?.[1];
  const zip = await download(res.url, `rei/rei${annee}.zip`);
  const csv = await unzipEntry(zip, /^REI_\d{4}\.csv$/, `rei/REI_${annee}.csv`);
  const communes = new Map();
  let header, idx;
  for await (const line of lines(csv, { encoding: 'latin1' })) {
    const v = line.split(';');
    if (!header) {
      header = v;
      idx = Object.fromEntries(header.map((h, i) => [h, i]));
      for (const col of Object.values(src.variables)) if (idx[col] == null) throw new Error(`REI : colonne ${col} absente`);
      continue;
    }
    const code = v[idx.DEP] + v[idx.COM];
    const get = (k) => num(v[idx[src.variables[k]]]) ?? 0;
    const commune = num(v[idx[src.variables.commune]]);
    if (commune == null) continue;
    const total = Object.keys(src.variables).reduce((s, k) => s + get(k), 0);
    communes.set(code, {
      commune: round(commune, 2),
      interco: round(get('intercommunalite'), 2),
      total: round(total, 2),
    });
  }
  log(`REI ${annee} : ${communes.size} communes avec un taux communal de TFPB`);
  return { communes, annee: Number(annee), url: res.url };
}

/**
 * Salaire net mensuel moyen EQTP (Insee, Base Tous salariés) par commune, intercommunalité et département.
 * Le fichier source (8 Go décompressé) est lu en flux ; seules les lignes de la mesure voulue sont gardées.
 */
export async function loadSalaires(src) {
  const { spawn } = await import('node:child_process');
  const path = await import('node:path');
  const extrait = path.join(CACHE, 'insee', `salaires-${src.tableau}.csv`);
  if (!fs.existsSync(extrait)) {
    const zip = await download(src.url, 'insee/dossier_complet_csv.zip');
    log('Salaires : extraction des lignes utiles du dossier complet…');
    await new Promise((res, rej) => {
      const out = fs.createWriteStream(extrait);
      const p = spawn('sh', ['-c', `unzip -p "${zip}" dossier_complet.csv | LC_ALL=C grep -F ';${src.tableau};' | LC_ALL=C grep -F ';${src.mesure};'`]);
      p.stdout.pipe(out);
      p.on('error', rej);
      p.on('close', (code) => (code === 0 ? res() : rej(new Error(`extraction salaires : code ${code}`))));
    });
  }
  const communes = new Map(), epci = new Map(), departements = new Map();
  let france = null, annee = null;
  for await (const line of lines(extrait)) {
    // GEO_REF;GEO_OBJECT;GEO;TIME_PERIOD;ID_TAB;DS;TAB_MEASURE;OBS_VALUE;OBS_STATUS;...
    const v = line.split(';');
    if (v[4] !== src.tableau || v[6] !== src.mesure) continue;
    const val = num(v[7]);
    annee = v[3];
    if (v[1] === 'COM' || v[1] === 'ARM') communes.set(v[2], val);
    else if (v[1] === 'EPCI') epci.set(v[2], val);
    else if (v[1] === 'DEP') departements.set(v[2], val);
    else if (v[1] === 'FRANCE' && v[2] === 'F') france = val;
  }
  // Composition communale des intercommunalités (même géographie que le dossier complet).
  const zipE = await download(src.epci_url, 'insee/epci-2026.zip');
  const xlsx = await unzipEntry(zipE, /\.xlsx$/i, 'insee/epci-2026.xlsx');
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(xlsx);
  const ws = wb.getWorksheet('Composition_communale');
  const comEpci = new Map(), nomEpci = new Map();
  ws.eachRow((row, i) => {
    if (i <= 6) return;
    const [, codgeo, , e, libe] = row.values;
    if (codgeo && e) { comEpci.set(String(codgeo), String(e)); nomEpci.set(String(e), String(libe)); }
  });
  const dispo = [...communes.values()].filter((x) => x != null).length;
  log(`Salaires ${annee} : ${dispo} communes publiées sur ${communes.size}, ${[...epci.values()].filter((x) => x != null).length} intercommunalités, ${departements.size} départements`);
  return { communes, epci, departements, france, annee, comEpci, nomEpci };
}
