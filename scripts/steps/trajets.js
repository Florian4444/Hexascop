// Temps de trajet en voiture vers chaque lieu de travail possible, pour le site : un petit fichier binaire par
// commune de travail, réunis par paquets de 32 (data/trajets/p<k>.bin, voir scripts/lib/paquets-trajets.js), lus par src/travail.ts. Source : la matrice brute calculée par le
// workflow « Trajets » (OSRM sur OpenStreetMap, scripts/trajets.js), publiée dans la release « trajets ».
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { OUT, download, log, warn } from '../lib/util.js';
import { ecrirePaquets, TAILLE_PAQUET } from '../lib/paquets-trajets.js';

export const URL_TRAJETS = 'https://github.com/florian4444/Hexascop/releases/download/trajets/trajets-brut.bin.gz';
export const URL_INFO = 'https://github.com/florian4444/Hexascop/releases/download/trajets/trajets-info.json';

/** Lit la matrice brute (format TRJ2, voir scripts/trajets.js). */
export function lireBrut(buf) {
  const b = buf[0] === 0x1f && buf[1] === 0x8b ? zlib.gunzipSync(buf) : buf;
  if (b.toString('ascii', 0, 4) !== 'TRJ2') throw new Error('matrice des trajets : format inconnu');
  const n = b.readUInt32LE(4), limite = b.readUInt16LE(8);
  let o = 10;
  const codes = new Array(n);
  for (let i = 0; i < n; i++) { codes[i] = b.toString('ascii', o, o + 5).trim(); o += 5; }
  return { n, limite, codes, b, debut: o };
}

/**
 * Prépare pour chaque commune de travail un fichier compressé en gzip, réunis ensuite par paquets : durée maximale (uint16), puis, pour chaque commune
 * d'origine à moins de `limite` minutes, dans l'ordre de communes.json : écart d'indice moins 1 (entier variable),
 * minutes arrondies (1 octet), km arrondis (1 octet, plafonné à 255). Le trajet compté est celui de l'origine vers le travail.
 * Renvoie un résumé pour meta.sources, ou null si la matrice est indisponible.
 */
export async function ecrireTrajets(codesSite, { limite = 60, fichier = process.env.HEXASCOP_TRAJETS } = {}) {
  let brut, info = {};
  try {
    const f = fichier ?? await download(URL_TRAJETS, 'trajets/trajets-brut.bin.gz', { force: !process.env.HEXASCOP_CACHE_TRAJETS });
    brut = lireBrut(fs.readFileSync(f));
    const fi = process.env.HEXASCOP_TRAJETS_INFO ?? (fichier ? null : await download(URL_INFO, 'trajets/trajets-info.json', { force: !process.env.HEXASCOP_CACHE_TRAJETS }));
    info = fi ? JSON.parse(fs.readFileSync(fi, 'utf8')) : {};
  } catch (e) {
    warn(`trajets indisponibles (${e.message}) : le lieu de travail ne sera pas proposé`);
    return null;
  }
  const { n, codes, b, debut } = brut;
  const lim = Math.min(limite, brut.limite);
  const idxSite = new Map(codesSite.map((c, i) => [c, i]));
  const versSite = codes.map((c) => idxSite.get(c) ?? -1);
  // Inversion origine → destination en listes par destination (indices du site), en deux passes (comptage, remplissage).
  const nb = new Uint32Array(codesSite.length);
  const parcourir = (f) => {
    let o = debut;
    for (let i = 0; i < n; i++) {
      const m = b.readUInt16LE(o); o += 2;
      if (m === 0xffff) continue;
      const iSite = versSite[i];
      for (let k = 0; k < m; k++, o += 8) {
        const j = b.readUInt32LE(o), s = b.readUInt16LE(o + 4), hm = b.readUInt16LE(o + 6);
        if (iSite < 0 || versSite[j] < 0 || s > lim * 60) continue;
        f(iSite, versSite[j], s, hm);
      }
    }
  };
  parcourir((_i, j) => { nb[j]++; });
  const deb = new Uint32Array(codesSite.length + 1);
  for (let j = 0; j < codesSite.length; j++) deb[j + 1] = deb[j] + nb[j];
  const orig = new Uint32Array(deb[codesSite.length]), mins = new Uint8Array(orig.length), kms = new Uint8Array(orig.length);
  const pos = deb.slice(0, codesSite.length);
  parcourir((i, j, s, hm) => { const p = pos[j]++; orig[p] = i; mins[p] = Math.round(s / 60); kms[p] = Math.min(255, Math.round(hm / 10)); });

  const dossier = path.join(OUT, 'trajets');
  await fsp.rm(dossier, { recursive: true, force: true });
  await fsp.mkdir(dossier, { recursive: true });
  let fichiers = 0, paires = 0;
  const entrees = [];
  for (let j = 0; j < codesSite.length; j++) {
    const a = deb[j], z = deb[j + 1];
    if (a === z) continue;
    // La commune de travail elle-même (absente de la matrice) : 0 minute, 0 km.
    const l = [[j, 0, 0]];
    for (let k = a; k < z; k++) if (orig[k] !== j) l.push([orig[k], mins[k], kms[k]]);
    l.sort((x, y) => x[0] - y[0]);
    const out = [lim & 0xff, lim >> 8];
    let p = -1;
    for (const [i, mi, km] of l) {
      if (i === p) continue;
      let d = i - p - 1; p = i;
      while (d >= 0x80) { out.push((d & 0x7f) | 0x80); d >>>= 7; }
      out.push(d, mi, km);
      paires++;
    }
    // Compressé (gzip) : décompressé par le navigateur (DecompressionStream) ; ~ 20 % de moins sur 35 000 fichiers.
    const buf = zlib.gzipSync(Buffer.from(out), { level: 9 });
    entrees.push([j, codesSite[j], buf]);
    fichiers++;
  }
  const { paquets, octets } = await ecrirePaquets(dossier, entrees);
  log(`trajets : ${fichiers} lieux de travail en ${paquets} paquets, ${paires} trajets de moins de ${lim} min, ${(octets / 1e6).toFixed(1)} Mo`);
  return { limite: lim, lieux: fichiers, paquet: TAILLE_PAQUET, paquets, paires, octets, calcule_le: info.calcule_le ?? null, osm_date: info.osm_date ?? null, points_mairie: info.points_mairie ?? null };
}
