// Utilitaires partagés du pipeline de données.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import zlib from 'node:zlib';

export const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', '..');
export const CACHE = path.join(ROOT, '.cache');
export const OUT = path.join(ROOT, 'public', 'data');

export const log = (...a) => console.log('·', ...a);
export const warn = (...a) => console.warn('⚠', ...a);

/** fetch avec reprises (le proxy coupe parfois les connexions). */
export async function fetchRetry(url, opts = {}, tries = 6) {
  let last;
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { redirect: 'follow', ...opts });
      if (r.status >= 500 || r.status === 429) throw new Error(`HTTP ${r.status}`);
      return r;
    } catch (e) {
      last = e;
      await new Promise((res) => setTimeout(res, Math.min(2000 * (i + 1), 10000)));
    }
  }
  throw new Error(`Échec du téléchargement ${url} : ${last?.message}`);
}

export async function getJSON(url) {
  const r = await fetchRetry(url);
  if (!r.ok) throw new Error(`HTTP ${r.status} pour ${url}`);
  return r.json();
}

/** Télécharge une URL dans .cache (réutilise le fichier s'il existe). */
export async function download(url, name, { force = false } = {}) {
  const dest = path.join(CACHE, name);
  await fsp.mkdir(path.dirname(dest), { recursive: true });
  if (!force && fs.existsSync(dest) && fs.statSync(dest).size > 0) return dest;
  log(`téléchargement ${url}`);
  const tmp = dest + '.part';
  // Un transfert coupé en route (gros fichiers Insee, DVF) est repris depuis le début, jusqu'à 4 fois.
  for (let essai = 1; ; essai++) {
    try {
      const r = await fetchRetry(url);
      if (!r.ok) throw new Error(`HTTP ${r.status} pour ${url}`);
      await pipeline(Readable.fromWeb(r.body), fs.createWriteStream(tmp));
      break;
    } catch (e) {
      if (essai >= 4 || /^HTTP 4/.test(e.message)) throw e;
      warn(`téléchargement interrompu (${e.message}), nouvel essai ${essai + 1}/4 : ${url}`);
      await new Promise((res) => setTimeout(res, 10_000 * essai));
    }
  }
  await fsp.rename(tmp, dest);
  return dest;
}

export function gunzipStream(file) {
  return fs.createReadStream(file).pipe(zlib.createGunzip());
}

export function median(arr) {
  if (!arr.length) return null;
  const s = Float64Array.from(arr).sort();
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** "12,5" → 12.5 ; "" / "NA" / "s" → null */
export function num(v) {
  if (v === undefined || v === null) return null;
  const s = String(v).trim().replace(/\s/g, '').replace(',', '.');
  if (s === '' || /^(na|nan|null|s|nd|n\.d\.|-)$/i.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export const round = (v, d = 2) => (v == null ? null : Math.round(v * 10 ** d) / 10 ** d);

export async function writeJSON(rel, data) {
  const dest = path.join(OUT, rel);
  await fsp.mkdir(path.dirname(dest), { recursive: true });
  await fsp.writeFile(dest, JSON.stringify(data));
  return dest;
}

export function humanSize(bytes) {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} Ko`;
  return `${(bytes / 1024 ** 2).toFixed(2)} Mo`;
}

/** Département d'un code commune Insee (gère 2A/2B et DOM). */
export function depOf(code) {
  return code.startsWith('97') ? code.slice(0, 3) : code.slice(0, 2);
}

import unzipper from 'unzipper';
import readline from 'node:readline';

/** Extrait un fichier d'une archive zip (premier fichier dont le nom correspond au motif). */
export async function unzipEntry(zipFile, pattern, outName) {
  const dest = path.join(CACHE, outName);
  if (fs.existsSync(dest) && fs.statSync(dest).size > 0) return dest;
  await fsp.mkdir(path.dirname(dest), { recursive: true });
  const dir = await unzipper.Open.file(zipFile);
  const entry = dir.files.find((f) => pattern.test(f.path));
  if (!entry) throw new Error(`Aucun fichier ${pattern} dans ${zipFile} (contenu : ${dir.files.map((f) => f.path).join(', ')})`);
  await pipeline(entry.stream(), fs.createWriteStream(dest + '.part'));
  await fsp.rename(dest + '.part', dest);
  return dest;
}

/** Lit un fichier texte ligne par ligne (encodage latin1 ou utf8, gzip optionnel). */
export async function* lines(file, { encoding = 'utf8', gzip = false } = {}) {
  let stream = fs.createReadStream(file);
  if (gzip) stream = stream.pipe(zlib.createGunzip());
  stream.setEncoding(encoding === 'latin1' ? 'latin1' : 'utf8');
  const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });
  for await (const line of rl) yield line;
}

/** Découpe une ligne CSV simple (gère les guillemets doubles). */
export function splitCsv(line, sep = ',') {
  if (!line.includes('"')) return line.split(sep);
  const out = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) {
      if (ch === '"') {
        if (line[i + 1] === '"') { cur += '"'; i++; } else q = false;
      } else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === sep) { out.push(cur); cur = ''; }
    else cur += ch;
  }
  out.push(cur);
  return out;
}

/** Résout l'URL d'une ressource d'un jeu data.gouv.fr par motif sur le nom de fichier ou le titre. */
export async function resolveDataGouv(datasetId, pattern) {
  // Métadonnées mises en cache : si l'API est injoignable, on réutilise la dernière réponse (signalé dans le journal).
  const cache = path.join(CACHE, 'datagouv', `${datasetId}.json`);
  let ds;
  try {
    ds = await getJSON(`https://www.data.gouv.fr/api/1/datasets/${datasetId}/`);
    await fsp.mkdir(path.dirname(cache), { recursive: true });
    await fsp.writeFile(cache, JSON.stringify(ds));
  } catch (e) {
    if (!fs.existsSync(cache)) throw e;
    warn(`API data.gouv.fr injoignable pour ${datasetId}, métadonnées du ${fs.statSync(cache).mtime.toISOString().slice(0, 10)} réutilisées`);
    ds = JSON.parse(await fsp.readFile(cache, 'utf8'));
  }
  const res = ds.resources.filter((r) => pattern.test(r.url) || pattern.test(r.title));
  if (!res.length) throw new Error(`Ressource ${pattern} introuvable dans le jeu ${datasetId}`);
  res.sort((a, b) => String(b.last_modified).localeCompare(String(a.last_modified)));
  return { url: res[0].url, title: res[0].title, last_modified: res[0].last_modified, dataset: ds.title };
}
