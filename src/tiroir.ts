// Tiroir latéral (ou du bas sur mobile) : fiche, comparateur, classements.
import { chargerGroupes, groupesPresents, loadDetail, TOUS_GROUPES, type DetailCommune } from './data';
import { etat, contexteFiche } from './etat';
import { brancherRecherche } from './recherche';
import { renduFiche } from './fiche';
import { activerOnglets } from './onglets';
import { renduComparateur } from './comparateur';
import { renduClassements, optionsClassement } from './classements';
import { renduTableau } from './tableau';
import { $ } from './dom';
import { carte, margesCarte, depBbox } from './vue-carte';
import { definirChezMoi } from './reglages';
import { synchroniserUrl } from './adresse';

// ——— Tiroir : fiche, comparateur, classements ———
export type ContenuTiroir = { type: 'fiche'; i: number } | { type: 'comparateur'; a: number | null; b: number | null } | { type: 'classements' } | { type: 'tableau' };
export let tiroir: ContenuTiroir | null = null;
let jetonFiche = 0;

/** Sur mobile, le tiroir s'ouvre à mi-hauteur (la commune reste visible au-dessus) et se déplie par sa poignée. */
let tiroirDeplie = false;
export function deplierTiroir(v: boolean) {
  tiroirDeplie = v;
  $('tiroir').classList.toggle('deplie', v);
  const p = $('tiroir-poignee');
  p.setAttribute('aria-expanded', String(v));
  p.querySelector('span')!.textContent = v ? 'Réduire le panneau' : 'Agrandir le panneau';
}

export function ouvrirTiroir(c: ContenuTiroir) {
  tiroir = c;
  const el = $('tiroir');
  el.hidden = false;
  el.className = `tiroir tiroir-${c.type}`;
  // Classements et comparateur se lisent mieux en grand ; la fiche s'ouvre à mi-hauteur.
  deplierTiroir(c.type !== 'fiche');
  document.body.classList.add('tiroir-ouvert');
  document.body.classList.toggle('tiroir-large', c.type === 'comparateur');
  $('infobulle').hidden = true;
  rafraichirTiroir(true);
  carte.map.setPadding(margesCarte());
  synchroniserUrl(true);
}

export function fermerTiroir() {
  tiroir = null;
  $('tiroir').hidden = true;
  document.body.classList.remove('tiroir-ouvert', 'tiroir-large');
  carte.setSelection([]);
  carte.map.setPadding(margesCarte());
  synchroniserUrl(true);
}

export function largeurTiroir() {
  const contenu = $('tiroir-contenu');
  return Math.max(280, Math.min(contenu.clientWidth || 360, 760));
}

export async function rafraichirTiroir(focus = false) {
  if (!tiroir || !etat.communes) return;
  const zone = $('tiroir-contenu');
  const scroll = zone.parentElement!.scrollTop;
  // Fiche, comparateur et classements lisent toutes les colonnes : on les charge à la première ouverture.
  if (!groupesPresents(etat.communes, TOUS_GROUPES)) {
    const t0 = tiroir;
    zone.innerHTML = '<p class="note" role="status">Chargement des données…</p>';
    try { await chargerGroupes(etat.communes, TOUS_GROUPES); } catch (e) {
      console.error(e);
      if (tiroir === t0) zone.innerHTML = '<p class="note" role="alert">Données indisponibles : le chargement a échoué. Vérifiez votre connexion puis rouvrez le panneau.</p>';
      return;
    }
    if (tiroir !== t0) return;
  }
  if (tiroir.type === 'fiche') {
    const i = tiroir.i;
    const jeton = ++jetonFiche;
    const dep = etat.communes.dep[i];
    zone.innerHTML = renduFiche(i, null, contexteFiche());
    activerOnglets(zone);
    const det = await loadDetail(dep).catch(() => null);
    if (jeton !== jetonFiche || !tiroir || tiroir.type !== 'fiche') return;
    zone.innerHTML = renduFiche(i, det?.[etat.communes.code[i]] ?? null, contexteFiche());
    activerOnglets(zone);
    carte.setSelection([etat.communes.code[i]]);
  } else if (tiroir.type === 'comparateur') {
    const t = tiroir;
    const c = etat.communes;
    const jeton = ++jetonFiche;
    const det = await Promise.all([t.a, t.b].map((i) => (i == null ? null
      : loadDetail(c.dep[i]).then((d) => d[c.code[i]] ?? null).catch(() => null)))) as [DetailCommune | null, DetailCommune | null];
    if (jeton !== jetonFiche || tiroir !== t) return;
    zone.innerHTML = renduComparateur(t.a, t.b, largeurTiroir(), det);
    brancherRecherche($<HTMLInputElement>('cmp-a'), $('cmp-a-liste'), (i) => { t.a = i; rafraichirTiroir(); synchroniserUrl(); });
    brancherRecherche($<HTMLInputElement>('cmp-b'), $('cmp-b-liste'), (i) => { t.b = i; rafraichirTiroir(); synchroniserUrl(); });
    carte.setSelection([t.a, t.b].filter((x): x is number => x != null).map((x) => etat.communes!.code[x]));
    if (focus && t.b == null) $<HTMLInputElement>('cmp-b').focus();
  } else if (tiroir.type === 'tableau') {
    zone.innerHTML = renduTableau();
    carte.setSelection([]);
  } else {
    zone.innerHTML = renduClassements();
    carte.setSelection([]);
  }
  zone.parentElement!.scrollTop = focus ? 0 : scroll;
  if (focus && !(tiroir.type === 'comparateur' && tiroir.b == null)) ($('tiroir-titre') as HTMLElement | null)?.focus({ preventScroll: true });
}

export function ouvrirFiche(i: number, voler: boolean) {
  const c = etat.communes!;
  ouvrirTiroir({ type: 'fiche', i });
  if (voler && c.x[i] != null && c.y[i] != null) carte.flyTo([c.x[i]!, c.y[i]!], 9.6);
}

export function brancherTiroir() {
  $('tiroir-fermer').addEventListener('click', fermerTiroir);
  // Poignée : un appui déplie ou réduit ; un glissé vers le haut déplie, vers le bas réduit puis ferme.
  const poignee = $('tiroir-poignee');
  let y0: number | null = null;
  poignee.addEventListener('pointerdown', (e) => { y0 = e.clientY; poignee.setPointerCapture(e.pointerId); });
  poignee.addEventListener('pointerup', (e) => {
    if (y0 == null) return;
    const dy = e.clientY - y0;
    y0 = null;
    if (Math.abs(dy) < 12) deplierTiroir(!tiroirDeplie);
    else if (dy < 0) deplierTiroir(true);
    else if (tiroirDeplie) deplierTiroir(false);
    else fermerTiroir();
  });
  poignee.addEventListener('pointercancel', () => { y0 = null; });
  poignee.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); deplierTiroir(!tiroirDeplie); } });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && tiroir && !$<HTMLDialogElement>('methode').open) fermerTiroir(); });
  const zone = $('tiroir-contenu');
  zone.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const action = (t.closest('[data-action]') as HTMLElement | null)?.dataset.action;
    const c = etat.communes!;
    if (tiroir?.type === 'fiche') {
      const i = tiroir.i;
      if (action === 'chezmoi') definirChezMoi(etat.chezMoi?.code === c.code[i] ? null : { code: c.code[i], nom: c.nom[i] });
      if (action === 'comparer') {
        const cm = etat.chezMoi ? etat.idx.get(etat.chezMoi.code) ?? null : null;
        ouvrirTiroir({ type: 'comparateur', a: cm != null && cm !== i ? cm : i, b: cm != null && cm !== i ? i : null });
      }
    } else if (tiroir?.type === 'comparateur') {
      if (action === 'inverser') { [tiroir.a, tiroir.b] = [tiroir.b, tiroir.a]; rafraichirTiroir(); synchroniserUrl(); }
    } else if (tiroir?.type === 'tableau') {
      const b = t.closest('button[data-i], button[data-dep]') as HTMLElement | null;
      if (b?.dataset.i) ouvrirFiche(Number(b.dataset.i), true);
      else if (b?.dataset.dep) {
        const e = depBbox.get(b.dataset.dep);
        if (e) carte.cadrer(e);
      }
    } else if (tiroir?.type === 'classements') {
      const li = t.closest('button[data-i]') as HTMLElement | null;
      if (li) { ouvrirFiche(Number(li.dataset.i), true); return; }
      const b = t.closest('[data-opt] button') as HTMLButtonElement | null;
      if (b) {
        const opt = (b.parentElement as HTMLElement).dataset.opt!;
        (optionsClassement as any)[opt] = opt === 'taille' ? Number(b.dataset.valeur) : b.dataset.valeur;
        rafraichirTiroir();
      }
    }
  });
  zone.addEventListener('change', (e) => {
    const t = e.target as HTMLInputElement | HTMLSelectElement;
    const opt = t.dataset.opt;
    if (!opt || tiroir?.type !== 'classements') return;
    (optionsClassement as any)[opt] = t instanceof HTMLInputElement && t.type === 'checkbox' ? t.checked : t.value;
    rafraichirTiroir();
  });
}
