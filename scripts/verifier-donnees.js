// Contrôle des fichiers de public/data avant publication : structure, cohérence et plages plausibles.
// Échoue (code 1) à la première incohérence grave, pour qu'aucune donnée cassée ne parte en ligne.
// Usage : node scripts/verifier-donnees.js [dossier]   (par défaut public/data)
import fs from 'node:fs';
import path from 'node:path';

const DIR = process.argv[2] ?? 'public/data';
const erreurs = [];
const avertissements = [];
const err = (m) => erreurs.push(m);
const lire = (f) => JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'));
const existe = (f) => fs.existsSync(path.join(DIR, f));

// ——— Métadonnées ———
const MENTION_ANIL = 'Estimations ANIL, à partir des données du Groupe SeLoger et de leboncoin';
const meta = lire('meta.json');
if (meta.sources?.loyers?.mention !== MENTION_ANIL) err(`meta.json : mention ANIL absente ou modifiée (« ${meta.sources?.loyers?.mention} »)`);
if (Number.isNaN(Date.parse(meta.genere_le))) err('meta.json : date de génération illisible');
for (const s of ['loyers', 'achat', 'revenu', 'salaires', 'carburants', 'taxe_fonciere', 'population', 'contours', 'zonage_abc', 'zones_tendues', 'zonage_apl', 'encadrement', 'credit', 'hcsf', 'recensement', 'apl', 'bpe', 'fibre', 'catnat', 'radon', 'chaleur', 'gares', 'air', 'temperature', 'gel', 'eau', 'delinquance', 'dpe', 'construction', 'creations', 'irve']) {
  if (!meta.sources?.[s]?.page) err(`meta.json : source « ${s} » sans page de référence`);
}
const dansPlage = (v, min, max) => v == null || (Number.isFinite(v) && v >= min && v <= max);
const zones = meta.panier?.zones ?? {};
for (const [k, z] of Object.entries(zones)) {
  if (typeof z.ecart_pct !== 'number' || Math.abs(z.ecart_pct) > 50) err(`meta.json : écart de prix invalide pour la zone ${k}`);
  if (k !== 'province' && !z.url) err(`meta.json : zone ${k} sans source`);
}
if (!meta.recensement_france || !dansPlage(meta.recensement_france.chomage, 3, 30) || meta.recensement_france.chomage == null) err(`meta.json : taux de chômage national du recensement invalide (${meta.recensement_france?.chomage})`);
if (!(meta.sources?.recensement?.annee >= 2020)) err('meta.json : millésime du recensement absent');
// Services, risques, mobilité
const sf = meta.services_france;
if (!sf || !dansPlage(sf.apl, 1.5, 8) || sf.apl == null) err(`meta.json : APL moyenne France invalide (${sf?.apl})`);
if (!sf || !dansPlage(sf.fibre, 50, 100) || sf.fibre == null) err(`meta.json : part nationale de la fibre invalide (${sf?.fibre})`);
if (!(meta.sources?.apl?.annee >= 2020)) err('meta.json : millésime de l’APL absent');
if (meta.sources?.bpe?.equipements?.length !== 9) err('meta.json : liste des équipements BPE inattendue');
if (!/^\d{4}-\d{2}-\d{2}$/.test(meta.sources?.gares?.jour ?? '')) err('meta.json : jour de référence des horaires SNCF absent');
else if (Date.parse(meta.sources.gares.fin) < Date.now()) avertissements.push(`horaires SNCF expirés (${meta.sources.gares.fin})`);
if (!meta.sources?.gares_idf) avertissements.push('horaires du RER et du Transilien absents : communes d’Île-de-France sans gare');
else if (!(meta.sources.gares_idf.gares > 300)) err(`meta.json : trop peu de gares du RER et du Transilien (${meta.sources.gares_idf.gares})`);
// Cadre de vie : moyennes France plausibles (une erreur de lecture ou d'unité les ferait sortir des plages).
const vf = meta.vie_france ?? {};
for (const [k, min, max] of [['pf', 3, 20], ['no2', 3, 40], ['tmo', 8, 16], ['gel', 5, 90], ['eau', 80, 100], ['eaub', 80, 100], ['dpe', 3, 40], ['con', 1, 20], ['cre', 3, 40], ['irv', 0, 20]]) {
  if (vf[k] == null || !dansPlage(vf[k], min, max)) err(`meta.json : moyenne France « ${k} » du cadre de vie invalide (${vf[k]})`);
}
if (meta.sources?.prix_eau) { if (!dansPlage(vf.pxe, 1, 6) || vf.pxe == null) err(`meta.json : prix moyen de l'eau potable invalide (${vf.pxe})`); }
else avertissements.push('prix de l’eau absent (SISPEA injoignable ?)');
const del = meta.sources?.delinquance;
if (!del || del.indicateurs?.length !== (vf.delits ?? []).length || vf.delits.some((v) => !dansPlage(v, 0.5, 50) || v == null)) err(`meta.json : taux France de délinquance invalides (${vf.delits})`);
if (!(del?.annee >= 2024)) err('meta.json : millésime de la délinquance absent');
if (!(meta.sources?.irve?.points > 100_000)) err(`meta.json : ${meta.sources?.irve?.points} points de charge, plus de 100 000 attendus`);
// Taux des crédits à l'habitat (Banque de France) et règle du HCSF
const cr = meta.credit;
if (!cr || !dansPlage(cr.taux, 0.1, 15) || cr.taux == null) err(`meta.json : taux des crédits à l'habitat invalide (${cr?.taux})`);
else {
  if (!/^\d{4}-\d{2}$/.test(cr.mois)) err(`meta.json : mois du taux de crédit illisible (${cr.mois})`);
  const ageCredit = (Date.now() - Date.parse(`${cr.mois}-01`)) / 86_400_000;
  if (!(ageCredit < 200)) avertissements.push(`taux des crédits à l'habitat vieux de ${Math.round(ageCredit)} jours (${cr.mois})`);
  if (cr.taux_effort_max !== 0.35 || cr.duree_max_ans !== 25) err('meta.json : règle du HCSF modifiée (35 %, 25 ans attendus)');
}
const age = (Date.now() - Date.parse(meta.sources?.carburants?.date ?? '')) / 86_400_000;
if (!(age < 45)) avertissements.push(`prix des carburants vieux de ${Math.round(age)} jours`);

// ——— Départements ———
const deps = lire('departements.json');
const codesDep = new Set(deps.map((d) => d.code));
if (deps.length !== 101 || codesDep.size !== 101) err(`departements.json : ${deps.length} départements (${codesDep.size} codes distincts), 101 attendus`);
for (const d of deps) {
  for (const k of ['app', 'app12', 'app3', 'mai']) if (!dansPlage(d.loyer?.[k], 3, 60)) err(`département ${d.code} : loyer ${k} hors plage (${d.loyer?.[k]})`);
  if (!dansPlage(d.salaire, 1000, 8000)) err(`département ${d.code} : salaire hors plage (${d.salaire})`);
  if (!dansPlage(d.revenu, 5000, 80000)) err(`département ${d.code} : revenu hors plage (${d.revenu})`);
  for (const k of ['gazole', 'e10', 'sp95']) if (!dansPlage(d.carburant?.[k], 0.8, 3.5)) err(`département ${d.code} : prix ${k} hors plage (${d.carburant?.[k]})`);
  const somme = Object.values(d.zones ?? {}).reduce((s, w) => s + w, 0);
  // Zones vides seulement sans population de référence (Mayotte) ; sinon les poids somment à 1.
  if (Object.keys(d.zones ?? {}).length ? Math.abs(somme - 1) > 1e-6 : d.pop > 0) err(`département ${d.code} : poids de zones de prix de somme ${somme}`);
  for (const z of Object.keys(d.zones ?? {})) if (!zones[z]) err(`département ${d.code} : zone inconnue ${z}`);
  if (!existe(`detail/${d.code}.json`)) err(`detail/${d.code}.json manquant`);
  if (!existe(`geo/communes/${d.code}.json`)) err(`geo/communes/${d.code}.json manquant`);
}

// ——— Communes (fichier principal et groupes de colonnes chargés à la demande) ———
const c = lire('communes.json');
const n = c.cs.length;
for (const f of fs.readdirSync(DIR).filter((x) => /^communes-.+\.json$/.test(x))) {
  const g = lire(f);
  if (g.n !== n) err(`${f} : ${g.n} communes, ${n} dans communes.json`);
  for (const [k, v] of Object.entries(g)) if (Array.isArray(v)) c[k] = v;
}
const COLONNES = { nom: null, dep: null, pop: [0, 3_000_000], x: null, y: null, z: null,
  la: [2, 60], la12: [2, 60], la3: [2, 60], lm: [2, 60], fa: [0, 7], fa12: [0, 7], fa3: [0, 7], fm: [0, 7],
  pa: [meta.sources.achat.bornes.prix_m2_min, meta.sources.achat.bornes.prix_m2_max], pm: [meta.sources.achat.bornes.prix_m2_min, meta.sources.achat.bornes.prix_m2_max],
  pva: [5_000, 20_000_000], pvm: [5_000, 20_000_000], eva: [-90, 1000], evm: [-90, 1000], rs: [0, 100], vac: [0, 100], prop: [0, 100], hlm: [0, 100], cho: [0, 100], ice: [0, 100_000], eve: [-100, 10_000], evp: [-30, 50], nva: [1, 200_000], nvm: [1, 200_000], rev: [5_000, 100_000], sal: [800, 20_000], salx: [800, 20_000],
  zabc: [0, 4], zt: [0, 1], enc: [0, 2], za: [1, 123],
  apl: [0, 30], fib: [0, 100], cat: [0, 500], jtc: [0, 366], rad: [1, 3], gar: [0, 150], tc: [0, 100],
  pf: [0, 40], no2: [0, 80], tmo: [-5, 30], gel: [0, 366], eau: [0, 100], pxe: [0.1, 20], cam: [0, 300], vio: [0, 300], dpe: [0, 100], con: [0, 1000], cre: [0, 10_000], irv: [0, 100] };
for (const [k, plage] of Object.entries(COLONNES)) {
  if (!Array.isArray(c[k])) { err(`communes : colonne ${k} absente`); continue; }
  if (c[k].length !== n) { err(`communes : colonne ${k} de longueur ${c[k].length}, ${n} attendue`); continue; }
  if (!plage) continue;
  const hors = c[k].filter((v) => !dansPlage(v, plage[0], plage[1]));
  if (hors.length) err(`communes : ${hors.length} valeurs de ${k} hors plage [${plage}] (ex. ${hors.slice(0, 3).join(', ')})`);
}
for (let i = 0; i < n; i++) {
  if (!codesDep.has(c.dep[i])) { err(`commune n° ${i} : département inconnu ${c.dep[i]}`); break; }
  if (!(c.z[i] >= 0 && c.z[i] < c.zones.length)) { err(`commune n° ${i} : zone de prix invalide`); break; }
  if (!c.nom[i]) { err(`commune n° ${i} : sans nom`); break; }
}
// Une commune ne peut pas avoir à la fois un salaire publié et une valeur de repli.
const doublons = c.sal.filter((v, i) => v != null && c.salx[i] != null).length;
if (doublons) err(`communes : ${doublons} communes avec salaire communal et intercommunal`);
// Zones tendues et encadrement : ordres de grandeur des listes officielles (1 434 et 69 communes, arrondissements comptés à part).
const nZt = c.zt.filter((v) => v === 1).length, nEnc = c.enc.filter((v) => v > 0).length;
if (nZt < 1000 || nZt > 2000) err(`communes : ${nZt} communes en zone tendue, entre 1 000 et 2 000 attendues`);
if (nEnc < 60 || nEnc > 150) err(`communes : ${nEnc} communes avec encadrement des loyers, entre 60 et 150 attendues`);
// Couverture minimale : une chute brutale signale un fichier source modifié ou mal lu.
const couverture = (k) => c[k].filter((v) => v != null).length / n;
for (const [k, min] of [['la12', 0.98], ['la3', 0.98], ['lm', 0.98], ['pop', 0.98], ['rev', 0.8], ['pm', 0.35], ['zabc', 0.99], ['za', 0.99], ['apl', 0.97], ['fib', 0.97], ['cat', 0.97], ['jtc', 0.97], ['rad', 0.97], ['gar', 0.85], ['tc', 0.97],
  ['pf', 0.95], ['tmo', 0.95], ['eau', 0.85], ['pxe', meta.sources?.prix_eau ? 0.8 : 0], ['cam', 0.2], ['dpe', 0.5], ['con', 0.7], ['cre', 0.7], ['irv', 0.97]]) {
  if (couverture(k) < min) err(`communes : couverture de ${k} à ${(couverture(k) * 100).toFixed(1)} %, minimum ${min * 100} %`);
}

// Quartiers IRIS (facultatifs) : un fichier par département annoncé, des valeurs pour la plupart des IRIS.
const ir = meta.sources?.iris;
if (!ir) avertissements.push('niveau IRIS absent : la carte reste au niveau communal');
else {
  const dossier = path.join(DIR, 'iris');
  const fichiers = fs.existsSync(dossier) ? fs.readdirSync(dossier) : [];
  if (ir.iris < 10_000) err(`IRIS : ${ir.iris} IRIS, plus de 10 000 attendus`);
  if (ir.communes < 0.95 * ir.visees) err(`IRIS : ${ir.communes} communes découpées sur ${ir.visees} visées`);
  if (fichiers.length < 0.9 * ir.deps.length) err(`IRIS : ${fichiers.length} fichiers pour ${ir.deps.length} départements`);
  for (const [k, min] of [['rev', 0.75], ['cho', 0.9], ['prop', 0.9]]) if (ir.couverture[k] < min * ir.iris) err(`IRIS : ${ir.couverture[k]} valeurs de ${k} pour ${ir.iris} IRIS`);
}

// Temps de trajet (facultatifs : sans eux, le lieu de travail n'est pas proposé) : un fichier par lieu de travail (en paquets),
// pour presque toutes les communes, et la commune de travail présente dans son propre fichier à 0 minute.
const tr = meta.sources?.trajets;
if (!tr) avertissements.push('temps de trajet absents : le lieu de travail ne sera pas proposé');
else {
  const dossier = path.join(DIR, 'trajets');
  const fichiers = fs.existsSync(dossier) ? fs.readdirSync(dossier).filter((f) => f.endsWith('.bin')) : [];
  // Paquets (meta.sources.trajets.paquet) : chaque lieu de travail dans le paquet de son indice ; sinon un fichier par lieu.
  const { lirePaquet, nomPaquet } = await import('./lib/paquets-trajets.js');
  const zlib = await import('node:zlib');
  // Codes Insee : département + suffixe en écart avec la commune précédente du même département (voir src/data.ts).
  const codes = [];
  for (let i = 0, prev = '', suf = 0; i < n; i++) { suf = c.dep[i] === prev ? suf + c.cs[i] : c.cs[i]; prev = c.dep[i]; codes.push(c.dep[i] + String(suf).padStart(5 - c.dep[i].length, '0')); }
  const idx = new Map(codes.map((x, i) => [x, i]));
  const contenu = new Map();
  if (tr.paquet) {
    for (const f of fichiers) {
      const k = Number(/^p(\d+)\.bin$/.exec(f)?.[1]);
      if (!Number.isInteger(k)) { err(`trajets : fichier inattendu ${f}`); continue; }
      for (const [code, b] of lirePaquet(fs.readFileSync(path.join(dossier, f)))) {
        if (Math.floor(idx.get(code) / tr.paquet) !== k) err(`trajets : ${code} rangé dans ${f}, pas dans ${nomPaquet(Math.floor(idx.get(code) / tr.paquet))}`);
        contenu.set(code, b);
      }
    }
    if (fichiers.length !== tr.paquets) err(`trajets : ${fichiers.length} paquets, ${tr.paquets} annoncés`);
  } else for (const f of fichiers) contenu.set(f.slice(0, -4), null);
  if (contenu.size !== tr.lieux) err(`trajets : ${contenu.size} lieux de travail, ${tr.lieux} annoncés`);
  if (contenu.size < 0.95 * n) err(`trajets : ${contenu.size} lieux de travail pour ${n} communes`);
  if (!(tr.limite >= 30 && tr.limite <= 120)) err(`trajets : durée maximale invalide (${tr.limite})`);
  for (const code of ['75056', '75101', '35238', '69123', '13201', '31555'].filter((x) => idx.has(x) && contenu.has(x)).slice(0, 3)) {
    const b = zlib.gunzipSync(contenu.get(code) ?? fs.readFileSync(path.join(dossier, `${code}.bin`)));
    let o = 2, i = -1, soi = null, nb = 0;
    while (o < b.length) { let d = 0, sh = 0, x; do { x = b[o++]; d |= (x & 0x7f) << sh; sh += 7; } while (x & 0x80); i += d + 1; const m = b[o++]; o++; nb++; if (i === idx.get(code)) soi = m; }
    if (soi !== 0) err(`trajets : ${code} absent de son propre fichier`);
    if (nb < 20) err(`trajets : ${code} n'atteint que ${nb} communes`);
  }
}

// ——— Historique (scripts/historiser.js) : facultatif tant qu'il n'a pas été publié ———
if (!existe('journal.json')) avertissements.push('journal.json absent : historique des données pas encore publié');
else {
  const j = lire('journal.json');
  const jour = /^\d{4}-\d{2}-\d{2}$/;
  if (!jour.test(j.debut ?? '') || !jour.test(j.mis_a_jour ?? '') || j.debut > j.mis_a_jour) err(`journal.json : dates invalides (${j.debut}, ${j.mis_a_jour})`);
  if (!Array.isArray(j.editions) || !j.editions.length) err('journal.json : aucune édition');
  for (const [serie, id] of Object.entries(j.courantes ?? {})) if (!j.editions.some((e) => e.id === id)) err(`journal.json : édition courante de ${serie} introuvable (${id})`);
  const manquants = deps.filter((d) => !existe(`changements/${d.code}.json`)).map((d) => d.code);
  if (manquants.length) err(`changements : fichiers absents pour ${manquants.length} départements (${manquants.slice(0, 5).join(', ')}…)`);
  for (const e of j.editions) if (e.type === 'nouvelle' && e.detectee_le < j.debut) err(`journal.json : édition ${e.id} antérieure au début du suivi`);
}

for (const a of avertissements) console.warn(`Avertissement : ${a}`);
if (erreurs.length) {
  console.error(`${erreurs.length} problème(s) dans ${DIR} :`);
  for (const e of erreurs) console.error(` - ${e}`);
  process.exit(1);
}
console.log(`Données vérifiées : ${deps.length} départements, ${n} communes, ${Object.keys(zones).length} zones de prix.`);
