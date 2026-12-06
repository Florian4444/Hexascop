// Recherche de commune avec autocomplétion accessible (combobox ARIA).
import { etat, esc, nomDep } from './etat';
import { entier } from './format';

const norm = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[-'’]/g, ' ').replace(/\bst\b/g, 'saint').replace(/\bste\b/g, 'sainte').replace(/\s+/g, ' ').trim();

let index: string[] | null = null;
export function construireIndex() {
  if (!index && etat.communes) index = etat.communes.nom.map(norm);
  return index;
}

/** Résultats triés : nom qui commence par la saisie, puis mot qui commence par la saisie ; population décroissante. */
export function chercher(q: string, max = 8): number[] {
  const idx = construireIndex();
  const c = etat.communes;
  if (!idx || !c) return [];
  const t = norm(q);
  if (!t) return [];
  if (/^\d[\dab]{4}$/i.test(t)) { const i = etat.idx.get(t.toUpperCase()); return i != null ? [i] : []; }
  const debut: number[] = [], mot: number[] = [];
  for (let i = 0; i < idx.length; i++) {
    const n = idx[i];
    if (n.startsWith(t)) debut.push(i);
    else if (n.includes(' ' + t)) mot.push(i);
  }
  const parPop = (a: number, b: number) => (c.pop[b] ?? 0) - (c.pop[a] ?? 0);
  return [...debut.sort(parPop), ...mot.sort(parPop)].slice(0, max);
}

/** Relie un champ texte à une liste de suggestions. */
export function brancherRecherche(input: HTMLInputElement, liste: HTMLElement, onChoix: (i: number) => void) {
  let res: number[] = [];
  let actif = -1;
  const id = liste.id;
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-controls', id);
  input.setAttribute('aria-expanded', 'false');
  liste.setAttribute('role', 'listbox');

  const fermer = () => { liste.hidden = true; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); actif = -1; };
  const peindre = () => {
    const c = etat.communes;
    if (!c) { liste.innerHTML = `<li class="vide">Chargement des communes…</li>`; liste.hidden = false; return; }
    if (!res.length) {
      liste.innerHTML = input.value.trim() ? `<li class="vide">Aucune commune trouvée</li>` : '';
      liste.hidden = !input.value.trim();
      return;
    }
    liste.innerHTML = res.map((i, k) => `<li role="option" id="${id}-${k}" data-i="${i}" aria-selected="${k === actif}">
      <span class="nom">${esc(c.nom[i])}</span><span class="info">${esc(nomDep(c.dep[i]))} · ${c.pop[i] != null ? `${entier(c.pop[i])} hab.` : c.code[i]}</span></li>`).join('');
    liste.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    if (actif >= 0) input.setAttribute('aria-activedescendant', `${id}-${actif}`);
    else input.removeAttribute('aria-activedescendant');
  };
  const choisir = (i: number) => { fermer(); input.value = etat.communes!.nom[i]; input.blur(); onChoix(i); };

  input.addEventListener('input', () => { res = chercher(input.value); actif = res.length ? 0 : -1; peindre(); });
  input.addEventListener('focus', () => { if (input.value) input.select(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!res.length) return;
      e.preventDefault();
      actif = (actif + (e.key === 'ArrowDown' ? 1 : -1) + res.length) % res.length;
      peindre();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (actif >= 0 && res[actif] != null) choisir(res[actif]);
    } else if (e.key === 'Escape') { fermer(); }
  });
  liste.addEventListener('mousedown', (e) => e.preventDefault());
  liste.addEventListener('click', (e) => {
    const li = (e.target as HTMLElement).closest('li[data-i]') as HTMLElement | null;
    if (li) choisir(Number(li.dataset.i));
  });
  input.addEventListener('blur', () => setTimeout(fermer, 120));
}
