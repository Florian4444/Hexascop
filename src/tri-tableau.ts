// Tableaux triables au clavier et à la souris : chaque en-tête de colonne devient un bouton.
// Les valeurs numériques sont lues dans data-v ; une cellule sans valeur reste en bas, quel que soit le sens.
for (const table of document.querySelectorAll<HTMLTableElement>('table[data-triable]')) {
  const ths = [...table.tHead!.rows[0].cells];
  const corps = table.tBodies[0];
  const annonce = document.createElement('p');
  annonce.className = 'visuel-masque';
  annonce.setAttribute('role', 'status');
  table.after(annonce);
  ths.forEach((th, col) => {
    const bouton = document.createElement('button');
    bouton.type = 'button';
    bouton.append(...th.childNodes);
    th.append(bouton);
    if (!th.hasAttribute('aria-sort')) th.setAttribute('aria-sort', 'none');
    bouton.addEventListener('click', () => {
      const sens = th.getAttribute('aria-sort') === 'descending' ? 'ascending' : th.getAttribute('aria-sort') === 'ascending' ? 'descending' : col === 0 ? 'ascending' : 'descending';
      for (const t of ths) t.setAttribute('aria-sort', 'none');
      th.setAttribute('aria-sort', sens);
      const k = sens === 'ascending' ? 1 : -1;
      const val = (tr: HTMLTableRowElement) => tr.cells[col].dataset.v;
      const lignes = [...corps.rows].sort((a, b) => {
        const va = val(a), vb = val(b);
        if (col === 0) return k * a.cells[0].textContent!.localeCompare(b.cells[0].textContent!, 'fr');
        if (va == null || va === '') return vb == null || vb === '' ? 0 : 1;
        if (vb == null || vb === '') return -1;
        return k * (Number(va) - Number(vb));
      });
      corps.append(...lignes);
      annonce.textContent = `Tableau trié par ${bouton.textContent!.trim()}, ordre ${sens === 'ascending' ? 'croissant' : 'décroissant'}.`;
    });
  });
}
