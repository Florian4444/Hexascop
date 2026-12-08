// Paquets de temps de trajet : les fichiers de 32 lieux de travail voisins (ordre de communes.json) réunis en un seul,
// pour garder le site sous les limites de nombre de fichiers des hébergeurs (≈ 1 100 fichiers au lieu de 35 000).
// Format « TRP1 » : 'TRP1', nombre d'entrées (uint16), puis pour chaque entrée le code Insee (5 octets ASCII),
// la position (uint32) et la longueur (uint32) de son fichier dans le paquet ; puis les fichiers eux-mêmes (gzip),
// au format décrit dans src/travail.ts. Paquet k : lieux d'indice 32 k à 32 k + 31, nommé p<k>.bin.
import fsp from 'node:fs/promises';
import path from 'node:path';

export const TAILLE_PAQUET = 32;
export const nomPaquet = (k) => `p${k}.bin`;

/** Assemble un paquet à partir de [code, contenu] (contenus déjà compressés). */
export function assembler(entrees) {
  const tete = 6 + entrees.length * 13;
  const total = tete + entrees.reduce((s, [, b]) => s + b.length, 0);
  const out = Buffer.alloc(total);
  out.write('TRP1', 0, 'ascii');
  out.writeUInt16LE(entrees.length, 4);
  let o = 6, pos = tete;
  for (const [code, b] of entrees) {
    out.write(code.padEnd(5).slice(0, 5), o, 'ascii');
    out.writeUInt32LE(pos, o + 5);
    out.writeUInt32LE(b.length, o + 9);
    b.copy(out, pos);
    o += 13; pos += b.length;
  }
  return out;
}

/** Lit un paquet : Map code → contenu (gzip). */
export function lirePaquet(buf) {
  if (buf.toString('ascii', 0, 4) !== 'TRP1') throw new Error('paquet de trajets : format inconnu');
  const n = buf.readUInt16LE(4);
  const m = new Map();
  for (let k = 0, o = 6; k < n; k++, o += 13) {
    const pos = buf.readUInt32LE(o + 5), lg = buf.readUInt32LE(o + 9);
    m.set(buf.toString('ascii', o, o + 5).trim(), buf.subarray(pos, pos + lg));
  }
  return m;
}

/**
 * Écrit les paquets dans `dossier` à partir de [indice dans communes.json, code, contenu].
 * Renvoie le nombre de paquets et d'octets écrits.
 */
export async function ecrirePaquets(dossier, entrees, taille = TAILLE_PAQUET) {
  const groupes = new Map();
  for (const [i, code, b] of entrees) {
    const k = Math.floor(i / taille);
    if (!groupes.has(k)) groupes.set(k, []);
    groupes.get(k).push([code, b]);
  }
  let octets = 0;
  for (const [k, l] of groupes) {
    const buf = assembler(l);
    await fsp.writeFile(path.join(dossier, nomPaquet(k)), buf);
    octets += buf.length;
  }
  return { paquets: groupes.size, octets };
}
