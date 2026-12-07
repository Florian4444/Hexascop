// Gares desservies par les trains SNCF (TER, Intercités, TGV, tram-trains) et nombre de trains par jour,
// d'après les horaires théoriques GTFS publiés par SNCF Voyageurs.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import unzipper from 'unzipper';
import { CACHE, download, unzipEntry, lines, splitCsv, log } from '../lib/util.js';

const TYPES_TRAIN = new Set(['0', '2']); // 2 : train ; 0 : tram-train (Mulhouse, Sarreguemines, Nantes-Châteaubriant)

async function* tableau(zip, nom, dossier) {
  const f = await unzipEntry(zip, new RegExp(`(^|/)${nom}\\.txt$`), `${dossier}/${nom}.txt`);
  let idx = null;
  for await (const l of lines(f)) {
    const v = splitCsv(l.replace(/^﻿/, ''), ',');
    if (!idx) { idx = Object.fromEntries(v.map((h, i) => [h.trim(), i])); continue; }
    yield (k) => v[idx[k]];
  }
}

const jourIso = (d) => `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;

/**
 * Renvoie { gares: [{ nom, lon, lat, trains }], jour: 'AAAA-MM-JJ', debut, fin }.
 * Jour de référence : parmi les mardis des dix premières semaines couvertes, celui au nombre de circulations médian.
 */
export async function loadGares(src) {
  // L'archive change chaque semaine : téléchargée et extraite à neuf à chaque génération
  // (HEXASCOP_CACHE_GTFS=1 réutilise la dernière, pour les essais locaux).
  const garder = !!process.env.HEXASCOP_CACHE_GTFS;
  const zip = await download(src.url, 'sncf/gtfs.zip', { force: !garder });
  const tmp = 'sncf/extrait';
  if (!garder) fs.rmSync(path.join(CACHE, tmp), { recursive: true, force: true });
  let debut = null, fin = null;
  for await (const r of tableau(zip, 'feed_info', tmp)) { debut = jourIso(r('feed_start_date')); fin = jourIso(r('feed_end_date')); }

  const typeLigne = new Map();
  for await (const r of tableau(zip, 'routes', tmp)) typeLigne.set(r('route_id'), r('route_type'));
  const serviceCourse = new Map();
  for await (const r of tableau(zip, 'trips', tmp)) {
    if (TYPES_TRAIN.has(typeLigne.get(r('route_id')))) serviceCourse.set(r('trip_id'), r('service_id'));
  }
  // Dates de circulation (le jeu SNCF n'utilise que calendar_dates, exception_type 1 = circule).
  const datesService = new Map();
  for await (const r of tableau(zip, 'calendar_dates', tmp)) {
    if (r('exception_type') !== '1') continue;
    const s = r('service_id');
    if (!datesService.has(s)) datesService.set(s, new Set());
    datesService.get(s).add(r('date'));
  }
  const parJour = new Map();
  for (const s of serviceCourse.values()) for (const d of datesService.get(s) ?? []) parJour.set(d, (parJour.get(d) ?? 0) + 1);
  const t0 = Date.parse(debut);
  const mardis = [...parJour].filter(([d]) => {
    const t = Date.parse(jourIso(d));
    return new Date(t).getUTCDay() === 2 && t - t0 < 70 * 864e5;
  }).sort((a, b) => a[1] - b[1]);
  if (!mardis.length) throw new Error('horaires SNCF : aucun mardi dans la période couverte');
  const jour = mardis[(mardis.length - 1) >> 1][0];
  const actives = new Set();
  for (const [t, s] of serviceCourse) if (datesService.get(s)?.has(jour)) actives.add(t);

  const parent = new Map(), zones = new Map();
  for await (const r of tableau(zip, 'stops', tmp)) {
    if (r('location_type') === '1') zones.set(r('stop_id'), { nom: r('stop_name'), lon: Number(r('stop_lon')), lat: Number(r('stop_lat')), trains: 0 });
    else parent.set(r('stop_id'), r('parent_station') || r('stop_id'));
  }
  // Un train compte une fois par gare où il prend ou laisse des voyageurs.
  const vus = new Set();
  for await (const r of tableau(zip, 'stop_times', tmp)) {
    const t = r('trip_id');
    if (!actives.has(t)) continue;
    if (r('pickup_type') === '1' && r('drop_off_type') === '1') continue;
    const z = parent.get(r('stop_id'));
    const k = `${t}|${z}`;
    if (!z || vus.has(k)) continue;
    vus.add(k);
    const g = zones.get(z);
    if (g) g.trains++;
  }
  // Gares françaises seulement (code UIC 87) : les gares étrangères desservies (Genève, Bâle, Barcelone…) sont écartées.
  const gares = [...zones].filter(([id, g]) => /^StopArea:OCE87/.test(id) && g.trains > 0 && Number.isFinite(g.lon) && Number.isFinite(g.lat)).map(([, g]) => g);
  log(`Horaires SNCF : ${gares.length} gares desservies le mardi ${jourIso(jour)} (${actives.size} trains ; jeu du ${debut} au ${fin})`);
  return { gares, jour: jourIso(jour), debut, fin };
}

/** Lignes d'un fichier d'une archive zip, lues sans l'extraire sur le disque (stop_times IDFM : plus de 1 Go). */
async function* lignesZip(zip, nom) {
  const dir = await unzipper.Open.file(zip);
  const entree = dir.files.find((f) => f.path === `${nom}.txt` || f.path.endsWith(`/${nom}.txt`));
  if (!entree) throw new Error(`${nom}.txt absent de ${zip}`);
  const rl = readline.createInterface({ input: entree.stream().setEncoding('utf8'), crlfDelay: Infinity });
  for await (const l of rl) yield l;
}
async function* tableauZip(zip, nom) {
  let idx = null;
  for await (const l of lignesZip(zip, nom)) {
    const v = splitCsv(l.replace(/^﻿/, ''), ',');
    if (!idx) { idx = Object.fromEntries(v.map((h, i) => [h.trim(), i])); continue; }
    yield (k) => v[idx[k]];
  }
}

/** Distance approchée en mètres entre deux points proches. */
const metres = (a, b) => {
  const k = Math.cos(((a.lat + b.lat) / 2) * (Math.PI / 180));
  return Math.hypot((a.lon - b.lon) * k, a.lat - b.lat) * 111_195;
};

/**
 * Gares du RER et du Transilien, d'après les horaires théoriques GTFS d'Île-de-France Mobilités (les TER, déjà dans
 * les horaires SNCF, et les tram-trains sont écartés). Renvoie { gares: [{ nom, lon, lat, trains, lignes }], mardis, debut, fin }.
 * Le jeu ne couvre qu'un mois environ, souvent avec des fermetures pour travaux : les trains d'une gare sont comptés pour
 * chacun des mardis couverts, et la médiane est retenue (une gare fermée un seul mardi garde sa desserte habituelle).
 */
export async function loadGaresIdf(src) {
  const garder = !!process.env.HEXASCOP_CACHE_GTFS;
  const zip = await download(src.url, 'idfm/gtfs.zip', { force: !garder });
  const lignes = new Map();
  for await (const r of tableauZip(zip, 'routes')) {
    if (r('route_type') === '2' && /^[A-EHJKLNPRUV]$/.test(r('route_short_name'))) lignes.set(r('route_id'), r('route_short_name'));
  }
  const serviceCourse = new Map(), ligneCourse = new Map();
  for await (const r of tableauZip(zip, 'trips')) {
    const l = lignes.get(r('route_id'));
    if (l) { serviceCourse.set(r('trip_id'), r('service_id')); ligneCourse.set(r('trip_id'), l); }
  }
  // Calendrier : jours de semaine sur une période (calendar), plus ajouts (1) et retraits (2) datés (calendar_dates).
  const semaine = new Map(), ajouts = new Map(), retraits = new Map();
  let debut = null, fin = null;
  for await (const r of tableauZip(zip, 'calendar')) {
    const d = r('start_date'), f = r('end_date');
    semaine.set(r('service_id'), { d, f, j: ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'].map((k) => r(k) === '1') });
    if (!debut || d < debut) debut = d;
    if (!fin || f > fin) fin = f;
  }
  for await (const r of tableauZip(zip, 'calendar_dates')) {
    const m = r('exception_type') === '1' ? ajouts : retraits;
    if (!m.has(r('service_id'))) m.set(r('service_id'), new Set());
    m.get(r('service_id')).add(r('date'));
  }
  const circule = (s, date) => {
    if (ajouts.get(s)?.has(date)) return true;
    if (retraits.get(s)?.has(date)) return false;
    const c = semaine.get(s);
    return !!c && date >= c.d && date <= c.f && c.j[new Date(jourIso(date)).getUTCDay()];
  };
  // Mardis couverts, et pour chaque course le masque des mardis où elle circule.
  const mardis = [];
  for (let t = Date.parse(jourIso(debut)); t <= Date.parse(jourIso(fin)); t += 864e5) {
    if (new Date(t).getUTCDay() === 2) mardis.push(new Date(t).toISOString().slice(0, 10).replaceAll('-', ''));
  }
  const masque = new Map();
  const parMardi = mardis.map(() => 0);
  for (const [t, s] of serviceCourse) {
    let m = 0;
    mardis.forEach((d, k) => { if (circule(s, d)) { m |= 1 << k; parMardi[k]++; } });
    if (m) masque.set(t, m);
  }
  const retenus = mardis.map((d, k) => [d, k]).filter(([, k]) => parMardi[k] > 0);
  if (!retenus.length) throw new Error('horaires IDFM : aucun mardi dans la période couverte');
  log(`Horaires IDFM, circulations par mardi : ${retenus.map(([d, k]) => `${jourIso(d)} ${parMardi[k]}`).join(', ')}`);

  const parent = new Map(), zones = new Map();
  for await (const r of tableauZip(zip, 'stops')) {
    if (r('location_type') === '1') zones.set(r('stop_id'), { nom: r('stop_name'), lon: Number(r('stop_lon')), lat: Number(r('stop_lat')), parMardi: mardis.map(() => 0), lignes: new Set() });
    else if (r('location_type') === '0' || r('location_type') === '') parent.set(r('stop_id'), r('parent_station') || r('stop_id'));
  }
  // Un train compte une fois par gare où il prend ou laisse des voyageurs.
  const vus = new Set();
  for await (const l of lignesZip(zip, 'stop_times')) {
    const t = l.slice(0, l.indexOf(','));
    const m = masque.get(t);
    if (!m) continue;
    const v = splitCsv(l, ',');
    // Colonnes du jeu IDFM : trip_id, …, stop_id (6e), …, pickup_type (8e), drop_off_type (9e).
    if (v[7] === '1' && v[8] === '1') continue;
    const z = parent.get(v[5]);
    const k = `${t}|${z}`;
    if (!z || vus.has(k)) continue;
    vus.add(k);
    const g = zones.get(z);
    if (!g) continue;
    g.lignes.add(ligneCourse.get(t));
    for (const [, n] of retenus) if (m & (1 << n)) g.parMardi[n]++;
  }
  const gares = [];
  for (const g of zones.values()) {
    const n = retenus.map(([, k]) => g.parMardi[k]).sort((a, b) => a - b);
    const med = n.length % 2 ? n[n.length >> 1] : Math.round((n[n.length / 2 - 1] + n[n.length / 2]) / 2);
    if (med > 0 && Number.isFinite(g.lon) && Number.isFinite(g.lat)) gares.push({ nom: g.nom, lon: g.lon, lat: g.lat, trains: med, lignes: [...g.lignes].sort() });
  }
  log(`Horaires IDFM : ${gares.length} gares du RER et du Transilien (médiane des trains de ${retenus.length} mardis ; jeu du ${jourIso(debut)} au ${jourIso(fin)})`);
  return { gares, mardis: retenus.map(([d]) => jourIso(d)), debut: jourIso(debut), fin: jourIso(fin) };
}

/** Mots significatifs d'un nom de gare (sans accents ni mots génériques), pour reconnaître une même gare. */
const GENERIQUES = new Set(['gare', 'paris', 'hall', 'ville', 'centre', 'sur', 'les', 'des', 'rive', 'droite', 'gauche', 'saint', 'sainte']);
const mots = (nom) => new Set(nom.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z]+/).filter((m) => m.length >= 4 && !GENERIQUES.has(m)));

/**
 * Réunit les gares SNCF et celles du RER et du Transilien. Une gare francilienne est la même qu'une gare SNCF si elle en
 * est à moins de 400 m et que leurs noms partagent un mot (le plus de mots communs l'emporte) (« Massy - Palaiseau » et « Massy-Palaiseau », pas « Massy TGV »
 * pour la gare du RER), ou à moins de 100 m : ses trains s'ajoutent, le nom SNCF est gardé. Sinon elle s'ajoute à la liste.
 */
export function fusionnerGares(sncf, idf, { rayon = 400, proche = 100 } = {}) {
  const gares = sncf.map((g) => ({ ...g, mots: mots(g.nom) }));
  let fusionnees = 0;
  for (const g of idf) {
    const m = mots(g.nom);
    let best = null, score = Infinity;
    for (const s of gares) {
      if (s.idf || Math.abs(s.lat - g.lat) > 0.01) continue;
      const d = metres(s, g);
      if (d >= rayon) continue;
      const commun = [...m].filter((x) => s.mots.has(x)).length;
      if (!commun && d >= proche) continue;
      // Le plus de mots communs d'abord, puis la distance.
      const sc = -commun * rayon + d;
      if (sc < score) { score = sc; best = s; }
    }
    if (best) { best.trains += g.trains; best.lignes = [...new Set([...(best.lignes ?? []), ...g.lignes])].sort(); fusionnees++; }
    else gares.push({ ...g, idf: true });
  }
  return { gares: gares.map(({ mots: _m, idf: _i, ...g }) => g), fusionnees };
}
