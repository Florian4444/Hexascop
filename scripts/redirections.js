// Transforme le site compilé (dist) en site de redirection vers la nouvelle adresse : chaque page HTML devient
// une page qui renvoie aussitôt vers la même page à la nouvelle adresse (paramètres conservés), avec son adresse
// canonique pour les moteurs de recherche. Les réglages du visiteur, gardés dans le stockage local de l'ancienne
// adresse, voyagent dans le lien après « # » (jamais envoyé aux serveurs) ; src/reprise.ts les range à l'arrivée.
// Les autres fichiers (données, scripts, images, sitemap) sont retirés : l'ancienne adresse ne sert plus rien d'autre.
// Usage : node scripts/redirections.js <dist> <nouvelle adresse, ex. https://hexascop.fr> [ancien chemin de base, /Hexascop/ par défaut]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** Clés du stockage local transmises à la nouvelle adresse (mêmes clés que CLES_REPRISES dans src/reprise.ts). */
export const CLES_TRANSMISES = ['ccvi-params', 'ccvi-travail', 'ccvi-chezmoi', 'hx-lieux', 'hx-mesure-refusee', 'hx-premiere-visite', 'hx-derniere-visite', 'hx-retours-envoyes'];

/** Adresse normalisée : https://domaine/ (avec barre finale). Refuse ce qui n'est pas une adresse https. */
export function normaliserAdresse(adresse) {
  const u = new URL(/^https?:\/\//.test(adresse) ? adresse : `https://${adresse}`);
  if (u.protocol !== 'https:' || u.search || u.hash) throw new Error(`Adresse invalide : ${adresse} (attendu : https://domaine)`);
  return `${u.origin}${u.pathname.replace(/\/?$/, '/')}`;
}

const attr = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/**
 * Page de redirection. `chemin` : chemin de la page relatif à la base ('' pour l'accueil, 'commune/x/'),
 * null pour la page 404 (la cible est alors calculée depuis l'adresse demandée).
 */
export function pageRedirection(nouvelle, base, chemin) {
  const cible = `${nouvelle}${chemin ?? ''}`;
  // Même calcul pour toutes les pages : chemin demandé sous l'ancienne base, paramètres, réglages dans le fragment.
  const js = `(function(){var b=${JSON.stringify(base)},n=${JSON.stringify(nouvelle)},K=${JSON.stringify(CLES_TRANSMISES)},`
    + `p=location.pathname,h=location.hash,d={},m=0;p=p.indexOf(b)===0?p.slice(b.length):"";`
    + `try{for(var i=0;i<K.length;i++){var v=localStorage.getItem(K[i]);if(v!==null){d[K[i]]=v;m=1}}}catch(e){}`
    + `if(!h&&m)h="#reprise="+encodeURIComponent(JSON.stringify(d));location.replace(n+p+location.search+h)})();`;
  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<title>Hexascop a changé d’adresse</title>
${chemin == null ? '<meta name="robots" content="noindex">' : `<link rel="canonical" href="${attr(cible)}">`}
<script>${js}</script>
<meta http-equiv="refresh" content="0; url=${attr(cible)}">
</head>
<body>
<p>Hexascop a changé d’adresse : <a href="${attr(cible)}">${attr(cible)}</a></p>
</body>
</html>
`;
}

/** Remplace le contenu de `dist` par les pages de redirection. Renvoie le nombre de pages écrites. */
export function ecrireRedirections(dist, nouvelleAdresse, base = '/Hexascop/') {
  const nouvelle = normaliserAdresse(nouvelleAdresse);
  const b = base.replace(/^\/?/, '/').replace(/\/?$/, '/');
  let n = 0;
  for (const e of fs.readdirSync(dist, { recursive: true, withFileTypes: true })) {
    if (!e.isFile()) continue;
    const f = path.join(e.parentPath ?? e.path, e.name);
    const rel = path.relative(dist, f).split(path.sep).join('/');
    if (rel === '404.html') continue;
    if (!rel.endsWith('.html')) { fs.rmSync(f); continue; }
    const chemin = rel === 'index.html' ? '' : rel.endsWith('/index.html') ? rel.slice(0, -'index.html'.length) : rel;
    fs.writeFileSync(f, pageRedirection(nouvelle, b, chemin));
    n++;
  }
  fs.writeFileSync(path.join(dist, '404.html'), pageRedirection(nouvelle, b, null));
  // Dossiers vidés (données, scripts) : retirés.
  const dossiers = fs.readdirSync(dist, { recursive: true, withFileTypes: true }).filter((x) => x.isDirectory())
    .map((e) => path.join(e.parentPath ?? e.path, e.name)).sort((a, b) => b.length - a.length);
  for (const d of dossiers) if (fs.readdirSync(d).length === 0) fs.rmdirSync(d);
  return n + 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [dist, adresse, base] = process.argv.slice(2);
  if (!dist || !adresse) {
    console.error('Usage : node scripts/redirections.js <dist> <nouvelle adresse> [ancien chemin de base]');
    process.exit(1);
  }
  const n = ecrireRedirections(dist, adresse, base);
  console.log(`${n} pages de redirection vers ${normaliserAdresse(adresse)} écrites dans ${dist}.`);
}
