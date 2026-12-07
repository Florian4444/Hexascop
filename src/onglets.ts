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
  liste.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[role=tab]');
    if (!b) return;
    actif = b.dataset.theme!;
    appliquer();
  });
  liste.addEventListener('keydown', (e) => {
    const k = presents.indexOf(actif);
    const n = e.key === 'ArrowRight' ? k + 1 : e.key === 'ArrowLeft' ? k - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? presents.length - 1 : null;
    if (n == null) return;
    e.preventDefault();
    actif = presents[(n + presents.length) % presents.length];
    appliquer(true);
  });
}
