// Onglets thématiques de la fiche dans le tiroir de la carte (les pages communes affichent tous les thèmes).
// Thèmes lus sur les onglets présents (la fiche du tiroir ajoute « Similaires »).
let actif = 'logement';

/** Montre le thème actif, masque les autres et branche les onglets (clic, flèches, Début, Fin). */
export function activerOnglets(zone: HTMLElement) {
  const liste = zone.querySelector<HTMLElement>('.onglets');
  if (!liste) return;
  const boutons = [...liste.querySelectorAll<HTMLButtonElement>('[role=tab]')];
  const presents = boutons.map((b) => b.dataset.theme!).filter((id) => zone.querySelector(`#theme-${id}`));
  if (!presents.length) { liste.hidden = true; return; }
  if (!presents.includes(actif)) actif = presents[0];
  const appliquer = (focus = false) => {
    for (const b of boutons) {
      const id = b.dataset.theme!;
      b.hidden = !presents.includes(id);
      const oui = id === actif;
      b.setAttribute('aria-selected', String(oui));
      b.tabIndex = oui ? 0 : -1;
      if (oui && focus) b.focus();
    }
    for (const id of presents) {
      const p = zone.querySelector<HTMLElement>(`#theme-${id}`)!;
      p.setAttribute('role', 'tabpanel');
      p.setAttribute('aria-labelledby', `onglet-${id}`);
      p.hidden = id !== actif;
    }
  };
  appliquer();
  const ajuster = deuxLignes(liste);
  liste.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[role=tab]');
    if (!b) return;
    actif = b.dataset.theme!;
    appliquer();
    ajuster(); // l'onglet actif, en gras, est plus large
  });
  liste.addEventListener('keydown', (e) => {
    const k = presents.indexOf(actif);
    const n = e.key === 'ArrowRight' ? k + 1 : e.key === 'ArrowLeft' ? k - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? presents.length - 1 : null;
    if (n == null) return;
    e.preventDefault();
    actif = presents[(n + presents.length) % presents.length];
    appliquer(true);
    ajuster();
  });
}

/** Nombre de lignes occupées par les onglets visibles. */
const lignes = (liste: HTMLElement) =>
  new Set([...liste.querySelectorAll<HTMLElement>('[role=tab]')].filter((b) => !b.hidden).map((b) => b.offsetTop)).size;

/**
 * Les rubriques tiennent sur deux lignes : la largeur du texte varie d'un système à l'autre (rendu des polices),
 * on resserre donc d'un cran tant qu'il en faut une troisième ; recalculé si la largeur du panneau change.
 */
function deuxLignes(liste: HTMLElement): () => void {
  const ajuster = () => {
    liste.classList.remove('serre-1', 'serre-2', 'serre-3');
    for (let k = 1; k <= 3 && lignes(liste) > 2; k++) {
      liste.classList.remove(`serre-${k - 1}`);
      liste.classList.add(`serre-${k}`);
    }
  };
  ajuster();
  // Police web arrivée après coup : largeurs du texte changées.
  document.fonts?.ready.then(() => { if (liste.isConnected) ajuster(); });
  let largeur = liste.clientWidth;
  new ResizeObserver(() => { if (liste.isConnected && liste.clientWidth !== largeur) { largeur = liste.clientWidth; ajuster(); } }).observe(liste);
  return ajuster;
}
