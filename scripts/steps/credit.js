// Taux moyen des crédits nouveaux à l'habitat (Banque de France, série MIR diffusée par la BCE).
import fs from 'node:fs';
import { download, lines, splitCsv, log } from '../lib/util.js';

/** Série mensuelle des 36 derniers mois : [{ mois: 'AAAA-MM', taux: % }], la plus récente en dernier. */
export async function loadCredit(src) {
  // Téléchargée à chaque génération : la série s'enrichit d'un mois chaque mois.
  const file = await download(src.url, 'credit/mir-habitat.csv', { force: true });
  let idx = null;
  const serie = [];
  for await (const line of lines(file)) {
    const v = splitCsv(line, ',');
    if (!idx) { idx = Object.fromEntries(v.map((h, i) => [h, i])); continue; }
    if (v[idx.KEY] !== src.serie) continue;
    const taux = Number(v[idx.OBS_VALUE]);
    if (/^\d{4}-\d{2}$/.test(v[idx.TIME_PERIOD]) && Number.isFinite(taux) && taux > 0 && taux < 20) serie.push({ mois: v[idx.TIME_PERIOD], taux });
  }
  serie.sort((a, b) => a.mois.localeCompare(b.mois));
  if (!serie.length) throw new Error(`taux des crédits à l'habitat : aucune observation lue (${fs.statSync(file).size} octets)`);
  const dernier = serie[serie.length - 1];
  log(`Crédit habitat : ${dernier.taux} % en ${dernier.mois} (${serie.length} mois)`);
  return { serie, dernier };
}
