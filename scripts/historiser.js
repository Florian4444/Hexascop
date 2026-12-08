#!/usr/bin/env node
// Historique des données : repère les nouvelles éditions des séries suivies, les compare à l'édition précédente de la
// même série et publie les changements significatifs (seuils de config/seuils-changement.json).
//
// Une édition est identifiée par l'empreinte de ses valeurs : une régénération sans valeur modifiée ne crée pas
// d'édition, donc aucun changement. Rien n'est jamais estimé : seules les communes connues dans les deux éditions
// sont comparées.
//
// Usage : node scripts/historiser.js [dossier des données] [dossier de l'historique]
//   (par défaut public/data et .historique). HISTORIQUE_JOUR=AAAA-MM-JJ fixe la date de détection (essais).
// Écrit : dans les données, journal.json et changements/<département>.json ;
//         dans l'historique, index.json, changements.json.gz et une copie compressée de chaque édition.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { decoderCodes, empreinteParCode, comparerSerie, ecartSignificatif, plusRecents, idEdition } from './lib/historique.js';

const DONNEES = process.argv[2] ?? 'public/data';
const HISTO = process.argv[3] ?? '.historique';
const JOUR = process.env.HISTORIQUE_JOUR ?? new Date().toISOString().slice(0, 10);
const CONFIG = JSON.parse(fs.readFileSync(new URL('../config/seuils-changement.json', import.meta.url), 'utf8'));
const GARDES = CONFIG.changements_gardes_par_colonne ?? 3;

const lireDonnee = (f) => JSON.parse(fs.readFileSync(path.join(DONNEES, f), 'utf8'));
const lireGz = (f) => JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(HISTO, f))).toString('utf8'));
const ecrireGz = (f, o) => fs.writeFileSync(path.join(HISTO, f), zlib.gzipSync(JSON.stringify(o), { level: 9 }));
const ecrireJson = (dossier, f, o) => {
  fs.mkdirSync(path.dirname(path.join(dossier, f)), { recursive: true });
  fs.writeFileSync(path.join(dossier, f), JSON.stringify(o));
};

fs.mkdirSync(HISTO, { recursive: true });
const cheminIndex = path.join(HISTO, 'index.json');
const index = fs.existsSync(cheminIndex) ? JSON.parse(fs.readFileSync(cheminIndex, 'utf8')) : { v: 1, debut: JOUR, editions: {} };
const journalCumule = fs.existsSync(path.join(HISTO, 'changements.json.gz')) ? lireGz('changements.json.gz') : [];

const meta = lireDonnee('meta.json');
const brut = lireDonnee('communes.json');
const codes = decoderCodes(brut.dep, brut.cs);
const depDe = new Map(codes.map((c, i) => [c, brut.dep[i]]));
const fichiers = new Map([['communes.json', brut]]);
const fichier = (f) => { if (!fichiers.has(f)) fichiers.set(f, lireDonnee(f)); return fichiers.get(f); };

/** Libellé lisible d'une édition, d'après les métadonnées de sa source. */
function libelleEdition(source) {
  const s = meta.sources?.[source] ?? {};
  if (source === 'achat' && s.annees?.length) return `ventes ${s.annees.join(' et ')}`;
  if (source === 'recensement' && s.annee) return `recensement ${s.annee}`;
  if (source === 'carburants' && s.date) return `relevés au ${String(s.date).slice(0, 10)}`;
  if (source === 'credit') return meta.credit?.mois ? `taux de ${meta.credit.mois}` : 'taux';
  if (source === 'fibre' && s.trimestre) return `${s.trimestre}`;
  if (s.annee) return `${s.titre ? `${s.titre} ` : ''}(${s.annee})`.trim();
  return s.titre ?? source;
}

/** Valeurs d'une série communale, par code Insee (communes sans aucune valeur suivie : absentes). */
function valeursCommunes(serie) {
  const f = fichier(serie.fichier);
  const cols = [...new Set(serie.colonnes.flatMap((d) => [d.col, d.effectif, d.fragilite].filter(Boolean)))];
  for (const c of cols) if (!Array.isArray(f[c])) throw new Error(`${serie.fichier} : colonne « ${c} » absente (série ${serie.id})`);
  const out = {};
  for (let i = 0; i < codes.length; i++) {
    if (!serie.colonnes.some((d) => f[d.col][i] != null)) continue;
    const o = {};
    for (const c of cols) if (f[c][i] != null) o[c] = f[c][i];
    out[codes[i]] = o;
  }
  return out;
}
function valeursDepartements(serie) {
  const out = {};
  for (const d of lireDonnee('departements.json')) {
    const v = d.carburant;
    if (!v) continue;
    const o = {};
    for (const def of serie.colonnes) if (v[def.col] != null) o[def.col] = v[def.col];
    if (Object.keys(o).length) out[d.code] = o;
  }
  return out;
}

const nouvelles = [];
/** Enregistre l'édition courante d'une série si elle est nouvelle et la compare à la précédente. */
function traiter(serie, niveau, valeurs) {
  const liste = (index.editions[serie.id] ??= []);
  const emp = empreinteParCode(valeurs);
  const derniere = liste.at(-1);
  if (derniere?.empreinte === emp) return;
  const id = idEdition(serie.id, JOUR, emp);
  if (liste.some((e) => e.id === id)) return; // relance le même jour : déjà enregistrée
  const entree = { id, serie: serie.id, niveau, empreinte: emp, detectee_le: JOUR, edition: libelleEdition(serie.source), fichier: `${id}.json.gz`, unites: Object.keys(valeurs).length };
  if (derniere) {
    const avant = lireGz(derniere.fichier);
    const { changements, resume } = comparerSerie(serie, avant, valeurs);
    for (const c of changements) journalCumule.push({ ...c, serie: serie.id, niveau, de: derniere.id, a: id, le: JOUR });
    Object.assign(entree, { type: 'nouvelle', avec: derniere.id, significatifs: changements.length, resume });
  } else entree.type = 'debut';
  ecrireGz(entree.fichier, valeurs);
  liste.push(entree);
  nouvelles.push(entree);
}

for (const s of CONFIG.series) traiter(s, 'commune', valeursCommunes(s));
for (const s of CONFIG.departements) traiter(s, 'departement', valeursDepartements(s));

// National : taux moyen des crédits immobiliers (une valeur, publiée chaque mois).
for (const def of CONFIG.national) {
  if (def.source !== 'credit' || meta.credit?.taux == null) continue;
  const liste = (index.editions[def.id] ??= []);
  const valeur = { taux: meta.credit.taux, mois: meta.credit.mois };
  const derniere = liste.at(-1);
  if (derniere && derniere.valeur.taux === valeur.taux && derniere.valeur.mois === valeur.mois) continue;
  const e = derniere ? ecartSignificatif(def, derniere.valeur.taux, valeur.taux) : null;
  const entree = { id: `${def.id}-${valeur.mois}`, serie: def.id, niveau: 'national', detectee_le: JOUR, edition: libelleEdition('credit'), valeur, type: derniere ? 'nouvelle' : 'debut', ...(derniere ? { avec: derniere.id, ecart: e } : {}) };
  if (liste.some((x) => x.id === entree.id)) continue;
  liste.push(entree);
  nouvelles.push(entree);
}

// ——— Fichiers publiés ———
const libelles = Object.fromEntries([...CONFIG.series, ...CONFIG.departements, ...CONFIG.national].map((s) => [s.id, s.libelle]));
const colonnes = Object.fromEntries([...CONFIG.series, ...CONFIG.departements].flatMap((s) => s.colonnes.map((c) => [c.col, { libelle: c.libelle, unite: c.unite }])));
const toutes = Object.values(index.editions).flat().sort((a, b) => (a.detectee_le < b.detectee_le ? 1 : a.detectee_le > b.detectee_le ? -1 : 0));
ecrireJson(DONNEES, 'journal.json', {
  v: 1,
  debut: index.debut,
  mis_a_jour: JOUR,
  series: libelles,
  colonnes,
  seuils: Object.fromEntries([...CONFIG.series, ...CONFIG.departements].flatMap((s) => s.colonnes.map((c) => [c.col, { relatif: c.relatif ?? null, absolu: c.absolu ?? null, min_effectif: c.min_effectif ?? null }]))),
  // Éditions courantes de chaque série : le navigateur les retient pour dire, à la visite suivante, ce qui a changé.
  courantes: Object.fromEntries(Object.entries(index.editions).map(([k, l]) => [k, l.at(-1).id])),
  editions: toutes.slice(0, 300).map(({ fichier: _f, empreinte: _e, ...x }) => x),
});

const recents = plusRecents(journalCumule, GARDES);
const parDep = new Map();
for (const d of lireDonnee('departements.json')) parDep.set(d.code, { v: 1, dep: d.code, debut: index.debut, communes: {}, departement: [], derniere_modif: {} });
for (const c of recents) {
  const { code, niveau, ...reste } = c;
  if (niveau === 'departement') { parDep.get(code)?.departement.push({ ...reste }); continue; }
  const f = parDep.get(depDe.get(code));
  if (!f) continue;
  (f.communes[code] ??= []).push(reste);
  if (!f.derniere_modif[code] || f.derniere_modif[code] < c.le) f.derniere_modif[code] = c.le;
}
for (const f of parDep.values()) {
  for (const l of Object.values(f.communes)) l.sort((a, b) => (a.le < b.le ? 1 : a.le > b.le ? -1 : 0));
  ecrireJson(DONNEES, `changements/${f.dep}.json`, f);
}

fs.writeFileSync(cheminIndex, JSON.stringify(index, null, 1));
ecrireGz('changements.json.gz', journalCumule);
// Fichiers à publier dans la release « historique » (les éditions déjà publiées ne changent jamais).
fs.writeFileSync(path.join(HISTO, 'a-publier.txt'), ['index.json', 'changements.json.gz', ...nouvelles.filter((e) => e.fichier).map((e) => e.fichier)].join('\n') + '\n');

console.log(`Historique : début du suivi le ${index.debut}, ${Object.keys(index.editions).length} séries, ${toutes.length} éditions.`);
if (!nouvelles.length) console.log('Aucune nouvelle édition : aucune valeur suivie n’a changé.');
for (const e of nouvelles) {
  console.log(`· ${e.serie} : ${e.type === 'debut' ? 'première édition enregistrée' : `nouvelle édition (${e.edition})`}${e.significatifs != null ? `, ${e.significatifs} changement(s) significatif(s)` : ''}${e.ecart ? `, écart ${e.ecart.ecart}` : ''}`);
}
