// Loyers d'annonce ANIL 2025 (€/m² charges comprises) et indicateurs de fiabilité.
import { download, resolveDataGouv, lines, splitCsv, num, round, log } from '../lib/util.js';

// Règles de prudence publiées par l'ANIL (guide d'utilisation 2025) :
// R² ajusté < 0,5, moins de 30 observations dans la commune, ou intervalle de prédiction très large.
// « Très large » n'étant pas chiffré par l'ANIL, on retient : borne haute ≥ 2 × borne basse.
export const FRAGILITE = { r2_min: 0.5, nbobs_min: 30, ratio_ip_max: 2 };

const TYPPRED = { commune: 'c', epci: 'e', maille: 'm' };

export async function loadLoyers(src) {
  const out = {};
  const meta = {};
  for (const [key, fname] of Object.entries(src.fichiers)) {
    let url, info;
    try {
      info = await resolveDataGouv(src.dataset_id, new RegExp(fname.replace('.', '\\.')));
      url = info.url;
    } catch (e) {
      throw new Error(`ANIL ${key} : ${e.message}`);
    }
    const file = await download(url, `anil/${fname}`);
    meta[key] = { url, last_modified: info.last_modified };
    const m = new Map();
    let header;
    for await (const line of lines(file, { encoding: 'latin1' })) {
      const v = splitCsv(line, ';');
      if (!header) { header = v; continue; }
      const r = Object.fromEntries(header.map((h, i) => [h, v[i]]));
      const pred = num(r.loypredm2);
      if (pred == null) continue;
      const lwr = num(r['lwr.IPm2']);
      const upr = num(r['upr.IPm2']);
      const r2 = num(r.R2_adj);
      const nbobs = num(r.nbobs_com) ?? 0;
      const raisons = [];
      if (r2 != null && r2 < FRAGILITE.r2_min) raisons.push('r2');
      if (nbobs < FRAGILITE.nbobs_min) raisons.push('obs');
      if (lwr && upr && upr / lwr >= FRAGILITE.ratio_ip_max) raisons.push('ip');
      m.set(r.INSEE_C, {
        pred: round(pred, 2),
        lwr: round(lwr, 2),
        upr: round(upr, 2),
        r2: round(r2, 3),
        nbobs,
        nbobs_maille: num(r.nbobs_mail),
        niveau: TYPPRED[String(r.TYPPRED).toLowerCase()] ?? r.TYPPRED,
        fragile: raisons,
      });
    }
    out[key] = m;
    log(`loyers ${key} : ${m.size} communes`);
  }
  return { loyers: out, meta };
}
