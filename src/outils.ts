// Barre d'outils (indicateur, recherche, classements, méthode) et accès à l'outre-mer.
import { etat, assurerColonnes, type IndicateurId } from './etat';
import { chargerGroupes, TOUS_GROUPES } from './data';
import { optionsIndicateurs } from './indicateurs';
import { brancherRecherche } from './recherche';
import { renduMethode } from './methode';
import { $ } from './dom';
import { carte, depBbox } from './vue-carte';
import { majValeurs } from './maj';
import { ouvrirFiche, ouvrirTiroir } from './tiroir';
import { synchroniserUrl } from './adresse';
import { arreterLecture } from './legende';
import { evenement } from './mesure';

// ——— Barre d'outils : indicateur, recherche, classements, méthode ———
export function construireOutils() {
  const sel = $<HTMLSelectElement>('indicateur');
  sel.innerHTML = optionsIndicateurs(etat.indicateur);
  sel.addEventListener('change', async () => {
    // L'indicateur ne change qu'une fois ses colonnes arrivées (l'info-bulle les lit aussitôt).
    const v = sel.value as IndicateurId;
    // Le curseur temporel ne vaut que pour le prix d'achat ; un croisement avec l'indicateur lui-même n'a pas de sens.
    const croiser = etat.croiser === v ? null : etat.croiser;
    try { await assurerColonnes(v, etat.params.salaireMode, croiser, null); } catch (e) { console.error(e); sel.value = etat.indicateur; return; }
    if (sel.value !== v) return;
    arreterLecture();
    etat.annee = null;
    etat.croiser = croiser;
    etat.indicateur = v;
    evenement(`indicateur/${v}`);
    majValeurs();
    synchroniserUrl();
  });
  brancherRecherche($<HTMLInputElement>('recherche'), $('suggestions'), (i) => { evenement('fiche-ouverte/recherche'); ouvrirFiche(i, true); });
  $('btn-classements').addEventListener('click', () => ouvrirTiroir({ type: 'classements' }));
  $('btn-cartes').addEventListener('click', () => ouvrirTiroir({ type: 'catalogue' }));
  $('btn-tableau').addEventListener('click', () => ouvrirTiroir({ type: 'tableau' }));
  $('btn-trouver').addEventListener('click', () => ouvrirTiroir({ type: 'trouver' }));
  $('btn-lieux').addEventListener('click', () => ouvrirTiroir({ type: 'lieux' }));
  // Mobile : « Outils » déplie la grille des boutons ; un choix la replie. Les marges de la carte suivent la hauteur de l'en-tête.
  const bascule = $<HTMLButtonElement>('btn-outils');
  const deplier = (oui: boolean) => {
    if ((bascule.getAttribute('aria-expanded') === 'true') === oui) return;
    bascule.setAttribute('aria-expanded', String(oui));
    document.querySelector('.outils')!.classList.toggle('deplies', oui);
    window.dispatchEvent(new Event('resize'));
  };
  bascule.addEventListener('click', () => deplier(bascule.getAttribute('aria-expanded') !== 'true'));
  $('outils-boutons').addEventListener('click', (e) => { if ((e.target as HTMLElement).closest('button')) deplier(false); });
  $('outils-boutons').addEventListener('change', () => deplier(false));
  const ouvrirMethode = async () => {
    // La couverture de chaque source se calcule sur toutes les colonnes.
    if (etat.communes) await chargerGroupes(etat.communes, TOUS_GROUPES).catch((e) => console.error(e));
    evenement('ouvert/methode');
    $('methode-contenu').innerHTML = renduMethode();
    if (!$<HTMLDialogElement>('methode').open) $<HTMLDialogElement>('methode').showModal();
  };
  $('btn-methode').addEventListener('click', ouvrirMethode);
  $('lien-methode').addEventListener('click', ouvrirMethode);
  $('btn-methode-mobile').addEventListener('click', ouvrirMethode);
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
  $('outils-boutons').insertAdjacentHTML('beforeend', `<label class="visuel-masque" for="outremer-liste">Aller à</label>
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
