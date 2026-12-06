// Gares desservies et nombre de trains par jour, d'après les horaires théoriques GTFS : SNCF Voyageurs (TER, Intercités,
// TGV, tram-trains) et Île-de-France Mobilités (RER, Transilien, tram-trains franciliens), absents du jeu SNCF.
import fs from 'node:fs';
import path from 'node:path';
import { CACHE, download, unzipEntry, lines, splitCsv, log } from '../lib/util.js';
import { indexPoints } from '../lib/proximite.js';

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

const dateIso = (d) => d.toISOString().slice(0, 10).replace(/-/g, '');

/**
 * Gares franciliennes du RER, du Transilien et des tram-trains, d'après le GTFS d'Île-de-France Mobilités.
 * Tram-trains retenus : ceux de src.tram_trains (lignes entièrement sur le réseau ferré). Les TER de ce jeu sont écartés
 * (déjà comptés dans les horaires SNCF), comme le métro, le tramway et les bus.
 * Jour de référence : celui des horaires SNCF (jourSncf, 'AAAA-MM-JJ') s'il est couvert ; sinon, le jeu ne couvrant
 * que quelques semaines, le mardi au plus grand nombre de circulations (les vacances scolaires et les travaux allègent l'offre).
 * Renvoie { gares: [{ nom, lon, lat, trains }], jour, debut, fin }.
 */
export async function loadGaresIdf(src, jourSncf = null) {
  const garder = !!process.env.HEXASCOP_CACHE_GTFS;
  const zip = await download(src.url, 'idfm/gtfs.zip', { force: !garder });
  const tmp = 'idfm/extrait';
  if (!garder) fs.rmSync(path.join(CACHE, tmp), { recursive: true, force: true });

  const tramTrains = new Set(src.tram_trains ?? []);
  const ter = new Set();
  for await (const r of tableau(zip, 'agency', tmp)) if (/^TER\b/i.test(r('agency_name'))) ter.add(r('agency_id'));
  const lignes = new Set();
  for await (const r of tableau(zip, 'routes', tmp)) {
    const type = r('route_type'), nom = r('route_short_name');
    if (type === '2' ? !ter.has(r('agency_id')) && nom !== 'TER' : type === '0' && tramTrains.has(nom)) lignes.add(r('route_id'));
  }
  const serviceCourse = new Map();
  for await (const r of tableau(zip, 'trips', tmp)) if (lignes.has(r('route_id'))) serviceCourse.set(r('trip_id'), r('service_id'));
  const services = new Set(serviceCourse.values());

  // Calendrier : jours de la semaine sur une période (calendar), plus les ajouts et retraits datés (calendar_dates).
  const JOURS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  const regles = new Map(), exceptions = new Map();
  let debut = null, fin = null;
  const etendre = (a, b) => { if (!debut || a < debut) debut = a; if (!fin || b > fin) fin = b; };
  for await (const r of tableau(zip, 'calendar', tmp)) {
    const s = r('service_id');
    if (!services.has(s)) continue;
    regles.set(s, { jours: JOURS.map((j) => r(j) === '1'), debut: r('start_date'), fin: r('end_date') });
    etendre(r('start_date'), r('end_date'));
  }
  for await (const r of tableau(zip, 'calendar_dates', tmp)) {
    const s = r('service_id');
    if (!services.has(s)) continue;
    if (!exceptions.has(s)) exceptions.set(s, new Map());
    exceptions.get(s).set(r('date'), r('exception_type') === '1');
    if (r('exception_type') === '1') etendre(r('date'), r('date'));
  }
  if (!debut) throw new Error('horaires IDFM : aucune ligne ferrée trouvée');
  const circule = (s, d, jourSemaine) => {
    const e = exceptions.get(s)?.get(d);
    if (e !== undefined) return e;
    const g = regles.get(s);
    return !!g && g.jours[jourSemaine] && g.debut <= d && d <= g.fin;
  };
  const coursesDu = (d) => {
    const js = new Date(Date.parse(jourIso(d))).getUTCDay();
    const ok = new Map([...services].map((s) => [s, circule(s, d, js)]));
    return new Set([...serviceCourse].filter(([, s]) => ok.get(s)).map(([t]) => t));
  };
  let jour = jourSncf?.replace(/-/g, '');
  let actives = jour && jour >= debut && jour <= fin ? coursesDu(jour) : new Set();
  if (!actives.size) {
    jour = null;
    for (let t = Date.parse(jourIso(debut)); t <= Date.parse(jourIso(fin)) && t - Date.parse(jourIso(debut)) < 70 * 864e5; t += 864e5) {
      if (new Date(t).getUTCDay() !== 2) continue;
      const d = dateIso(new Date(t)), a = coursesDu(d);
      if (a.size > actives.size) { jour = d; actives = a; }
    }
  }
  if (!jour) throw new Error('horaires IDFM : aucun mardi circulé dans la période couverte');

  const parent = new Map(), zones = new Map();
  for await (const r of tableau(zip, 'stops', tmp)) {
    if (r('location_type') === '1') zones.set(r('stop_id'), { nom: r('stop_name'), lon: Number(r('stop_lon')), lat: Number(r('stop_lat')), trains: 0 });
    else if (!r('location_type') || r('location_type') === '0') parent.set(r('stop_id'), r('parent_station') || r('stop_id'));
  }
  // Même règle que pour les horaires SNCF : un train compte une fois par gare où il prend ou laisse des voyageurs.
  // Le fichier des horaires fait plus d'un gigaoctet (bus compris) : les lignes des autres courses sont écartées sans découpage.
  const f = await unzipEntry(zip, /(^|\/)stop_times\.txt$/, `${tmp}/stop_times.txt`);
  let idx = null;
  const vus = new Set();
  for await (const l of lines(f)) {
    if (!idx) {
      idx = Object.fromEntries(splitCsv(l.replace(/^\uFEFF/, ''), ',').map((h, i) => [h.trim(), i]));
      if (idx.trip_id !== 0) throw new Error('horaires IDFM : trip_id attendu en première colonne de stop_times');
      continue;
    }
    if (!actives.has(l.slice(0, l.indexOf(',')).replace(/"/g, ''))) continue;
    const v = splitCsv(l, ',');
    if (v[idx.pickup_type] === '1' && v[idx.drop_off_type] === '1') continue;
    const z = parent.get(v[idx.stop_id]);
    const k = `${v[0]}|${z}`;
    if (!z || vus.has(k)) continue;
    vus.add(k);
    const g = zones.get(z);
    if (g) g.trains++;
  }
  const gares = [...zones.values()].filter((g) => g.trains > 0 && Number.isFinite(g.lon) && Number.isFinite(g.lat));
  // Archive et extraits (plus d'un gigaoctet) retéléchargés chaque fois : inutile de les garder dans le cache du workflow.
  if (!garder) fs.rmSync(path.join(CACHE, 'idfm'), { recursive: true, force: true });
  log(`Horaires IDFM : ${gares.length} gares du RER, du Transilien et des tram-trains desservies le mardi ${jourIso(jour)} (${actives.size} trains ; jeu du ${jourIso(debut)} au ${jourIso(fin)})`);
  return { gares, jour: jourIso(jour), debut: jourIso(debut), fin: jourIso(fin) };
}

/**
 * Réunit les gares SNCF et franciliennes. Les deux jeux n'ont pas d'identifiant commun : une gare SNCF est rattachée
 * à la gare francilienne la plus proche si elle est à moins de rayonKm (Massy TGV et Massy-Palaiseau rejoignent la gare
 * RER Massy - Palaiseau ; Paris Saint-Lazare rejoint Gare Saint-Lazare, pas Haussmann-Saint-Lazare). Les trains
 * s'ajoutent, les deux jeux n'ayant aucun train en commun ; le nom et la position retenus sont ceux du jeu qui en
 * compte le plus. Chaque gare porte idf: true quand des trains franciliens s'y arrêtent.
 * Renvoie { gares, fusions: [{ idf, sncf: [noms] }] }.
 */
export function fusionnerGares(sncf, idf, { rayonKm = 0.4 } = {}) {
  const idx = indexPoints(idf, { maxKm: rayonKm });
  const rattachees = new Map(idf.map((g) => [g, []]));
  const gares = [];
  for (const p of sncf) {
    const r = idx.plusProche(p.lon, p.lat);
    if (r) rattachees.get(r.point).push(p);
    else gares.push({ ...p, idf: false });
  }
  const fusions = [];
  for (const [g, ps] of rattachees) {
    if (!ps.length) { gares.push({ ...g, idf: true }); continue; }
    const principale = ps.reduce((a, b) => (b.trains > a.trains ? b : a));
    const trainsSncf = ps.reduce((n, p) => n + p.trains, 0);
    const ref = g.trains >= trainsSncf ? g : principale;
    gares.push({ nom: ref.nom, lon: ref.lon, lat: ref.lat, trains: g.trains + trainsSncf, idf: true });
    fusions.push({ idf: g.nom, sncf: ps.map((p) => p.nom) });
  }
  return { gares, fusions };
}
