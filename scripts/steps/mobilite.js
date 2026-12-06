// Gares desservies par les trains SNCF (TER, Intercités, TGV, tram-trains) et nombre de trains par jour,
// d'après les horaires théoriques GTFS publiés par SNCF Voyageurs.
import fs from 'node:fs';
import path from 'node:path';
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
