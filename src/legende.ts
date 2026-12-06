// Légende de la carte.
import { SEUIL_ZOOM_COMMUNES } from './map';
import { classesLegende, BORNES, SEQ } from './scale';
import { eurosSigne, entier } from './format';
import { etat, esc } from './etat';
import { INDICATEURS, bornesIndicateur } from './indicateurs';
import { $ } from './dom';
import { carte } from './vue-carte';

// ——— Légende ———
export function majLegende() {
  const zoomCommunes = carte.zoom >= SEUIL_ZOOM_COMMUNES;
  const niveau = zoomCommunes ? 'commune' : 'département';
  const refTxt = `<div class="ref"><p>Référence : <b>${esc(etat.reference.libelle)}</b>, reste à vivre ${eurosSigne(etat.reference.rav)}.</p></div>`;
  if (etat.indicateur !== 'rav') {
    const ind = INDICATEURS[etat.indicateur];
    const b = bornesIndicateur(etat.indicateur);
    const signe = (v: number) => (v > 0 && ind.signe ? '+' : v < 0 ? '−' : '');
    const court = (v: number) => (ind.unite === '€' ? `${entier(v / 1000)}\u00a0k`
      : `${signe(v)}${ind.pas < 1 ? new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 }).format(Math.abs(v)) : entier(Math.abs(v))}`);
    $('legende').innerHTML = `
      <h2>Couleur : ${esc(ind.libelle())}</h2>
      <div class="barre seq" role="img" aria-label="Échelle de couleur séquentielle en ${SEQ.length} classes">${SEQ.map((c) => `<span style="background:${c}"></span>`).join('')}</div>
      <div class="graduations seq">${b.map((v) => `<span>${court(v)}</span>`).join('')}</div>
      <div class="poles"><span>Moins de ${court(b[0])}${ind.unite === '€' ? '€' : ` ${b[0] < 2 && /^[a-zéèû]+s$/.test(ind.unite) ? ind.unite.slice(0, -1) : ind.unite}`}</span><span>${court(b[b.length - 1])}${ind.unite === '€' ? '€' : ''} et plus</span></div>
      <p class="pied leg-detail"><span class="indispo"></span>Donnée indisponible · classes par septiles des communes · vue par ${niveau}${etat.indicateur === 'salaire' ? '<br>Commune non publiée (secret statistique) : moyenne de son intercommunalité.' : ''}${ind.dvf ? '<br>Alsace-Moselle et Mayotte : non couvertes par les ventes DVF.' : ''}</p>
      ${boutonLegende()}`;
    return;
  }
  const cl = classesLegende();
  const pied = `<p class="pied"><span class="indispo"></span>Donnée indisponible · vue par ${niveau}</p>`;
  $('legende').innerHTML = `
    <h2>Couleur : écart de reste à vivre avec ${etat.chezMoi ? 'chez moi' : 'la référence'}</h2>
    <div class="barre" role="img" aria-label="Échelle de couleur divergente, de l’orange (plus cher) au bleu (moins cher)">${cl.map((c) => `<span style="background:${c.couleur}"></span>`).join('')}</div>
    <div class="graduations"><span>−${BORNES[4]} €</span><span>−${BORNES[2]}</span><span>±${BORNES[0]}</span><span>+${BORNES[2]}</span><span>+${BORNES[4]} €</span></div>
    <div class="poles"><span>◀ Plus cher${etat.chezMoi ? ' que chez moi' : ''}</span><span>Moins cher ▶</span></div>
    <div class="leg-detail">${pied}${refTxt}</div>
    ${boutonLegende()}`;
}

// Sur mobile, la légende se replie : titre, barre de couleurs et pôles restent visibles, le détail se déplie.
let legendeOuverte = false;
export const boutonLegende = () =>
  `<button type="button" class="legende-bascule" id="legende-bascule" aria-expanded="${legendeOuverte}" aria-controls="legende">${legendeOuverte ? 'Moins de détails' : 'Référence et détails'}</button>`;
export function brancherLegende() {
  $('legende').addEventListener('click', (e) => {
    if (!(e.target as HTMLElement).closest('#legende-bascule')) return;
    legendeOuverte = !legendeOuverte;
    $('legende').classList.toggle('ouverte', legendeOuverte);
    majLegende();
  });
}
