// Lieu de travail : choix de la commune, chargement des temps de trajet en voiture vers elle, carte et budget mis à jour.
import { etat, AU_DELA } from './etat';
import { racine } from './commun';
import { majValeurs } from './maj';
import { synchroniserUrl } from './adresse';
import { majChampTravail } from './reglages';
import { carte } from './vue-carte';

/**
 * Fichier d'un lieu de travail (compressé en gzip, dans un paquet data/trajets/p<k>.bin, produit par scripts/build-data.js) : 2 octets de durée
 * maximale (minutes, uint16), puis pour chaque commune à moins de cette durée, dans l'ordre de communes.json :
 * écart d'indice avec la précédente moins 1 (entier variable, 7 bits par octet), minutes (1 octet), km (1 octet, 255 au plus).
 */
export function decoderTrajets(buf: ArrayBuffer, n: number): { min: Uint8Array; km: Uint8Array; limite: number } {
  const b = new Uint8Array(buf);
  const min = new Uint8Array(n).fill(AU_DELA);
  const km = new Uint8Array(n);
  const limite = b[0] | (b[1] << 8);
  let o = 2, i = -1;
  while (o < b.length) {
    let d = 0, s = 0, x;
    do { x = b[o++]; d |= (x & 0x7f) << s; s += 7; } while (x & 0x80);
    i += d + 1;
    if (i >= n) break;
    min[i] = Math.min(b[o++], AU_DELA - 1);
    km[i] = b[o++];
  }
  return { min, km, limite };
}

/**
 * Paquet de fichiers de trajets (« TRP1 », scripts/lib/paquets-trajets.js) : renvoie le fichier du lieu `code`, ou null
 * s'il n'y figure pas. Les codes sont écrits dans le paquet : un paquet d'une autre génération ne donne pas un faux trajet.
 */
export function extrairePaquet(buf: ArrayBuffer, code: string): ArrayBuffer | null {
  const b = new Uint8Array(buf);
  const v = new DataView(buf);
  if (String.fromCharCode(b[0], b[1], b[2], b[3]) !== 'TRP1') throw new Error('paquet de trajets : format inconnu');
  const n = v.getUint16(4, true);
  for (let k = 0, o = 6; k < n; k++, o += 13) {
    if (String.fromCharCode(...b.subarray(o, o + 5)).trim() !== code) continue;
    const pos = v.getUint32(o + 5, true), lg = v.getUint32(o + 9, true);
    return buf.slice(pos, pos + lg);
  }
  return null;
}

/** Adresse du fichier qui contient les trajets vers `code` : son paquet, ou son propre fichier (données d'avant les paquets). */
function adresseTrajets(code: string): { url: string; paquet: boolean } {
  const taille = etat.meta?.sources.trajets?.paquet as number | undefined;
  const i = etat.idx.get(code);
  if (taille && i != null) return { url: `${racine()}data/trajets/p${Math.floor(i / taille)}.bin`, paquet: true };
  return { url: `${racine()}data/trajets/${code}.bin`, paquet: false };
}

/** Fichier compressé en gzip (en-tête 1f 8b) : décompressé ; sinon (serveur qui l'aurait déjà décompressé) tel quel. */
async function decompresser(buf: ArrayBuffer): Promise<ArrayBuffer> {
  const b = new Uint8Array(buf);
  if (b[0] !== 0x1f || b[1] !== 0x8b) return buf;
  return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

let enCours: { code: string; p: Promise<void> } | null = null;
/** Charge les trajets vers le lieu de travail choisi (une fois par lieu). */
export function chargerTrajets(code: string): Promise<void> {
  if (etat.trajets?.code === code) return Promise.resolve();
  if (enCours?.code === code) return enCours.p;
  const { url, paquet } = adresseTrajets(code);
  const p = fetch(url).then(async (r) => {
    if (!r.ok) throw new Error(`trajets ${code} : ${r.status}`);
    const brut = paquet ? extrairePaquet(await r.arrayBuffer(), code) : await r.arrayBuffer();
    if (!brut) throw new Error(`trajets ${code} : absent de son paquet`);
    const t = decoderTrajets(await decompresser(brut), etat.communes!.code.length);
    if (etat.travail?.code === code) etat.trajets = { code, ...t };
  }).catch((e) => {
    // Fichier absent (commune hors du réseau routier calculé) ou réseau coupé : le budget est calculé sans trajets, et l'aide le dit.
    console.warn(e);
    if (etat.travail?.code === code) etat.trajets = { code, min: new Uint8Array(0), km: new Uint8Array(0), limite: 0, erreur: true };
  }).finally(() => { if (enCours?.code === code) enCours = null; });
  enCours = { code, p };
  return p;
}

/** Choisit (ou retire, avec null) le lieu de travail. */
export function choisirTravail(i: number | null, ecrire = true) {
  const c = etat.communes;
  etat.travail = i == null || !c ? null : { code: c.code[i], nom: c.nom[i] };
  if (etat.travail) localStorage.setItem('ccvi-travail', JSON.stringify(etat.travail));
  else localStorage.removeItem('ccvi-travail');
  majChampTravail();
  majValeurs();
  // Choix fait par l'utilisateur : la carte se resserre autour du lieu de travail (zone d'une heure de trajet environ).
  if (ecrire && i != null && c?.x[i] != null && c.y[i] != null) carte.flyTo([c.x[i]!, c.y[i]!], 8.4);
  if (ecrire) synchroniserUrl();
}
