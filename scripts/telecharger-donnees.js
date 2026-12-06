// Télécharge les données publiées (release « donnees » du dépôt) dans public/data, pour travailler
// sur le site sans relancer toute la génération (npm run build-data, plusieurs Go de sources).
// Usage : npm run donnees            (remplace public/data)
//         npm run donnees -- --precedentes   (version précédente, pour comparer ou revenir en arrière)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEPOT = process.env.HEXASCOP_DEPOT ?? 'florian4444/Hexascop';
const fichier = process.argv.includes('--precedentes') ? 'donnees-precedentes.tar.gz' : 'donnees.tar.gz';
const url = `https://github.com/${DEPOT}/releases/download/donnees/${fichier}`;

const r = await fetch(url, { redirect: 'follow' });
if (!r.ok) {
  console.error(`Téléchargement impossible (${r.status}) : ${url}`);
  process.exit(1);
}
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hexascop-'));
const archive = path.join(tmp, fichier);
fs.writeFileSync(archive, Buffer.from(await r.arrayBuffer()));
execFileSync('tar', ['-xzf', archive, '-C', tmp]);
if (!fs.existsSync(path.join(tmp, 'data/meta.json'))) {
  console.error('Archive inattendue : data/meta.json absent.');
  process.exit(1);
}
const cible = path.join(ROOT, 'public/data');
fs.rmSync(cible, { recursive: true, force: true });
fs.cpSync(path.join(tmp, 'data'), cible, { recursive: true }); // pas de rename : /tmp peut être sur un autre disque
fs.rmSync(tmp, { recursive: true, force: true });
const meta = JSON.parse(fs.readFileSync(path.join(cible, 'meta.json'), 'utf8'));
console.log(`Données installées dans public/data (générées le ${new Date(meta.genere_le).toLocaleString('fr-FR')}).`);
