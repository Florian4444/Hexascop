// Légende de la carte.
import { classesLegende, BORNES, SEQ } from './scale';
import { eurosSigne, entier } from './format';
import { etat, esc } from './etat';
import { INDICATEURS, bornesIndicateur } from './indicateurs';
import { $ } from './dom';
import { carte, choisirNiveau } from './vue-carte';
import { majValeurs } from './maj';
import { synchroniserUrl } from './adresse';

const NOMS_NIVEAU = { region: 'région', departement: 'département', epci: 'intercommunalité', commune: 'commune' } as const;
/** Choix du niveau de la carte. */
const choixNiveau = () => `<label class="niveau-choix">Carte par <select id="niveau">
  ${([['auto', 'département, puis commune au zoom'], ['region', 'région'], ['departement', 'département'], ['epci', 'intercommunalité']] as const)
    .map(([v, l]) => `<option value="${v}" ${etat.niveau === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`;
import { effectifs, classeChoisie, choisirClasse, filtreActif, nbRetenues, filtres } from './filtres';
import { majEstompe, majFiltres } from './maj';
import { ouvrirTiroir } from './tiroir';

/** Histogramme cliquable : une colonne par classe de couleur, hauteur = nombre de communes retenues. */
function histogramme(couleurs: string[], libelles: string[], seq: boolean): string {
  if (effectifs.length !== couleurs.length) {
    return `<div class="barre${seq ? ' seq' : ''}" role="img" aria-label="Échelle de couleur en ${couleurs.length} classes">${couleurs.map((c) => `<span style="background:${c}"></span>`).join('')}</div>`;
  }
  const max = Math.max(1, ...effectifs);
  return `<div class="histo${classeChoisie != null ? ' choix' : ''}" role="group" aria-label="Nombre de communes par classe de couleur. Choisir une classe ne montre qu’elle sur la carte." style="--n:${couleurs.length}">${couleurs.map((c, k) => {
    const n = effectifs[k];
    return `<button type="button" class="classe" data-classe="${k}" aria-pressed="${classeChoisie === k}" title="${libelles[k]} : ${entier(n)} commune${n > 1 ? 's' : ''}" aria-label="${libelles[k]} : ${entier(n)} commune${n > 1 ? 's' : ''}"><span class="b" style="height:${n ? Math.max(6, (100 * n) / max) : 0}%;background:${c}"></span><span class="c" style="background:${c}"></span></button>`;
  }).join('')}</div>`;
}

/** Rappel de la sélection en cours (classe choisie, critères de recherche) avec de quoi l'effacer. */
function selection(libelles: string[]): string {
  const l: string[] = [];
  if (classeChoisie != null) l.push(`<p>Seule la classe « ${libelles[classeChoisie]} » est montrée (${entier(effectifs[classeChoisie])} communes). <button type="button" class="lien" data-action="toutes-classes">Toutes les classes</button></p>`);
  if (filtreActif()) l.push(`<p>Trouver ma commune : <b>${entier(nbRetenues)}</b> commune${nbRetenues > 1 ? 's' : ''} retenue${nbRetenues > 1 ? 's' : ''}. <button type="button" class="lien" data-action="voir-filtre">Modifier</button> · <button type="button" class="lien" data-action="effacer-filtre">Effacer</button></p>`);
  return l.length ? `<div class="selection">${l.join('')}</div>` : '';
}

/** Met en évidence, dans l'histogramme, la classe de la commune survolée. */
export function marquerClasse(k: number | null) {
  document.querySelectorAll('#legende .classe.survol').forEach((b) => b.classList.remove('survol'));
  if (k != null && k >= 0) document.querySelector(`#legende .classe[data-classe="${k}"]`)?.classList.add('survol');
}


// ——— Légende ———
export function majLegende() {
  const niveau = NOMS_NIVEAU[carte.map ? carte.niveauAffiche : 'departement'];
  const moyenne = niveau === 'commune' ? '' : ' (moyennes pondérées par la population)';
  const refTxt = `<div class="ref"><p>Référence : <b>${esc(etat.reference.libelle)}</b>, reste à vivre ${eurosSigne(etat.reference.rav)}.</p></div>`;
  if (etat.indicateur !== 'rav') {
    const ind = INDICATEURS[etat.indicateur];
    const b = bornesIndicateur(etat.indicateur);
    const signe = (v: number) => (v > 0 && ind.signe ? '+' : v < 0 ? '−' : '');
    const court = (v: number) => (ind.unite === '€' ? `${entier(v / 1000)}\u00a0k`
      : `${signe(v)}${ind.pas < 1 ? new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 }).format(Math.abs(v)) : entier(Math.abs(v))}`);
    const n = b.length + 1;
    const lib = (v: number) => ind.fmt(v);
    const libelles = Array.from({ length: n }, (_, k) => (k === 0 ? `moins de ${lib(b[0])}` : k === n - 1 ? `${lib(b[k - 1])} et plus` : `de ${lib(b[k - 1])} à ${lib(b[k])}`));
    $('legende').innerHTML = `
      <h2>Couleur : ${esc(ind.libelle())}</h2>
      ${histogramme(SEQ.slice(0, n), libelles, true)}
      <div class="graduations seq">${b.map((v) => `<span>${court(v)}</span>`).join('')}</div>
      <div class="poles"><span>Moins de ${court(b[0])}${ind.unite === '€' ? '€' : ` ${b[0] < 2 && /^[a-zéèû]+s$/.test(ind.unite) ? ind.unite.slice(0, -1) : ind.unite}`}</span><span>${court(b[b.length - 1])}${ind.unite === '€' ? '€' : ''} et plus</span></div>
      <div class="leg-detail">${choixNiveau()}</div>
      <p class="pied leg-detail"><span class="indispo"></span>Donnée indisponible · classes par septiles des communes · vue par ${niveau}${moyenne}${etat.indicateur === 'salaire' ? '<br>Commune non publiée (secret statistique) : moyenne de son intercommunalité.' : ''}${ind.dvf ? '<br>Alsace-Moselle et Mayotte : non couvertes par les ventes DVF.' : ''}</p>
      ${selection(libelles)}
      ${boutonLegende()}`;
    return;
  }
  const cl = classesLegende();
  const e = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${entier(Math.abs(v))}\u00a0€`;
  const libelles = cl.map(({ de, a }) => (de === -Infinity || de == null ? `écart inférieur à ${e(a!)}`
    : a === Infinity || a == null ? `écart de ${e(de)} et plus` : `écart de ${e(de)} à ${e(a)}`));
  const pied = `${choixNiveau()}<p class="pied"><span class="indispo"></span>Donnée indisponible · vue par ${niveau}${moyenne}</p>`;
  $('legende').innerHTML = `
    <h2>Couleur : écart de reste à vivre avec ${etat.chezMoi ? 'chez moi' : 'la référence'}</h2>
    ${histogramme(cl.map((c) => c.couleur), libelles, false)}
    <div class="graduations"><span>−${BORNES[4]} €</span><span>−${BORNES[2]}</span><span>±${BORNES[0]}</span><span>+${BORNES[2]}</span><span>+${BORNES[4]} €</span></div>
    <div class="poles"><span>◀ Plus cher${etat.chezMoi ? ' que chez moi' : ''}</span><span>Moins cher ▶</span></div>
    <div class="leg-detail">${pied}${refTxt}</div>
    ${selection(libelles)}
    ${boutonLegende()}`;
}

// Sur mobile, la légende se replie : titre, barre de couleurs et pôles restent visibles, le détail se déplie.
let legendeOuverte = false;
export const boutonLegende = () =>
  `<button type="button" class="legende-bascule" id="legende-bascule" aria-expanded="${legendeOuverte}" aria-controls="legende">${legendeOuverte ? 'Moins de détails' : 'Référence et détails'}</button>`;
export function brancherLegende() {
  $('legende').addEventListener('change', (e) => {
    const s = e.target as HTMLSelectElement;
    if (s.id !== 'niveau') return;
    choisirNiveau(s.value as typeof etat.niveau, () => {
      majValeurs();
      synchroniserUrl();
      document.getElementById('niveau')?.focus();
    }).catch((err) => { console.error(err); s.value = etat.niveau; });
  });
  $('legende').addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const cl = t.closest<HTMLElement>('[data-classe]');
    if (cl) {
      const k = Number(cl.dataset.classe);
      choisirClasse(classeChoisie === k ? null : k);
      majEstompe();
      document.querySelector<HTMLElement>(`#legende [data-classe="${k}"]`)?.focus();
      return;
    }
    const action = t.closest<HTMLElement>('[data-action]')?.dataset.action;
    if (action === 'toutes-classes') { choisirClasse(null); majEstompe(); $('legende').focus(); return; }
    if (action === 'voir-filtre') { ouvrirTiroir({ type: 'trouver' }); return; }
    if (action === 'effacer-filtre') {
      Object.assign(filtres, { seuils: {}, taille: 0, region: '', dep: '' });
      majFiltres();
      $('legende').focus();
      return;
    }
    if (!t.closest('#legende-bascule')) return;
    legendeOuverte = !legendeOuverte;
    $('legende').classList.toggle('ouverte', legendeOuverte);
    majLegende();
  });
}
