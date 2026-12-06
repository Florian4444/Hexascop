// Prix de vente médians au m² par commune et par type de bien (DVF géolocalisées).
import { download, fetchRetry, lines, splitCsv, median, num, log, warn } from '../lib/util.js';

const TYPES = { '1': 'Maison', '2': 'Appartement' };

/** Années disponibles sur files.data.gouv.fr. */
async function listYears(indexUrl) {
  const r = await fetchRetry(indexUrl);
  const html = await r.text();
  return [...html.matchAll(/href="[^"]*?(\d{4})\/"/g)].map((m) => Number(m[1])).sort();
}

/**
 * Lit un millésime et renvoie les ventes retenues : une seule maison ou un seul
 * appartement par mutation, vente simple, sans local d'activité, surfaces et prix plausibles.
 */
async function readYear(file, bornes, stats) {
  const ventes = []; // [code_commune, type, prix_m2, valeur, surface]
  const months = new Set();
  let header, idx;
  let cur = null;
  let rows = [];
  const seen = new Set();

  const flush = () => {
    if (!rows.length) return;
    stats.mutations++;
    const first = rows[0];
    if (first[idx.nature_mutation] !== 'Vente') { stats.exclu_nature++; return; }
    const locaux = new Map();
    let activite = false;
    for (const v of rows) {
      const t = v[idx.code_type_local];
      if (t === '4') activite = true;
      if (TYPES[t]) {
        const key = [t, v[idx.surface_reelle_bati], v[idx.id_parcelle], v[idx.lot1_numero], v[idx.nombre_pieces_principales]].join('|');
        locaux.set(key, v);
      }
    }
    if (locaux.size === 0) { stats.exclu_sans_logement++; return; }
    if (locaux.size > 1) { stats.exclu_multi_logements++; return; }
    if (activite) { stats.exclu_activite++; return; }
    const v = [...locaux.values()][0];
    const type = TYPES[v[idx.code_type_local]];
    const valeur = num(v[idx.valeur_fonciere]);
    const surface = num(v[idx.surface_reelle_bati]);
    if (!valeur || !surface) { stats.exclu_incomplet++; return; }
    if (surface < bornes.surface_min[type] || surface > bornes.surface_max[type]) { stats.exclu_surface++; return; }
    const pm2 = valeur / surface;
    if (pm2 < bornes.prix_m2_min || pm2 > bornes.prix_m2_max) { stats.exclu_prix++; return; }
    ventes.push([v[idx.code_commune], type, pm2, valeur, surface]);
    stats.retenues++;
  };

  for await (const line of lines(file, { gzip: true })) {
    const v = splitCsv(line, ',');
    if (!header) {
      header = v;
      idx = Object.fromEntries(header.map((h, i) => [h, i]));
      continue;
    }
    const id = v[idx.id_mutation];
    if (id !== cur) {
      flush();
      if (seen.has(id)) stats.mutations_non_contigues++;
      seen.add(cur);
      cur = id;
      rows = [];
      months.add(v[idx.date_mutation].slice(0, 7));
    }
    rows.push(v);
  }
  flush();
  return { ventes, months };
}

export async function loadDvf(src, mapCode) {
  const years = await listYears(src.index);
  const last = years[years.length - 1];
  const retained = [];
  const allVentes = [];
  const stats = {
    mutations: 0, retenues: 0, exclu_nature: 0, exclu_sans_logement: 0, exclu_multi_logements: 0,
    exclu_activite: 0, exclu_incomplet: 0, exclu_surface: 0, exclu_prix: 0, mutations_non_contigues: 0,
    codes_non_rattaches: 0, exemples_non_rattaches: {},
  };
  // Deux dernières années complètes (12 mois présents).
  for (let y = last; y >= years[0] && retained.length < 2; y--) {
    const file = await download(src.fichier_annuel.replace('{annee}', y), `dvf/dvf-${y}.csv.gz`);
    log(`DVF ${y} : lecture…`);
    const { ventes, months } = await readYear(file, src.bornes, stats);
    if (months.size < 12 || ![...months].some((m) => m.endsWith('-12'))) {
      warn(`DVF ${y} incomplet (${months.size} mois) : ignoré`);
      continue;
    }
    retained.push(y);
    for (const v of ventes) allVentes.push(v);
  }
  retained.sort();

  const byCom = new Map(); // code → {Appartement: [], Maison: []}
  const byDep = new Map();
  for (const [code0, type, pm2, valeur, surface] of allVentes) {
    const code = mapCode(code0);
    if (!code) {
      stats.codes_non_rattaches++;
      stats.exemples_non_rattaches[code0] = (stats.exemples_non_rattaches[code0] ?? 0) + 1;
      continue;
    }
    const vide = () => ({ Appartement: [[], [], []], Maison: [[], [], []] });
    if (!byCom.has(code)) byCom.set(code, vide());
    const c = byCom.get(code)[type];
    c[0].push(pm2); c[1].push(valeur); c[2].push(surface);
    const dep = code.startsWith('97') ? code.slice(0, 3) : code.slice(0, 2);
    if (!byDep.has(dep)) byDep.set(dep, vide());
    const d = byDep.get(dep)[type];
    d[0].push(pm2); d[1].push(valeur); d[2].push(surface);
  }
  // Médianes du prix au m², du prix du bien entier et de sa surface (chacune calculée séparément).
  const summarize = ([pm2, valeur, surface]) => {
    const ok = pm2.length >= src.min_ventes;
    return {
      n: pm2.length,
      med: ok ? Math.round(median(pm2)) : null,
      prix: ok ? Math.round(median(valeur) / 1000) * 1000 : null,
      surf: ok ? Math.round(median(surface)) : null,
    };
  };
  const communes = new Map();
  for (const [code, t] of byCom) communes.set(code, { app: summarize(t.Appartement), mai: summarize(t.Maison) });
  const departements = new Map();
  for (const [dep, t] of byDep) departements.set(dep, { app: summarize(t.Appartement), mai: summarize(t.Maison) });
  log(`DVF : années ${retained.join(', ')}, ${stats.retenues} ventes retenues sur ${stats.mutations} mutations`);
  return { communes, departements, annees: retained, stats };
}
