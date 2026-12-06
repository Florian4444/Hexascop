// Services : accessibilité aux médecins généralistes (APL, DREES), équipements du quotidien (BPE, Insee)
// et déploiement de la fibre optique (Indicateur France Très Haut Débit, ANCT d'après l'Arcep).
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { CACHE, download, resolveDataGouv, lines, splitCsv, num, log, round } from '../lib/util.js';

/**
 * Équipements retenus (ordre fixe, repris par le site) : clé → codes TYPEQU de la BPE.
 * Libellés et définitions : https://www.insee.fr/fr/metadonnees/source/fichier/TYPEQU_2025.csv
 */
export const EQUIPEMENTS = [
  ['medecin', ['D265']],
  ['pharmacie', ['D307']],
  ['supermarche', ['B104', 'B105']],
  ['boulangerie', ['B207']],
  ['ecole', ['C107', 'C108', 'C109']],
  ['college', ['C201']],
  ['lycee', ['C301', 'C302']],
  ['poste', ['A206', 'A207', 'A208']],
  ['urgences', ['D106']],
];

/** Ajoute une valeur sous une clé normalisée (géographie la plus récente connue), en fusionnant les doublons. */
function ranger(m, code, val, fusion, normaliser) {
  const k = normaliser(code) ?? code;
  m.set(k, m.has(k) ? fusion(m.get(k), val) : val);
}

/** APL aux médecins généralistes : Map(code → { apl, w }) pour le dernier millésime du classeur. */
export async function loadApl(src, normaliser) {
  // Ressource la plus récente du jeu data.gouv.fr (le classeur est republié chaque année sous la même adresse).
  const res = await resolveDataGouv(src.dataset_id, new RegExp(src.motif, 'i'));
  const file = await download(res.url, `drees/apl-medecins-generalistes-${String(res.last_modified).slice(0, 10)}.xlsx`);
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  const feuilles = wb.worksheets.filter((w) => /^APL \d{4}$/.test(w.name)).sort((a, b) => a.name.localeCompare(b.name));
  if (!feuilles.length) throw new Error('APL : aucune feuille « APL AAAA »');
  const ws = feuilles[feuilles.length - 1];
  const annee = Number(ws.name.slice(4));
  const communes = new Map();
  let s = 0, w = 0;
  ws.eachRow((row) => {
    const v = row.values;
    const code = typeof v[1] === 'string' ? v[1].trim() : null;
    if (!code || !/^[0-9][0-9AB][0-9]{3}$/.test(code)) return;
    const apl = num(v[3]), pop = num(v[7]);
    if (apl == null) return;
    // Moyenne pondérée par la population standardisée (note de la DREES) en cas de fusion de communes.
    ranger(communes, code, { apl, w: pop ?? 0 }, (a, b) => {
      const t = a.w + b.w;
      return { apl: t ? (a.apl * a.w + b.apl * b.w) / t : a.apl, w: t };
    }, normaliser);
    if (pop) { s += apl * pop; w += pop; }
  });
  for (const [k, o] of communes) communes.set(k, round(o.apl, 2));
  const france = w ? round(s / w, 2) : null;
  log(`APL médecins généralistes ${annee} : ${communes.size} communes, moyenne ${france}`);
  return { communes, annee, france };
}

/** Équipements de la BPE : nombre par commune et points géolocalisés, par type retenu. */
export async function loadBpe(src, normaliser) {
  const codes = EQUIPEMENTS.flatMap(([, c]) => c);
  const extrait = path.join(CACHE, 'insee', `bpe-${src.annee}-${codes.join('-')}.csv`);
  if (!fs.existsSync(extrait)) {
    const zip = await download(src.url, `insee/bpe-${src.annee}.zip`);
    log('BPE : extraction des équipements retenus…');
    await new Promise((res, rej) => {
      const out = fs.createWriteStream(extrait + '.part');
      const p = spawn('sh', ['-c', `unzip -p "${zip}" | LC_ALL=C grep -E '^"AN";|"(${codes.join('|')})"'`]);
      p.stdout.pipe(out);
      p.on('error', rej);
      p.on('close', (code) => (code === 0 ? out.close(res) : rej(new Error(`extraction BPE : code ${code}`))));
    });
    fs.renameSync(extrait + '.part', extrait);
  }
  const typeDe = new Map(EQUIPEMENTS.flatMap(([k, c], i) => c.map((t) => [t, i])));
  const nombres = EQUIPEMENTS.map(() => new Map());
  const points = EQUIPEMENTS.map(() => []);
  let idx = null, n = 0, sansXY = 0;
  for await (const l of lines(extrait)) {
    const v = splitCsv(l, ';');
    if (!idx) { idx = Object.fromEntries(v.map((h, i) => [h, i])); continue; }
    const t = typeDe.get(v[idx.TYPEQU]);
    if (t == null) continue;
    n++;
    ranger(nombres[t], v[idx.DEPCOM], 1, (a, b) => a + b, normaliser);
    const lon = num(v[idx.LONGITUDE]), lat = num(v[idx.LATITUDE]);
    if (lon == null || lat == null) { sansXY++; continue; }
    points[t].push({ lon, lat });
  }
  if (!idx || !n) throw new Error('BPE : aucun équipement lu');
  log(`BPE ${src.annee} : ${n} équipements retenus (${sansXY} sans coordonnées)`);
  return { nombres, points, annee: src.annee };
}

/** Part des locaux raccordables à la fibre (FttH) : Map(code → { locaux, ftth }), trimestre de l'indicateur. */
export async function loadFibre(src, normaliser) {
  const res = await resolveDataGouv(src.dataset_id, new RegExp(src.motif, 'i'));
  const file = await download(res.url, `anct/indicateur-fthd-${String(res.last_modified).slice(0, 10)}.csv`);
  const communes = new Map();
  let idx = null, trimestre = null, totL = 0, totF = 0;
  for await (const l of lines(file)) {
    const v = splitCsv(l.replace(/^﻿/, ''), ',');
    if (!idx) { idx = Object.fromEntries(v.map((h, i) => [h.trim(), i])); continue; }
    const locaux = num(v[idx.locaux_arcep]), ftth = num(v[idx.locaux_ftth]);
    if (locaux == null || ftth == null) continue;
    trimestre ??= v[idx.trimestre];
    // Une commune déployée par plusieurs opérateurs apparaît en plusieurs « communes partielles » : on les additionne.
    ranger(communes, v[idx.insee_com], { locaux, ftth }, (a, b) => ({ locaux: a.locaux + b.locaux, ftth: a.ftth + b.ftth }), normaliser);
    totL += locaux; totF += ftth;
  }
  const part = (o) => (o.locaux > 0 ? round(Math.min(100, (100 * o.ftth) / o.locaux), 1) : null);
  const out = new Map([...communes].map(([k, o]) => [k, part(o)]));
  const france = totL ? round((100 * totF) / totL, 1) : null;
  log(`Fibre (${trimestre}) : ${out.size} communes, ${france} % des locaux raccordables`);
  return { communes: out, trimestre, france };
}
