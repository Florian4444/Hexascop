// Découpe un communes.json complet (ancien format) en fichier principal + groupes chargés à la demande.
// build-data.js le fait déjà à la génération ; ce script sert pour des données produites avant ce changement.
import fs from 'node:fs';
import path from 'node:path';
import { decouper } from './lib/groupes-communes.js';

const DIR = process.argv[2] ?? 'public/data';
const core = JSON.parse(fs.readFileSync(path.join(DIR, 'communes.json'), 'utf8'));
if (core.groupes) { console.log('communes.json est déjà découpé.'); process.exit(0); }
const { base, fichiers } = decouper(core);
fs.writeFileSync(path.join(DIR, 'communes.json'), JSON.stringify(base));
for (const [f, g] of Object.entries(fichiers)) fs.writeFileSync(path.join(DIR, f), JSON.stringify(g));
console.log(`communes.json découpé : ${Object.keys(fichiers).join(', ')}`);
