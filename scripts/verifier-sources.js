// Vérification mensuelle des sources : liens joignables, nouvelles éditions, paramètres recopiés à la main.
// Le workflow « Données » reprend chaque semaine les fichiers mis à jour ; ce script signale ce qu'il ne peut pas
// suivre seul : une nouvelle édition publiée sous un autre jeu (ANIL), une année DVF de plus, une page officielle
// modifiée dont des valeurs sont recopiées dans le code (impôt) ou dans config/ (encadrement des loyers).
// Usage : node scripts/verifier-sources.js [public/data/meta.json] > rapport.md
// Code de sortie : 0 rien à signaler, 2 nouveautés à examiner, 1 erreur (source injoignable, valeur introuvable).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sources = JSON.parse(fs.readFileSync(path.join(ROOT, 'config/sources.json'), 'utf8'));
const encadrement = JSON.parse(fs.readFileSync(path.join(ROOT, 'config/encadrement-loyers.json'), 'utf8'));
const fMeta = process.argv[2] ?? path.join(ROOT, 'public/data/meta.json');
const meta = fs.existsSync(fMeta) ? JSON.parse(fs.readFileSync(fMeta, 'utf8')) : null;

const erreurs = [];
const nouveautes = [];
const ok = [];

async function obtenir(url, { texte = false } = {}) {
  let dernier;
  for (let i = 0; i < 6; i++) {
    try {
      const r = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(30_000), headers: texte ? {} : { Range: 'bytes=0-0' } });
      if (r.status >= 500 || r.status === 429) throw new Error(`HTTP ${r.status}`);
      return { status: r.status, texte: texte ? await r.text() : null };
    } catch (e) {
      dernier = e;
      await new Promise((res) => setTimeout(res, 3000 * (i + 1)));
    }
  }
  return { status: 0, erreur: dernier?.message };
}
async function obtenirJson(url) {
  const r = await obtenir(url, { texte: true });
  try { return r.status === 200 ? JSON.parse(r.texte) : null; } catch { return null; }
}
const texteBrut = (html) => html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;|&#160;/g, ' ').replace(/&#39;|&rsquo;/g, '’').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
const verifieLe = (t) => /Vérifié le (\d{1,2}(?:er)? \S+ \d{4})/.exec(t)?.[1] ?? null;

// 1. Liens des sources
for (const [cle, s] of Object.entries(sources)) {
  if (cle.startsWith('_')) continue;
  for (const champ of ['page', 'url', 'index']) {
    if (!s[champ]) continue;
    const r = await obtenir(s[champ]);
    if (r.status >= 200 && r.status < 400) ok.push(`${cle}.${champ} joignable (${r.status})`);
    else erreurs.push(`**${s.titre ?? cle}** : ${champ} injoignable (${r.status || r.erreur}) — ${s[champ]}`);
  }
}

// 2. Jeux data.gouv.fr modifiés depuis la dernière génération (repris automatiquement au prochain lundi)
const genere = meta ? Date.parse(meta.genere_le) : null;
for (const [cle, s] of Object.entries(sources)) {
  if (!s.dataset_id) continue;
  const r = await obtenirJson(`https://www.data.gouv.fr/api/1/datasets/${s.dataset_id}/`);
  if (!r) { erreurs.push(`**${s.titre}** : API data.gouv.fr injoignable`); continue; }
  if (r.archived || r.deleted) erreurs.push(`**${s.titre}** : jeu archivé ou supprimé sur data.gouv.fr`);
  if (genere && Date.parse(r.last_update) > genere) nouveautes.push(`**${s.titre}** : jeu modifié le ${r.last_update.slice(0, 10)}, après la dernière génération (${meta.genere_le.slice(0, 10)}). Le workflow « Données » le reprendra s'il garde le même format.`);
  else ok.push(`${cle} : pas de modification depuis la génération`);
}

// 3. Nouvelle édition de la carte des loyers ANIL (publiée chaque année dans un nouveau jeu)
{
  const annee = Number(/en (\d{4})/.exec(sources.anil_loyers.titre)?.[1]);
  const r = await obtenirJson('https://www.data.gouv.fr/api/1/datasets/?q=carte%20des%20loyers%20indicateurs%20loyers%20annonce%20commune&page_size=20');
  if (!r) erreurs.push('Carte des loyers ANIL : recherche data.gouv.fr impossible');
  else {
    const plusRecents = r.data.filter((d) => /loyers d'annonce par commune en (\d{4})/i.test(d.title) && Number(/en (\d{4})/.exec(d.title)[1]) > annee);
    if (plusRecents.length) nouveautes.push(`**Carte des loyers ANIL** : nouvelle édition « ${plusRecents[0].title} » (${plusRecents[0].page}). Mettre à jour \`anil_loyers\` dans config/sources.json (identifiant, titre) après vérification du format.`);
    else ok.push(`ANIL : pas d'édition postérieure à ${annee}`);
  }
}

// 4. DVF : années disponibles (les deux plus récentes sont retenues automatiquement)
{
  const r = await obtenir(sources.dvf.index, { texte: true });
  const annees = [...new Set([...(r.texte ?? '').matchAll(/href="[^"]*?(\d{4})\/"/g)].map((m) => Number(m[1])))].sort();
  if (!annees.length) erreurs.push('DVF : index des années illisible');
  else if (meta && Math.max(...annees) > Math.max(...meta.sources.achat.annees)) nouveautes.push(`**DVF** : année ${Math.max(...annees)} disponible ; la carte utilise ${meta.sources.achat.annees.join(' et ')}. Le prochain passage du workflow la prendra en compte.`);
  else ok.push(`DVF : dernière année ${Math.max(...annees)}`);
}

// 5. Valeurs recopiées depuis des pages officielles : elles doivent toujours y figurer.
const PAGES = [
  { titre: 'Barème de l’impôt sur le revenu (src/impot.ts)', url: 'https://www.service-public.gouv.fr/particuliers/vosdroits/F1419', valeurs: ['11 600 €', '29 579 €', '84 577 €', '181 917 €', '11 %', '30 %', '41 %', '45 %'] },
  { titre: 'Décote, plafonnement et seuil de recouvrement (src/impot.ts)', url: 'https://www.service-public.gouv.fr/particuliers/vosdroits/F34328', valeurs: ['897 €', '45,25 %', '1 982 €', '61 €', '1 483 €', '3 277 €', '1 807 €', '4 262 €'] },
  { titre: 'Parts de quotient familial d’un couple (src/impot.ts)', url: 'https://www.service-public.gouv.fr/particuliers/vosdroits/F2705', valeurs: ['1 807 €', 'Par enfant supplémentaire'] },
  { titre: 'Déduction forfaitaire de 10 % (src/impot.ts)', url: 'https://www.service-public.gouv.fr/particuliers/vosdroits/F1989', valeurs: ['509 €', '14 555 €'] },
  { titre: 'Cotisations salariales (src/impot.ts)', url: 'https://www.service-public.gouv.fr/particuliers/vosdroits/F2302', valeurs: ['4 005 €', '6,90 %', '0,40 %', '3,15 %', '0,86 %', '8,64 %', '1,08 %', '0,14 %'] },
  { titre: 'CSG et CRDS (src/impot.ts)', url: 'https://www.service-public.gouv.fr/particuliers/vosdroits/F2971', valeurs: ['9,2 %', '6,8 %', '0,5 %', '98,25 %'] },
  { titre: 'Encadrement des loyers (config/encadrement-loyers.json)', url: encadrement.page, valeurs: ['Bordeaux', 'Montpellier', 'Villeurbanne', 'Villefranque', 'Romainville', 'Villetaneuse'], verifieLe: encadrement.page_verifiee_le },
];
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const isoDe = (d) => { const m = /(\d{1,2})(?:er)? (\S+) (\d{4})/.exec(d); return m ? `${m[3]}-${String(MOIS.indexOf(m[2]) + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}` : null; };
for (const p of PAGES) {
  const r = await obtenir(p.url, { texte: true });
  if (r.status !== 200) { erreurs.push(`**${p.titre}** : page injoignable (${r.status || r.erreur}) — ${p.url}`); continue; }
  const t = texteBrut(r.texte);
  const absentes = p.valeurs.filter((v) => !t.includes(v));
  if (absentes.length) erreurs.push(`**${p.titre}** : valeurs absentes de la page (${absentes.join(', ')}) — le barème ou la liste a peut-être changé : ${p.url}`);
  else ok.push(`${p.titre} : valeurs présentes`);
  const v = verifieLe(t);
  if (p.verifieLe && v && isoDe(v) && isoDe(v) > p.verifieLe) nouveautes.push(`**${p.titre}** : page vérifiée le ${v} par Service-Public.fr, après la recopie (${p.verifieLe}). Relire la liste et mettre à jour \`page_verifiee_le\`.`);
}

// 6. Calendrier : publication habituelle passée depuis plus de deux mois sans nouvelle édition repérée par l'historique.
const calendrier = JSON.parse(fs.readFileSync(path.join(ROOT, 'config/calendrier.json'), 'utf8')).series;
const fJournal = path.join(path.dirname(fMeta), 'journal.json');
const journal = fs.existsSync(fJournal) ? JSON.parse(fs.readFileSync(fJournal, 'utf8')) : null;
if (journal) {
  const auj = new Date();
  for (const [k, c] of Object.entries(calendrier)) {
    if (!c.mois?.length || !journal.series[k]) continue;
    // Dernier mois habituel dont le début remonte à plus de 60 jours.
    const attendus = [-1, 0].flatMap((d) => c.mois.map((m) => new Date(Date.UTC(auj.getUTCFullYear() + d, m - 1, 1))))
      .filter((x) => auj - x > 60 * 864e5).sort((x, y) => y - x);
    const attendu = attendus[0];
    const ed = journal.editions.find((e) => e.id === journal.courantes[k]);
    if (!attendu || !ed || Date.parse(ed.detectee_le) >= attendu.getTime() || Date.parse(journal.debut) > attendu.getTime()) continue;
    nouveautes.push(`**${journal.series[k]}** : publication habituellement attendue en ${MOIS[attendu.getUTCMonth()]} ${attendu.getUTCFullYear()}, aucune nouvelle édition repérée depuis le ${ed.detectee_le}. Vérifier la source (retard, changement d'adresse ou de format) et config/calendrier.json.`);
  }
} else ok.push('Calendrier : historique non trouvé à côté de meta.json, contrôle des publications attendues ignoré');

// Rapport
const lignes = [`# Vérification des sources — ${new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}`, ''];
if (meta) lignes.push(`Données publiées générées le ${new Date(meta.genere_le).toLocaleDateString('fr-FR')}.`, '');
lignes.push(`## Erreurs (${erreurs.length})`, ...(erreurs.length ? erreurs.map((e) => `- ${e}`) : ['Aucune.']), '');
lignes.push(`## À examiner (${nouveautes.length})`, ...(nouveautes.length ? nouveautes.map((e) => `- ${e}`) : ['Rien de nouveau.']), '');
lignes.push(`<details><summary>Contrôles réussis (${ok.length})</summary>`, '', ...ok.map((e) => `- ${e}`), '', '</details>', '',
  'Rappel : les éditions annuelles de l’Insee (Filosofi, populations de référence, Base Tous salariés, code officiel géographique) changent d’adresse à chaque millésime ; elles se mettent à jour à la main dans config/sources.json.');
console.log(lignes.join('\n'));
process.exit(erreurs.length ? 1 : nouveautes.length ? 2 : 0);
