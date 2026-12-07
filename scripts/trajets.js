// Temps de trajet en voiture entre communes, calculés avec OSRM (Open Source Routing Machine) sur le réseau routier
// OpenStreetMap, sans embouteillages. Lancé par le workflow « Trajets » (.github/workflows/trajets.yml), qui prépare
// le graphe routier et démarre osrm-routed ; ce script interroge son service « table » par paquets de communes.
//
// Entrées : public/data/communes.json (codes et points des communes, release « donnees »), OSRM_URL.
// Variables : LIMITE_MIN (durée maximale retenue, minutes), DEPS (départements d'origine, vide = tous),
//             RAYON_KM (rayon à vol d'oiseau des destinations candidates), SORTIE (dossier de sortie).
// Sortie : trajets-brut.bin (voir ecrireBrut) et trajets-stats.json (volumes, durées, tailles des formats essayés).
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { ROOT, OUT, log, warn, getJSON } from './lib/util.js';

const OSRM = process.env.OSRM_URL ?? 'http://127.0.0.1:5000';
const LIMITE_MIN = Number(process.env.LIMITE_MIN ?? 60);
const RAYON_KM = Number(process.env.RAYON_KM ?? Math.round(LIMITE_MIN * 2.1));
const DEPS = (process.env.DEPS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
const SORTIE = path.resolve(process.env.SORTIE ?? path.join(ROOT, 'trajets'));
const PARALLELE = Number(process.env.PARALLELE ?? 4);
/** Écart maximal (m) entre le point d'une commune et la route la plus proche : au-delà, le trajet est inconnu. */
const ACCROCHE_MAX = 3000;

// --- Communes : codes et points (mairie si l'API la donne, sinon point intérieur du contour) ---------------
function decoder(b) {
  const n = b.cs.length, code = new Array(n);
  let prev = '', suf = 0;
  for (let i = 0; i < n; i++) {
    const d = b.dep[i];
    suf = d === prev ? suf + b.cs[i] : b.cs[i];
    prev = d;
    code[i] = d + String(suf).padStart(5 - d.length, '0');
  }
  const cumul = (a) => { let acc = 0; return a.map((v) => (v == null ? null : ((acc += v), acc / 1000))); };
  return { code, dep: b.dep, nom: b.nom, pop: b.pop, x: cumul(b.x), y: cumul(b.y) };
}

const km = (x1, y1, x2, y2) => {
  const r = Math.PI / 180;
  const a = Math.sin(((y2 - y1) * r) / 2) ** 2 + Math.cos(y1 * r) * Math.cos(y2 * r) * Math.sin(((x2 - x1) * r) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(a)));
};

async function points(c) {
  const n = c.code.length;
  const px = c.x.slice(), py = c.y.slice();
  let mairies = 0;
  try {
    const l = await getJSON('https://geo.api.gouv.fr/communes?fields=code,mairie&format=json');
    const m = new Map(l.filter((o) => o.mairie?.coordinates).map((o) => [o.code, o.mairie.coordinates]));
    for (let i = 0; i < n; i++) {
      const p = m.get(c.code[i]);
      // Une mairie à plus de 20 km du point intérieur serait une erreur de saisie : on garde le point intérieur.
      if (p && (px[i] == null || km(p[0], p[1], px[i], py[i]) < 20)) { px[i] = p[0]; py[i] = p[1]; mairies++; }
    }
  } catch (e) {
    warn(`points des mairies indisponibles (${e.message}) : points intérieurs des contours`);
  }
  log(`points : ${mairies} mairies, ${n - mairies} points intérieurs`);
  return { px, py, mairies };
}

// --- Requêtes OSRM ---------------------------------------------------------------------------------------
async function table(coords, nSources) {
  const pts = coords.map(([x, y]) => `${x.toFixed(5)},${y.toFixed(5)}`).join(';');
  const src = Array.from({ length: nSources }, (_, k) => k).join(';');
  const url = `${OSRM}/table/v1/driving/${pts}?sources=${src}&annotations=duration,distance`;
  for (let essai = 1; ; essai++) {
    try {
      const r = await fetch(url);
      const j = await r.json();
      if (j.code !== 'Ok') throw new Error(`${j.code} ${j.message ?? ''}`);
      return j;
    } catch (e) {
      if (essai >= 3) throw e;
      await new Promise((res) => setTimeout(res, 2000 * essai));
    }
  }
}

async function main() {
  const c = decoder(JSON.parse(fs.readFileSync(path.join(OUT, 'communes.json'), 'utf8')));
  const n = c.code.length;
  const { px, py, mairies } = await points(c);
  const ok = (i) => px[i] != null && py[i] != null;
  const origines = [...Array(n).keys()].filter((i) => ok(i) && (!DEPS.length || DEPS.includes(c.dep[i])));
  log(`${origines.length} communes d'origine, limite ${LIMITE_MIN} min, rayon ${RAYON_KM} km`);

  // Paquets : origines regroupées par carreau de 0,2° (~ 15 à 22 km), 50 au plus ; destinations candidates :
  // communes à moins de RAYON_KM du carreau.
  const PAS = 0.2;
  const carreaux = new Map();
  for (const i of origines) {
    const k = `${Math.floor(px[i] / PAS)}:${Math.floor(py[i] / PAS)}`;
    if (!carreaux.has(k)) carreaux.set(k, []);
    carreaux.get(k).push(i);
  }
  const tous = [...Array(n).keys()].filter(ok);
  const paquets = [];
  for (const membres of carreaux.values()) {
    for (let a = 0; a < membres.length; a += 50) paquets.push(membres.slice(a, a + 50));
  }
  log(`${paquets.length} paquets`);

  const res = new Map(); // origine -> [[j, secondes, mètres]]
  let horsRoute = 0, requetes = 0, cellules = 0;
  const t0 = Date.now();
  const traiter = async (src) => {
    const cx = src.reduce((s, i) => s + px[i], 0) / src.length, cy = src.reduce((s, i) => s + py[i], 0) / src.length;
    const rayonPaquet = Math.max(...src.map((i) => km(cx, cy, px[i], py[i])));
    const dst = tous.filter((j) => Math.abs(py[j] - cy) < (RAYON_KM + rayonPaquet) / 111 + 0.05 && km(cx, cy, px[j], py[j]) <= RAYON_KM + rayonPaquet);
    const sansSrc = dst.filter((j) => !src.includes(j));
    const ordre = [...src, ...sansSrc];
    const j = await table(ordre.map((i) => [px[i], py[i]]), src.length);
    requetes++; cellules += src.length * ordre.length;
    const loin = new Set(j.destinations.map((d, k) => (d.distance > ACCROCHE_MAX ? k : -1)).filter((k) => k >= 0));
    src.forEach((i, s) => {
      if (j.sources[s].distance > ACCROCHE_MAX) { horsRoute++; res.set(i, null); return; }
      const l = [];
      const du = j.durations[s], di = j.distances[s];
      for (let k = 0; k < ordre.length; k++) {
        if (k === s || loin.has(k) || du[k] == null || du[k] > LIMITE_MIN * 60) continue;
        l.push([ordre[k], Math.round(du[k]), Math.round(di[k])]);
      }
      res.set(i, l);
    });
  };
  let suivant = 0;
  await Promise.all(Array.from({ length: PARALLELE }, async () => {
    while (suivant < paquets.length) {
      const p = paquets[suivant++];
      await traiter(p);
      if (requetes % 100 === 0) log(`${requetes} / ${paquets.length} paquets, ${Math.round((Date.now() - t0) / 1000)} s`);
    }
  }));
  const duree = (Date.now() - t0) / 1000;
  log(`requêtes : ${requetes} en ${Math.round(duree)} s, ${cellules} cellules, ${horsRoute} communes hors du réseau`);

  fs.mkdirSync(SORTIE, { recursive: true });
  ecrireBrut(path.join(SORTIE, 'trajets-brut.bin.gz'), res, c.code);
  const stats = statistiques(res, c, px, py);
  Object.assign(stats, { limite_min: LIMITE_MIN, rayon_km: RAYON_KM, origines: origines.length, mairies, hors_route: horsRoute, requetes, cellules, duree_requetes_s: Math.round(duree) });
  fs.writeFileSync(path.join(SORTIE, 'trajets-stats.json'), JSON.stringify(stats, null, 1));
  fs.writeFileSync(path.join(SORTIE, 'trajets-info.json'), JSON.stringify({
    calcule_le: new Date().toISOString().slice(0, 10), osm_date: process.env.OSM_DATE || null, zones: process.env.ZONES || null,
    limite_min: LIMITE_MIN, origines: origines.length, hors_route: horsRoute, points_mairie: mairies,
  }, null, 1));
  console.log(JSON.stringify(stats, null, 1));
}

/** Format brut (toutes les paires retenues), indépendant de l'ordre des communes : en-tête « TRJ2 », n (uint32),
 * durée maximale (uint16, minutes), les n codes Insee (5 octets ASCII chacun), puis pour chaque commune dans l'ordre
 * des codes : nombre de destinations (uint16, 0xFFFF = hors du réseau routier), puis par destination : rang de son
 * code (uint32), durée en secondes (uint16), distance en hectomètres (uint16). Compressé en gzip. */
function ecrireBrut(fichier, res, codes) {
  const n = codes.length;
  let taille = 10 + 5 * n;
  for (let i = 0; i < n; i++) taille += 2 + (res.get(i)?.length ?? 0) * 8;
  const b = Buffer.alloc(taille);
  b.write('TRJ2', 0); b.writeUInt32LE(n, 4); b.writeUInt16LE(LIMITE_MIN, 8);
  let o = 10;
  for (const c of codes) { b.write(c.padEnd(5), o, 'ascii'); o += 5; }
  for (let i = 0; i < n; i++) {
    const l = res.get(i);
    if (l === undefined) { b.writeUInt16LE(0, o); o += 2; continue; }
    if (l === null) { b.writeUInt16LE(0xffff, o); o += 2; continue; }
    b.writeUInt16LE(l.length, o); o += 2;
    for (const [j, s, m] of l) { b.writeUInt32LE(j, o); b.writeUInt16LE(Math.min(65535, s), o + 4); b.writeUInt16LE(Math.min(65535, Math.round(m / 100)), o + 6); o += 8; }
  }
  const gz = zlib.gzipSync(b, { level: 6 });
  fs.writeFileSync(fichier, gz);
  log(`${path.basename(fichier)} : ${(taille / 1e6).toFixed(1)} Mo, ${(gz.length / 1e6).toFixed(1)} Mo compressé`);
}

/** Volumes par seuil, asymétrie aller / retour, et taille des formats compacts envisagés pour le site. */
function statistiques(res, c, px, py) {
  const seuils = [15, 30, 45, 60].filter((s) => s <= LIMITE_MIN);
  const parSeuil = Object.fromEntries(seuils.map((s) => [s, []]));
  const vitesse = [];
  for (const [i, l] of res) {
    if (!l) continue;
    for (const s of seuils) parSeuil[s].push(l.filter(([, d]) => d <= s * 60).length);
    for (const [j, d] of l) if (d > 600) vitesse.push(km(px[i], py[i], px[j], py[j]) / (d / 3600));
  }
  const q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(p * (s.length - 1))] : null; };
  const volumes = Object.fromEntries(seuils.map((s) => [s, { moyenne: Math.round(parSeuil[s].reduce((a, b) => a + b, 0) / (parSeuil[s].length || 1)), mediane: q(parSeuil[s], 0.5), p95: q(parSeuil[s], 0.95), max: q(parSeuil[s], 1) }]));
  // Asymétrie : écart entre t(i→j) et t(j→i) quand les deux sont connus.
  const ecarts = [];
  for (const [i, l] of res) {
    if (!l || ecarts.length > 200000) continue;
    for (const [j, d] of l) { if (j < i) continue; const r = res.get(j)?.find((e) => e[0] === i); if (r) ecarts.push(Math.abs(r[1] - d) / 60); }
  }
  // Formats : un fichier par commune de travail, limité à 45 min (zones de la carte), en binaire :
  // indice en écart au précédent (varint), minutes (1 octet), km (1 octet) ; et regroupé par département.
  const formats = {};
  for (const lim of [45, 60].filter((s) => s <= LIMITE_MIN)) {
    let brut = 0, gz = 0, fichiers = 0;
    const parDep = new Map();
    for (const [i, l] of res) {
      if (!l) continue;
      const sel = l.filter(([, d]) => d <= lim * 60).sort((a, b) => a[0] - b[0]);
      const octets = [];
      let p = -1;
      for (const [j, d, m] of sel) {
        let delta = j - p - 1; p = j;
        while (delta >= 0x80) { octets.push((delta & 0x7f) | 0x80); delta >>>= 7; }
        octets.push(delta, Math.min(255, Math.round(d / 60)), Math.min(255, Math.round(m / 1000)));
      }
      const b = Buffer.from(octets);
      brut += b.length; fichiers++;
      gz += zlib.gzipSync(b, { level: 9 }).length;
      const d = c.dep[i];
      if (!parDep.has(d)) parDep.set(d, []);
      parDep.get(d).push(b);
    }
    let gzDep = 0;
    for (const l of parDep.values()) gzDep += zlib.gzipSync(Buffer.concat(l), { level: 9 }).length;
    formats[`${lim}min`] = { fichiers, brut_mo: +(brut / 1e6).toFixed(2), par_fichier_ko: +(brut / fichiers / 1e3).toFixed(2), gzip_par_commune_mo: +(gz / 1e6).toFixed(2), gzip_par_departement_mo: +(gzDep / 1e6).toFixed(2) };
  }
  return {
    volumes,
    vitesse_vol_oiseau_kmh: { p05: q(vitesse, 0.05), mediane: q(vitesse, 0.5), p95: q(vitesse, 0.95) },
    asymetrie_min: { mediane: q(ecarts, 0.5), p90: q(ecarts, 0.9), p99: q(ecarts, 0.99), paires: ecarts.length },
    formats,
  };
}

main().catch((e) => { console.error(e); process.exit(1); });
