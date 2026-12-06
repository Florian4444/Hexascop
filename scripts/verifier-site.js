// Contrôle du site compilé (dist) avant publication : une page par commune et par département,
// sitemap complet, mention ANIL présente, aucune page vide.
// Usage : node scripts/verifier-site.js [dist]
import fs from 'node:fs';
import path from 'node:path';

const DIST = process.argv[2] ?? 'dist';
const erreurs = [];
const lire = (f) => fs.readFileSync(path.join(DIST, f), 'utf8');
const pages = (dossier) => (fs.existsSync(path.join(DIST, dossier)) ? fs.readdirSync(path.join(DIST, dossier)) : [])
  .filter((d) => fs.existsSync(path.join(DIST, dossier, d, 'index.html')));

const communes = JSON.parse(fs.readFileSync('public/data/communes.json', 'utf8')).cs.length;
const deps = JSON.parse(fs.readFileSync('public/data/departements.json', 'utf8')).length;
const pc = pages('commune'), pd = pages('departement');
if (pc.length !== communes) erreurs.push(`${pc.length} pages communes pour ${communes} communes`);
if (pd.length !== deps) erreurs.push(`${pd.length} pages départements pour ${deps} départements`);
for (const f of ['index.html', 'departements/index.html', 'sitemap-index.xml']) if (!fs.existsSync(path.join(DIST, f))) erreurs.push(`${f} absent`);

const urls = fs.readdirSync(DIST).filter((f) => /^sitemap-\d+\.xml$/.test(f)).reduce((n, f) => n + (lire(f).match(/<loc>/g) ?? []).length, 0);
if (urls < communes + deps + 2) erreurs.push(`sitemap : ${urls} adresses, ${communes + deps + 2} attendues`);

// Échantillon régulier de pages : mention ANIL, titre, canonique, données structurées, pas de « undefined ».
const MENTION = 'Estimations ANIL, à partir des données du Groupe SeLoger et de leboncoin';
for (let k = 0; k < pc.length; k += Math.max(1, Math.floor(pc.length / 200))) {
  const f = `commune/${pc[k]}/index.html`;
  const h = lire(f);
  if (!h.includes(MENTION)) erreurs.push(`${f} : mention ANIL absente`);
  if (!/<h1>[^<]+<\/h1>/.test(h)) erreurs.push(`${f} : titre absent`);
  if (!h.includes('rel="canonical"') || !h.includes('application/ld+json')) erreurs.push(`${f} : canonique ou données structurées absentes`);
  if (/undefined|NaN|\[object Object\]/.test(h.replace(/<script[\s\S]*?<\/script>/g, ''))) erreurs.push(`${f} : « undefined », « NaN » ou objet affiché`);
  if (erreurs.length > 20) break;
}

if (erreurs.length) {
  console.error(`${erreurs.length} problème(s) dans ${DIST} :`);
  for (const e of erreurs) console.error(` - ${e}`);
  process.exit(1);
}
console.log(`Site vérifié : ${pc.length} pages communes, ${pd.length} pages départements, ${urls} adresses dans le sitemap.`);
