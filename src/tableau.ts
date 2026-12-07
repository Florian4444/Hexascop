// Vue tableau de la carte : les mêmes valeurs en texte, pour la lecture d'écran, le clavier ou l'impression.
// Vue d'ensemble : les départements ; carte zoomée sur les communes : les communes à l'écran.
import { etat, esc, nomDep } from './etat';
import { INDICATEURS } from './indicateurs';
import { SEUIL_ZOOM_COMMUNES } from './map';
import { carte, agregats, encodage } from './vue-carte';
import { entier } from './format';
import { racine } from './commun';

const MAX_COMMUNES = 300;

export function renduTableau(): string {
  const ind = INDICATEURS[etat.indicateur];
  const ind2 = encodage().ind2;
  const c = etat.communes!;
  const enCommunes = etat.niveau === 'auto' && carte.zoom >= SEUIL_ZOOM_COMMUNES - 0.4;
  const agrege = etat.niveau === 'region' || etat.niveau === 'epci' || etat.niveau === 'hexagone' ? etat.niveau : null;
  let lignes: { nom: string; info: string; pop: number | null; v: number | null; v2?: number | null; attr: string }[];
  let titre: string, note: string;
  if (agrege) {
    const toutes = [...agregats[agrege]].sort((a, b) => b[1].pop - a[1].pop);
    const garde = agrege !== 'region' ? toutes.slice(0, MAX_COMMUNES) : toutes;
    lignes = garde.map(([code, a]) => ({ nom: a.nom, info: '', pop: a.pop, v: etat.indicateur === 'rav' ? a.rav : a.v, v2: a.v2, attr: `data-niveau="${agrege}" data-code="${code}"` }));
    titre = agrege === 'region' ? 'Régions' : agrege === 'hexagone' ? 'Hexagones' : 'Intercommunalités';
    const unites = agrege === 'hexagone' ? 'hexagones' : 'intercommunalités';
    note = `Moyennes ${agrege === 'region' ? 'des départements' : 'des communes'} pondérées par la population${agrege !== 'region' && toutes.length > MAX_COMMUNES ? ` ; les ${MAX_COMMUNES} ${unites} les plus peuplés sur ${entier(toutes.length)}`.replace('peuplés', agrege === 'hexagone' ? 'peuplés' : 'peuplées') : ''}. Choisir une ligne la centre sur la carte.`;
  } else if (enCommunes) {
    const [w, s, e, n] = carte.zoneUtile();
    const dedans = [];
    for (let i = 0; i < c.code.length; i++) {
      const x = c.x[i], y = c.y[i];
      if (x != null && y != null && x >= w && x <= e && y >= s && y <= n) dedans.push(i);
    }
    dedans.sort((a, b) => (c.pop[b] ?? 0) - (c.pop[a] ?? 0));
    const garde = dedans.slice(0, MAX_COMMUNES);
    lignes = garde.map((i) => ({ nom: c.nom[i], info: nomDep(c.dep[i]), pop: c.pop[i], v: ind.commune(i), v2: ind2?.commune(i), attr: `data-i="${i}"` }));
    titre = 'Communes à l’écran';
    note = `${entier(dedans.length)} communes dans la zone affichée${dedans.length > MAX_COMMUNES ? `, les ${MAX_COMMUNES} plus peuplées listées` : ''}. Déplacez ou zoomez la carte pour changer la liste. Choisir une commune ouvre sa fiche.`;
  } else {
    lignes = etat.deps.map((d) => ({ nom: `${d.nom} (${d.code})`, info: '', pop: d.pop, v: ind.departement(d.code), v2: ind2?.departement(d.code), attr: `data-dep="${d.code}"` }));
    titre = 'Départements';
    note = 'Valeurs départementales (moyennes pondérées par la population). Zoomez la carte pour lister les communes à l’écran. Choisir un département le centre sur la carte.';
  }
  return `<header class="fiche-tete"><p class="surtitre">Vue tableau</p><h2 id="tiroir-titre" tabindex="-1">${titre}</h2></header>
  <p class="note">${esc(ind.libelle())}${ind2 ? `, croisé avec : ${esc(ind2.libelle())}` : ''}, avec vos réglages. ${note}</p>
  <table class="valeurs tableau-carte">
    <caption class="visuel-masque">${titre} : ${esc(ind.libelle())}${ind2 ? ` et ${esc(ind2.court)}` : ''}</caption>
    <thead><tr><th scope="col">${agrege === 'region' ? 'Région' : agrege === 'epci' ? 'Intercommunalité' : agrege === 'hexagone' ? 'Hexagone' : enCommunes ? 'Commune' : 'Département'}</th><th scope="col">Habitants</th><th scope="col">${esc(ind.court)}</th>${ind2 ? `<th scope="col">${esc(ind2.court)}</th>` : ''}</tr></thead>
    <tbody>${lignes.map((l) => `<tr><th scope="row"><button type="button" class="lien" ${l.attr}>${esc(l.nom)}</button>${l.info ? `<span class="sous-val">${esc(l.info)}</span>` : ''}</th><td>${entier(l.pop)}</td><td>${ind.fmt(l.v)}</td>${ind2 ? `<td>${ind2.fmt(l.v2 ?? null)}</td>` : ''}</tr>`).join('')}</tbody>
  </table>
  <p class="note">Version texte complète, sans carte : <a href="${racine()}departements/">pages départements et communes</a>.</p>`;
}

