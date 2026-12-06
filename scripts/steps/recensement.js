// Recensement de la population (Insee, dossier complet) : logement, emploi, population, déplacements domicile-travail.
// Le dossier complet (8 Go décompressé) est lu une fois en flux ; les lignes des tableaux utiles sont gardées en cache.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { CACHE, download, lines, num, log } from '../lib/util.js';

/** Mesures retenues : clé courte → [tableau, mesure]. */
export const MESURES = {
  log: ['LOG_T2', 'DWELLINGS'], rp: ['LOG_T2', 'DWELLINGS_OCS_DW_MAIN'], rs: ['LOG_T2', 'DWELLINGS_OCS_DW_SEC_DW_OCC'], vac: ['LOG_T2', 'DWELLINGS_OCS_DW_VAC'],
  prop: ['LOG_T10', 'DWELLINGS_OCS_DW_MAIN_TSH_100'], loc: ['LOG_T10', 'DWELLINGS_OCS_DW_MAIN_TSH_200'],
  hlm: ['LOG_T10', 'DWELLINGS_OCS_DW_MAIN_TSH_221'], grat: ['LOG_T10', 'DWELLINGS_OCS_DW_MAIN_TSH_300'],
  act: ['EMP_T4', 'POP_EMPSTA_ENQ_1T2_AGE_Y15T64'], cho: ['EMP_T4', 'POP_EMPSTA_ENQ_2_AGE_Y15T64'],
  occ: ['EMP_T5', 'POP_EMPSTA_ENQ_1_AGE_Y_GE15'], emp: ['EMP_T5', 'NBEMP_AGE_Y_GE15'],
  s_az: ['EMP_T8', 'NBEMP_EMP_ACTIVITY_AZ'], s_be: ['EMP_T8', 'NBEMP_EMP_ACTIVITY_BE'], s_fz: ['EMP_T8', 'NBEMP_EMP_ACTIVITY_FZ'],
  s_gu: ['EMP_T8', 'NBEMP_EMP_ACTIVITY_GU'], s_oq: ['EMP_T8', 'NBEMP_EMP_ACTIVITY_OQ'],
  pop: ['POP_T2', 'POP'],
  // Déplacements domicile-travail (actifs occupés de 15 ans ou plus) : mode principal, travail dans la commune.
  t1: ['ACT_G2', 'POP_TRANS_1'], t2: ['ACT_G2', 'POP_TRANS_2'], t3: ['ACT_G2', 'POP_TRANS_3'], t4: ['ACT_G2', 'POP_TRANS_4'],
  t5: ['ACT_G2', 'POP_TRANS_5'], t6: ['ACT_G2', 'POP_TRANS_6'], ici: ['ACT_T4', 'POP_WORK_AREA_10'],
};
const TABLEAUX = [...new Set(Object.values(MESURES).map(([t]) => t))];
const CLE = new Map(Object.entries(MESURES).map(([k, [t, m]]) => [`${t};${m}`, k]));
const NIVEAUX = new Set(['COM', 'ARM', 'DEP', 'FRANCE']);

/**
 * Valeurs par territoire : Map(code → { 'clé:année': valeur }) pour les communes (et arrondissements), départements
 * et la France entière (code F). Géographie du dossier complet (1er janvier 2026).
 */
export async function loadRecensement(src) {
  const extrait = path.join(CACHE, 'insee', `recensement-${TABLEAUX.join('-')}.csv`);
  if (!fs.existsSync(extrait)) {
    const zip = await download(src.url, 'insee/dossier_complet_csv.zip');
    log('Recensement : extraction des tableaux utiles du dossier complet…');
    const motif = `;(${TABLEAUX.join('|')});`;
    await new Promise((res, rej) => {
      const out = fs.createWriteStream(extrait + '.part');
      const p = spawn('sh', ['-c', `unzip -p "${zip}" dossier_complet.csv | LC_ALL=C grep -E '${motif}' | LC_ALL=C grep -E '^[0-9]+;(COM|ARM|DEP|FRANCE);'`]);
      p.stdout.pipe(out);
      p.on('error', rej);
      p.on('close', (code) => (code === 0 ? out.close(res) : rej(new Error(`extraction recensement : code ${code}`))));
    });
    fs.renameSync(extrait + '.part', extrait);
  }
  const communes = new Map(), departements = new Map();
  let france = null;
  const annees = new Set();
  for await (const line of lines(extrait)) {
    // GEO_REF;GEO_OBJECT;GEO;TIME_PERIOD;ID_TAB;DS;TAB_MEASURE;OBS_VALUE;...
    const v = line.split(';');
    if (!NIVEAUX.has(v[1])) continue;
    const k = CLE.get(`${v[4]};${v[6]}`);
    if (!k) continue;
    const val = num(v[7]);
    if (val == null) continue;
    let m;
    if (v[1] === 'COM' || v[1] === 'ARM') m = communes;
    else if (v[1] === 'DEP') m = departements;
    else if (v[2] === 'F') { france ??= {}; france[`${k}:${v[3]}`] = val; continue; }
    else continue;
    if (!m.has(v[2])) m.set(v[2], {});
    m.get(v[2])[`${k}:${v[3]}`] = val;
    if (k === 'log') annees.add(Number(v[3]));
  }
  const annee = Math.max(...annees);
  log(`Recensement ${annee} : ${communes.size} communes, ${departements.size} départements`);
  return { communes, departements, france, annee, precedent: [...annees].filter((a) => a < annee).sort().pop() ?? null };
}

const pct = (a, b) => (a != null && b ? Math.round((1000 * a) / b) / 10 : null);

/** Indicateurs dérivés d'un territoire (parts en %, évolutions). */
export function indicateursRecensement(o, annee, precedent) {
  if (!o) return null;
  const g = (k, a = annee) => o[`${k}:${a}`] ?? null;
  const ecart = precedent ? annee - precedent : null;
  const evolAn = (k) => {
    const a = g(k), b = g(k, precedent);
    return a != null && b ? Math.round((((a / b) ** (1 / ecart) - 1) * 100) * 100) / 100 : null;
  };
  const evol = (k) => { const a = g(k), b = g(k, precedent); return a != null && b ? Math.round((a / b - 1) * 1000) / 10 : null; };
  const transports = ['t1', 't2', 't3', 't4', 't5', 't6'].map((k) => g(k));
  const totalTr = transports.every((x) => x != null) ? transports.reduce((s, x) => s + x, 0) : null;
  return {
    // Logement
    log: g('log'), rp: g('rp'),
    part_rs: pct(g('rs'), g('log')), part_vac: pct(g('vac'), g('log')),
    part_prop: pct(g('prop'), g('rp')), part_loc: pct(g('loc'), g('rp')), part_hlm: pct(g('hlm'), g('rp')), part_grat: pct(g('grat'), g('rp')),
    // Emploi
    chomage: pct(g('cho'), g('act')),
    emplois: g('emp'), actifs_occupes: g('occ'),
    concentration: g('emp') != null && g('occ') ? Math.round((1000 * g('emp')) / g('occ')) / 10 : null,
    evol_emplois: evol('emp'),
    secteurs: ['s_az', 's_be', 's_fz', 's_gu', 's_oq'].map((k) => {
      const tot = ['s_az', 's_be', 's_fz', 's_gu', 's_oq'].reduce((s, x) => s + (g(x) ?? 0), 0);
      return tot ? pct(g(k), tot) : null;
    }),
    // Population
    pop: g('pop'), evol_pop_an: evolAn('pop'),
    // Domicile-travail (pour P2-C) : parts des modes 1 à 6 et part travaillant dans la commune
    transports: totalTr ? transports.map((x) => pct(x, totalTr)) : null,
    part_travail_ici: pct(g('ici'), g('occ')),
  };
}
