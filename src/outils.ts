// Barre d'outils (indicateur, recherche, classements, méthode) et accès à l'outre-mer.
import { etat, type IndicateurId } from './etat';
import { optionsIndicateurs } from './indicateurs';
import { brancherRecherche } from './recherche';
import { renduMethode } from './methode';
import { $ } from './dom';
import { carte, depBbox } from './vue-carte';
import { majValeurs } from './maj';
import { ouvrirFiche, ouvrirTiroir } from './tiroir';
import { synchroniserUrl } from './adresse';

// ——— Barre d'outils : indicateur, recherche, classements, méthode ———
export function construireOutils() {
  const sel = $<HTMLSelectElement>('indicateur');
  sel.innerHTML = optionsIndicateurs(etat.indicateur);
  sel.addEventListener('change', () => { etat.indicateur = sel.value as IndicateurId; majValeurs(); synchroniserUrl(); });
  brancherRecherche($<HTMLInputElement>('recherche'), $('suggestions'), (i) => ouvrirFiche(i, true));
  $('btn-classements').addEventListener('click', () => ouvrirTiroir({ type: 'classements' }));
  const ouvrirMethode = () => { $('methode-contenu').innerHTML = renduMethode(); $<HTMLDialogElement>('methode').showModal(); };
  $('btn-methode').addEventListener('click', ouvrirMethode);
  $('lien-methode').addEventListener('click', ouvrirMethode);
  $('methode-fermer').addEventListener('click', () => $<HTMLDialogElement>('methode').close());
  $('methode').addEventListener('click', (e) => { if (e.target === e.currentTarget) $<HTMLDialogElement>('methode').close(); });
}

// ——— Outre-mer ———
export const OUTREMER: [string, string | null][] = [
  ['France métropolitaine', null],
  ['Guadeloupe', '971'],
  ['Martinique', '972'],
  ['Guyane', '973'],
  ['La Réunion', '974'],
  ['Mayotte', '976'],
];
export function construireOutremer() {
  const nav = $('outremer');
  // Boutons sur grand écran ; liste déroulante native sur mobile (cible tactile confortable, une seule ligne).
  nav.innerHTML = OUTREMER.map(([n], k) => `<button type="button" data-k="${k}">${n}</button>`).join('');
  document.querySelector('.outils-ligne')!.insertAdjacentHTML('beforeend', `<label class="visuel-masque" for="outremer-liste">Aller à</label>
    <select id="outremer-liste"><option value="" selected disabled>Outre-mer…</option>${OUTREMER.map(([n], k) => `<option value="${k}">${n}</option>`).join('')}</select>`);
  const aller = (k: number) => {
    const b = OUTREMER[k][1] ? depBbox.get(OUTREMER[k][1]!) : null;
    if (b) carte.cadrer(b); else carte.cadrerFrance();
  };
  nav.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button');
    if (b) aller(Number(b.dataset.k));
  });
  const liste = $<HTMLSelectElement>('outremer-liste');
  liste.addEventListener('change', () => { aller(Number(liste.value)); liste.selectedIndex = 0; });
}
