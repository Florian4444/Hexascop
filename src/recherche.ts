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

// ——— Codes postaux et adresses : service de géocodage de la Géoplateforme (IGN, Base adresse nationale) ———
const GEOCODAGE = 'https://data.geopf.fr/geocodage/search';
export interface Suggestion { i: number; detail?: string }
/** Saisie à confier au géocodage : un code postal, ou une adresse (chiffres et lettres mêlés). */
export function typeDistant(q: string): 'postal' | 'adresse' | null {
  const t = q.trim();
  if (/^\d{5}$/.test(t)) return 'postal';
  // Une adresse : un numéro et au moins deux mots (« 8 bd du Port Amiens ») ; « Lyon 3 » reste une recherche de nom.
  if (/\d/.test(t) && (t.match(/\p{L}{2,}/gu) ?? []).length >= 2) return 'adresse';
  return null;
}
/** Communes trouvées par le géocodage (code Insee → indice), sans doublon. */
export async function geocoder(q: string, type: 'postal' | 'adresse', signal: AbortSignal): Promise<Suggestion[]> {
  const u = new URL(GEOCODAGE);
  u.searchParams.set('q', q.trim());
  u.searchParams.set('limit', type === 'postal' ? '30' : '6');
  if (type === 'postal') u.searchParams.set('type', 'municipality');
  const r = await fetch(u, { signal });
  if (!r.ok) throw new Error(`géocodage : ${r.status}`);
  const j = await r.json() as { features: { properties: { citycode: string; label: string; postcode?: string; type: string } }[] };
  const vus = new Set<number>();
  const out: Suggestion[] = [];
  for (const f of j.features) {
    const p = f.properties;
    const i = etat.idx.get(p.citycode);
    if (i == null || vus.has(i)) continue;
    vus.add(i);
    out.push({ i, detail: type === 'postal' ? `code postal ${p.postcode ?? q.trim()}` : p.label });
  }
  const c = etat.communes!;
  if (type === 'postal') out.sort((a, b) => (c.pop[b.i] ?? 0) - (c.pop[a.i] ?? 0));
  return out;
}

/** Relie un champ texte à une liste de suggestions. */
export function brancherRecherche(input: HTMLInputElement, liste: HTMLElement, onChoix: (i: number) => void) {
  let res: Suggestion[] = [];
  let actif = -1;
  // Géocodage : une requête à la fois, lancée après une courte pause de frappe.
  let attente = 0;
  let requete: AbortController | null = null;
  let etatDistant: '' | 'cours' | 'erreur' = '';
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
    const pied = etatDistant === 'cours' ? `<li class="vide">Recherche ${typeDistant(input.value) === 'postal' ? 'du code postal' : 'de l’adresse'}…</li>`
      : etatDistant === 'erreur' ? '<li class="vide">Recherche par code postal ou adresse indisponible pour le moment</li>' : '';
    if (!res.length) {
      liste.innerHTML = input.value.trim() ? pied || `<li class="vide">Aucune commune trouvée</li>` : '';
      liste.hidden = !input.value.trim();
      return;
    }
    liste.innerHTML = res.map(({ i, detail }, k) => `<li role="option" id="${id}-${k}" data-k="${k}" aria-selected="${k === actif}">
      <span class="nom">${esc(c.nom[i])}</span><span class="info">${detail ? `${esc(detail)} · ` : ''}${esc(nomDep(c.dep[i]))}${detail ? '' : ` · ${c.pop[i] != null ? `${entier(c.pop[i])} hab.` : c.code[i]}`}</span></li>`).join('') + pied;
    liste.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    if (actif >= 0) input.setAttribute('aria-activedescendant', `${id}-${actif}`);
    else input.removeAttribute('aria-activedescendant');
  };
  const choisir = (i: number) => { fermer(); input.value = etat.communes!.nom[i]; input.blur(); onChoix(i); };

  const distant = (q: string) => {
    clearTimeout(attente);
    requete?.abort();
    const type = typeDistant(q);
    etatDistant = type && etat.communes ? 'cours' : '';
    if (!etatDistant || !type) return;
    attente = window.setTimeout(() => {
      requete = new AbortController();
      geocoder(q, type, requete.signal).then((r) => {
        if (input.value !== q) return;
        etatDistant = '';
        // Communes du géocodage d'abord, puis celles trouvées par leur nom ou leur code Insee.
        const vus = new Set(r.map((x) => x.i));
        res = [...r, ...res.filter((x) => !vus.has(x.i))].slice(0, 10);
        actif = res.length ? 0 : -1;
        peindre();
      }, (e) => {
        if ((e as Error).name === 'AbortError' || input.value !== q) return;
        console.warn(e);
        etatDistant = 'erreur';
        peindre();
      });
    }, 250);
  };

  input.addEventListener('input', () => {
    res = chercher(input.value).map((i) => ({ i }));
    actif = res.length ? 0 : -1;
    distant(input.value);
    peindre();
  });
  input.addEventListener('focus', () => { if (input.value) input.select(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!res.length) return;
      e.preventDefault();
      actif = (actif + (e.key === 'ArrowDown' ? 1 : -1) + res.length) % res.length;
      peindre();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (actif >= 0 && res[actif] != null) choisir(res[actif].i);
    } else if (e.key === 'Escape') { fermer(); }
  });
  liste.addEventListener('mousedown', (e) => e.preventDefault());
  liste.addEventListener('click', (e) => {
    const li = (e.target as HTMLElement).closest('li[data-k]') as HTMLElement | null;
    if (li && res[Number(li.dataset.k)]) choisir(res[Number(li.dataset.k)].i);
  });
  input.addEventListener('blur', () => setTimeout(fermer, 120));
}
