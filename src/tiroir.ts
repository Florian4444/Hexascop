// Tiroir latéral (ou du bas sur mobile) : fiche, comparateur, classements.
import { chargerGroupes, groupesPresents, loadDetail, TOUS_GROUPES, type DetailCommune } from './data';
import { etat, contexteFiche, detailCommune, esc, nomDep } from './etat';
import { similaires, CARACTERISTIQUES, MIN_COMMUNES } from './similaires';
import { euros, eurosSigne, entier } from './format';
import { ravs } from './vue-carte';
import { brancherRecherche } from './recherche';
import { renduFiche } from './fiche';
import { activerOnglets } from './onglets';
import { renduComparateur, csvComparateur, MAX_COMPARES } from './comparateur';
import { telecharger } from './export';
import { renduClassements, optionsClassement, csvClassement } from './classements';
import { renduTableau } from './tableau';
import { renduTrouver, csvTrouver, optionsTrouver } from './trouver';
import { filtres } from './filtres';
import { majFiltres } from './maj';
import { $ } from './dom';
import { carte, margesCarte, depBbox, cadrerUnite } from './vue-carte';

// ——— Communes similaires (onglet de la fiche, dans le tiroir seulement) ———
let rayonSimilaires = 0;
const RAYON = 50;
let voisines: number[] = [];
function renduSimilaires(i: number): string {
  const c = etat.communes!;
  const v = similaires(c, i, { rayon: rayonSimilaires, nombre: 10 });
  voisines = v?.map((x) => x.i) ?? [];
  const nn = (x: number) => (Number.isNaN(x) ? null : x);
  const r0 = nn(ravs[i]);
  const bascule = `<div class="puces" role="group" aria-label="Où chercher">
    <button type="button" class="puce" data-action="sim-rayon" data-rayon="0" aria-pressed="${rayonSimilaires === 0}">Partout en France</button>
    <button type="button" class="puce" data-action="sim-rayon" data-rayon="${RAYON}" aria-pressed="${rayonSimilaires === RAYON}">À moins de ${RAYON} km</button>
  </div>`;
  const liste = v == null ? `<p class="note">Donnée indisponible : moins de ${MIN_COMMUNES} des ${CARACTERISTIQUES.length} caractéristiques sont connues pour cette commune.</p>`
    : !v.length ? `<p class="note">Aucune commune comparable à moins de ${RAYON} km.</p>`
    : `<ol class="similaires">${v.map(({ i: j, km }) => {
      const r = nn(ravs[j]);
      const d = detailCommune(j);
      return `<li><button type="button" class="lien" data-i="${j}">${esc(c.nom[j])}</button>
        <span class="sous-val">${esc(nomDep(c.dep[j]))}${km != null ? ` · ${entier(Math.round(km))} km` : ''} · ${c.pop[j] != null ? `${entier(c.pop[j])} hab.` : 'population indisponible'}</span>
        <span class="sim-val">Reste à vivre ${euros(r)}${r != null && r0 != null ? ` <span class="sous-val">(${eurosSigne(r - r0)})</span>` : ''} · loyer ${euros(d.loyer)}</span></li>`;
    }).join('')}</ol>
    <div class="actions"><button type="button" class="bouton" data-action="sim-comparer">Comparer avec les 3 premières</button></div>`;
  return `<section class="bloc"><h3>Communes qui lui ressemblent</h3>
    <p class="note">Les plus proches sur dix caractéristiques à poids égaux (${CARACTERISTIQUES.map((k) => k.court).join(', ')} ; détail dans Méthode). Entre parenthèses : reste à vivre comparé à ${esc(c.nom[i])}, avec vos réglages.</p>
    ${bascule}${liste}</section>`;
}
import { definirChezMoi } from './reglages';
import { synchroniserUrl } from './adresse';

// ——— Tiroir : fiche, comparateur, classements ———
export type ContenuTiroir = { type: 'fiche'; i: number } | { type: 'comparateur'; liste: number[] } | { type: 'classements' } | { type: 'tableau' } | { type: 'trouver' };
export let tiroir: ContenuTiroir | null = null;
let jetonFiche = 0;
let detailsCompares: (DetailCommune | null)[] = [];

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
    zone.innerHTML = renduFiche(i, null, contexteFiche(), renduSimilaires(i));
    activerOnglets(zone);
    const det = await loadDetail(dep).catch(() => null);
    if (jeton !== jetonFiche || !tiroir || tiroir.type !== 'fiche') return;
    zone.innerHTML = renduFiche(i, det?.[etat.communes.code[i]] ?? null, contexteFiche(), renduSimilaires(i));
    activerOnglets(zone);
    carte.setSelection([etat.communes.code[i]]);
  } else if (tiroir.type === 'comparateur') {
    const t = tiroir;
    const c = etat.communes;
    const jeton = ++jetonFiche;
    const det = await Promise.all(t.liste.map((i) => loadDetail(c.dep[i]).then((d) => d[c.code[i]] ?? null).catch(() => null)));
    if (jeton !== jetonFiche || tiroir !== t) return;
    detailsCompares = det;
    zone.innerHTML = renduComparateur(t.liste, largeurTiroir(), det);
    const ajout = document.getElementById('cmp-ajout') as HTMLInputElement | null;
    if (ajout) brancherRecherche(ajout, $('cmp-ajout-liste'), (i) => {
      if (!t.liste.includes(i) && t.liste.length < MAX_COMPARES) t.liste.push(i);
      rafraichirTiroir().then(() => (t.liste.length < MAX_COMPARES ? document.getElementById('cmp-ajout') : $('tiroir-titre'))?.focus());
      synchroniserUrl();
    });
    carte.setSelection(t.liste.map((x) => c.code[x]));
    if (focus && t.liste.length < 2) ajout?.focus();
  } else if (tiroir.type === 'tableau') {
    zone.innerHTML = renduTableau();
    carte.setSelection([]);
  } else if (tiroir.type === 'trouver') {
    zone.innerHTML = renduTrouver();
    carte.setSelection([]);
  } else {
    zone.innerHTML = renduClassements();
    carte.setSelection([]);
  }
  zone.parentElement!.scrollTop = focus ? 0 : scroll;
  if (focus && !(tiroir.type === 'comparateur' && tiroir.liste.length < 2)) ($('tiroir-titre') as HTMLElement | null)?.focus({ preventScroll: true });
}

/** Après un nouveau rendu du panneau, rend le focus au contrôle équivalent. */
function refocaliser(sel: string) {
  requestAnimationFrame(() => document.querySelector<HTMLElement>(`#tiroir-contenu ${sel}`)?.focus());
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
        ouvrirTiroir({ type: 'comparateur', liste: cm != null && cm !== i ? [cm, i] : [i] });
      }
      if (action === 'sim-comparer') ouvrirTiroir({ type: 'comparateur', liste: [i, ...voisines.slice(0, MAX_COMPARES - 1)] });
      if (action === 'sim-rayon') {
        rayonSimilaires = Number(t.closest<HTMLElement>('[data-rayon]')!.dataset.rayon);
        rafraichirTiroir().then(() => refocaliser(`[data-rayon="${rayonSimilaires}"]`));
        return;
      }
      const li = t.closest<HTMLElement>('#theme-similaires button[data-i]');
      if (li) ouvrirFiche(Number(li.dataset.i), true);
    } else if (tiroir?.type === 'comparateur') {
      const t = tiroir;
      const k = Number((e.target as HTMLElement).closest<HTMLElement>('[data-k]')?.dataset.k);
      if (action === 'retirer') {
        t.liste.splice(k, 1);
        rafraichirTiroir().then(() => $('tiroir-titre').focus());
        synchroniserUrl();
      } else if (action === 'reference') {
        t.liste.unshift(...t.liste.splice(k, 1));
        rafraichirTiroir().then(() => $('tiroir-titre').focus());
        synchroniserUrl();
      } else if (action === 'export-csv') {
        const f = csvComparateur(t.liste, detailsCompares);
        telecharger(f.nom, f.contenu);
        $('cmp-statut').textContent = 'Tableau téléchargé.';
      } else if (action === 'copier-lien') {
        navigator.clipboard?.writeText(location.href).then(
          () => { $('cmp-statut').textContent = 'Lien copié.'; },
          () => { $('cmp-statut').textContent = `Copie impossible : ${location.href}`; });
      }
    } else if (tiroir?.type === 'tableau') {
      const b = t.closest('button[data-i], button[data-dep], button[data-code]') as HTMLElement | null;
      if (b?.dataset.i) ouvrirFiche(Number(b.dataset.i), true);
      else if (b?.dataset.code) cadrerUnite(b.dataset.niveau as 'region' | 'epci', b.dataset.code);
      else if (b?.dataset.dep) {
        const e = depBbox.get(b.dataset.dep);
        if (e) carte.cadrer(e);
      }
    } else if (tiroir?.type === 'trouver') {
      const li = t.closest('button[data-i]') as HTMLElement | null;
      if (li) { ouvrirFiche(Number(li.dataset.i), true); return; }
      const ta = t.closest<HTMLElement>('[data-taille]');
      if (ta) { filtres.taille = Number(ta.dataset.taille); optionsTrouver.nombre = 30; majFiltres(); refocaliser(`[data-taille="${ta.dataset.taille}"]`); return; }
      if (action === 'plus') { optionsTrouver.nombre += 100; rafraichirTiroir(); return; }
      if (action === 'effacer') {
        Object.assign(filtres, { seuils: {}, taille: 0, region: '', dep: '' });
        majFiltres();
        refocaliser('#tiroir-titre');
        return;
      }
      if (action === 'export-csv') {
        const f = csvTrouver();
        telecharger(f.nom, f.contenu);
        $('trouver-statut').textContent = 'Liste téléchargée.';
      }
    } else if (tiroir?.type === 'classements') {
      const li = t.closest('button[data-i]') as HTMLElement | null;
      if (li) { ouvrirFiche(Number(li.dataset.i), true); return; }
      if (action === 'plus') { optionsClassement.nombre += 100; rafraichirTiroir(); return; }
      if (action === 'export-csv') {
        const f = csvClassement();
        telecharger(f.nom, f.contenu);
        $('cls-statut').textContent = 'Liste téléchargée.';
        return;
      }
      const b = t.closest('[data-opt] button') as HTMLButtonElement | null;
      if (b) {
        const opt = (b.parentElement as HTMLElement).dataset.opt!;
        (optionsClassement as any)[opt] = opt === 'taille' ? Number(b.dataset.valeur) : b.dataset.valeur;
        optionsClassement.nombre = 30;
        rafraichirTiroir();
      }
    }
  });
  zone.addEventListener('change', (e) => {
    const t = e.target as HTMLInputElement | HTMLSelectElement;
    if (tiroir?.type === 'trouver') {
      const crit = t.dataset.critere, z = t.dataset.zone as 'region' | 'dep' | undefined;
      if (crit) { if (t.value) filtres.seuils[crit] = Number(t.value); else delete filtres.seuils[crit]; }
      else if (z) {
        filtres[z] = t.value;
        if (z === 'dep' && t.value) filtres.region = etat.depByCode.get(t.value)?.reg ?? '';
        if (z === 'region' && filtres.dep && etat.depByCode.get(filtres.dep)?.reg !== filtres.region) filtres.dep = '';
      } else return;
      optionsTrouver.nombre = 30;
      majFiltres();
      refocaliser(crit ? `[data-critere="${crit}"]` : `[data-zone="${z}"]`);
      return;
    }
    const opt = t.dataset.opt;
    if (!opt || tiroir?.type !== 'classements') return;
    const o = optionsClassement;
    (o as any)[opt] = t instanceof HTMLInputElement && t.type === 'checkbox' ? t.checked : t.value;
    // Un département choisi fixe sa région ; une autre région efface le département.
    if (opt === 'dep' && o.dep) o.region = etat.depByCode.get(o.dep)?.reg ?? '';
    if (opt === 'region' && o.dep && etat.depByCode.get(o.dep)?.reg !== o.region) o.dep = '';
    o.nombre = 30;
    rafraichirTiroir().then(() => (document.querySelector(`#tiroir-contenu [data-opt="${opt}"]`) as HTMLElement | null)?.focus());
  });
}
