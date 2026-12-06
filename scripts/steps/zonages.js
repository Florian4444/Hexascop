// Zonages réglementaires du logement : zonage A/B/C, zones tendues, encadrement des loyers.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, download, resolveDataGouv, lines, splitCsv, log, warn } from '../lib/util.js';

/** Zonage A/B/C en vigueur, par code commune (géographie de la liste du ministère). */
export async function loadZonageAbc(src) {
  const res = await resolveDataGouv(src.dataset_id, new RegExp(src.motif, 'i'));
  const f = await download(res.url, `zonages/${path.basename(new URL(res.url).pathname)}`);
  const zones = new Map();
  let header;
  for await (const line of lines(f)) {
    const v = splitCsv(line.replace(/^﻿/, ''), ';');
    if (!header) { header = v; continue; }
    if (!v[0]) continue;
    const z = v[header.length - 1]?.trim();
    if (!src.zones.includes(z)) throw new Error(`Zonage A/B/C : zone inconnue « ${z} » pour ${v[0]}`);
    zones.set(v[0].trim(), z);
  }
  // L'en-tête porte la date d'entrée en vigueur : « Zonage ABC en vigueur depuis le 26 juin 2026 ».
  const vigueur = /depuis le (.+)$/i.exec(header[header.length - 1] ?? '')?.[1]?.trim() ?? null;
  log(`Zonage A/B/C : ${zones.size} communes, en vigueur depuis le ${vigueur ?? 'date inconnue'}`);
  return { zones, vigueur, fichier: res.title, last_modified: res.last_modified };
}

/** Communes en zone tendue (liste utilisée par le simulateur officiel), codes rattachés à la géographie 2025. */
export async function loadZonesTendues(src, mapCode) {
  const f = await download(src.url, 'zonages/zones-tendues.json', { force: true });
  const d = JSON.parse(fs.readFileSync(f, 'utf8'));
  const liste = d[src.liste];
  if (!Array.isArray(liste) || liste.length < 500) throw new Error(`Zones tendues : liste « ${src.liste} » absente ou incomplète`);
  const codes = new Set();
  const rattaches = [];
  const perdus = [];
  for (const x of liste) {
    if (x.Ok !== true) continue;
    const brut = String(x.codeInsee).trim();
    const code = mapCode(brut);
    if (!code) { perdus.push(brut); continue; }
    if (code !== brut) rattaches.push(`${brut} → ${code}`);
    codes.add(code);
  }
  if (perdus.length) warn(`Zones tendues : codes sans correspondance en 2025 : ${perdus.join(', ')}`);
  log(`Zones tendues : ${codes.size} communes${rattaches.length ? ` (rattachées à la géographie 2025 : ${rattaches.join(', ')})` : ''}`);
  return { codes, rattaches, perdus };
}

/** Encadrement des loyers : liste recopiée de Service-Public.fr, contrôlée contre les contours 2025. */
export function loadEncadrement(nomsParCode) {
  const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'config/encadrement-loyers.json'), 'utf8'));
  const norm = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const portee = new Map();
  for (const c of cfg.communes) {
    const nom = nomsParCode.get(c.code);
    if (!nom) throw new Error(`Encadrement des loyers : code ${c.code} (${c.nom}) absent des contours 2025`);
    if (norm(nom) !== norm(c.nom)) throw new Error(`Encadrement des loyers : ${c.code} s'appelle « ${nom} », pas « ${c.nom} »`);
    if (!['entiere', 'partielle'].includes(c.portee)) throw new Error(`Encadrement des loyers : portée inconnue pour ${c.code}`);
    portee.set(c.code, c.portee);
  }
  log(`Encadrement des loyers : ${portee.size} communes (dont ${[...portee.values()].filter((p) => p === 'partielle').length} en partie)`);
  return { portee, meta: { titre: cfg.titre, producteur: cfg.producteur, page: cfg.page, verifie_le: cfg.verifie_le, page_verifiee_le: cfg.page_verifiee_le, notes: cfg.notes } };
}
