// Tiroir latéral (ou du bas sur mobile) : fiche, comparateur, classements.
import { chargerGroupes, groupesPresents, loadDetail, TOUS_GROUPES, type DetailCommune } from './data';
import { etat, contexteFiche, detailCommune, esc, nomDep, type IndicateurId } from './etat';
import { similaires, CARACTERISTIQUES, MIN_COMMUNES } from './similaires';
import { INDICES, scoreCommune, rangEtFourchette, centilesVariable, poidsDe, choisirPoids, poidsParDefaut, poidsEnTexte, versionDesPoids, type IndiceId } from './indices';
import { TAILLES } from './classements';
import { CAT } from './scale';
import { majValeurs } from './maj';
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
import { evenement } from './mesure';
import { renduLieux, chargerHistorique } from './vue-lieux';
import { renduCatalogue, filtrerCatalogue, choisirCarte, choisirAvance } from './catalogue';
import { lieu, suivre, retirer, mesLieux, lieuxTries, MAX_LIEUX, type Role } from './lieux';

// ——— Communes similaires (onglet de la fiche, dans le tiroir seulement) ———
let rayonSimilaires = 0;
const RAYON = 50;
let voisines: number[] = [];
// ——— Indices synthétiques (onglet de la fiche) ———
type Portee = 'taille' | 'dep' | 'france';
let portee: Portee = 'taille';
const nfr = new Intl.NumberFormat('fr-FR');
const ordinal = (n: number) => `${nfr.format(n)}${n === 1 ? 'er' : 'e'}`;
/** Communes parmi lesquelles la commune i est classée. */
function groupePortee(i: number): { ids: number[]; lib: string } {
  const c = etat.communes!;
  const ids: number[] = [];
  if (portee === 'dep') { for (let j = 0; j < c.code.length; j++) if (c.dep[j] === c.dep[i]) ids.push(j); return { ids, lib: `communes du département (${nomDep(c.dep[i])})` }; }
  if (portee === 'france') return { ids: c.code.map((_, j) => j), lib: 'communes de France' };
  const p = c.pop[i];
  const k = p == null ? 0 : TAILLES.findIndex(([, a, b], n) => n > 0 && p >= a && p < b);
  if (k <= 0) return { ids: c.code.map((_, j) => j), lib: 'communes de France' };
  const [lib, a, b] = TAILLES[k];
  for (let j = 0; j < c.code.length; j++) { const q = c.pop[j]; if (q != null && q >= a && q < b) ids.push(j); }
  return { ids, lib: `communes de même taille (${lib.replace(/^Plus de/, 'plus de').replace(/^Moins de/, 'moins de')}${/hab\.$/.test(lib) ? '' : ' hab.'})` };
}
const cacheRangs = new Map<string, ReturnType<typeof rangEtFourchette>>();
function renduIndices(i: number): string {
  const c = etat.communes!;
  const g = groupePortee(i);
  const portees: [Portee, string][] = [['taille', 'Même taille'], ['dep', 'Département'], ['france', 'France']];
  const cartes = INDICES.map((ind) => {
    const sc = scoreCommune(c, ind.id, i);
    const cle = `${i}|${ind.id}|${portee}|${versionDesPoids()}`;
    if (!cacheRangs.has(cle)) cacheRangs.set(cle, sc.score == null ? null : rangEtFourchette(c, ind.id, i, g.ids));
    const r = cacheRangs.get(cle)!;
    const lignes = ind.variables.map((v) => {
      const p = centilesVariable(c, ind, v)[i];
      const w = poidsDe(ind.id, v.id);
      const txt = Number.isNaN(p) ? 'donnée indisponible' : ind.risque ? `plus exposée que ${Math.round(p)} % des communes` : `mieux placée que ${Math.round(p)} % des communes`;
      return `<tr class="${w ? '' : 'ignoree'}"><th scope="row">${esc(v.lib)}<span class="sous-val">${txt}</span></th>
        <td class="barre-c" aria-hidden="true">${Number.isNaN(p) ? '' : `<span style="width:${Math.max(1, p)}%"></span>`}</td>
        <td><label class="visuel-masque" for="poids-${ind.id}-${v.id}">Poids : ${esc(v.lib)}</label><select id="poids-${ind.id}-${v.id}" data-poids="${ind.id}.${v.id}">
          ${[[0, 'ignorée'], [1, '× 1'], [2, '× 2'], [3, '× 3']].map(([x, l]) => `<option value="${x}" ${x === w ? 'selected' : ''}>${l}</option>`).join('')}</select></td></tr>`;
    }).join('');
    return `<section class="bloc indice">
      <h3>${esc(ind.court)} <span class="score-indice">${sc.score == null ? 'indisponible' : `${Math.round(sc.score)}<small> / 100</small>`}</span></h3>
      <p class="note">${esc(ind.note)}</p>
      ${sc.score == null ? `<p class="note">Donnée indisponible : moins de 75 % du poids est renseigné${sc.manquantes.length ? ` (manque : ${sc.manquantes.map((x) => x.toLowerCase()).join(', ')})` : ''}.</p>`
        : `${sc.couverture < 1 ? `<p class="note partiel">Score partiel : ${sc.manquantes.map((x) => x.toLowerCase()).join(', ')} ${sc.manquantes.length > 1 ? 'manquent' : 'manque'}.</p>` : ''}
           ${r ? `<p class="rang"><b>${ordinal(r.rang)}</b> sur ${nfr.format(r.sur)} ${esc(g.lib)}${ind.risque ? ' (1er = le plus exposé)' : ''}. ${r.bas === r.haut ? 'Rang stable quand les poids varient de ±20 %.' : `Entre le ${ordinal(r.bas)} et le ${ordinal(r.haut)} rang quand les poids varient de ±20 %.`}</p>` : ''}`}
      <table class="contrib"><caption class="visuel-masque">Variables, position et poids : ${esc(ind.court)}</caption>
        <thead><tr><th scope="col">Variable</th><th scope="col">Position</th><th scope="col">Poids</th></tr></thead><tbody>${lignes}</tbody></table>
    </section>`;
  }).join('');
  return `<section class="bloc"><h3>Indices synthétiques</h3>
    <p class="note">Chaque variable devient un rang : « mieux placée que 72 % des communes ». Le score est la moyenne de ces rangs, avec les poids choisis ci-dessous${poidsEnTexte() ? ' (poids modifiés)' : ''}. Aucune valeur manquante n’est remplacée.</p>
    <div class="puces" role="group" aria-label="Rang calculé parmi">${portees.map(([k, l]) => `<button type="button" class="puce" data-action="portee" data-portee="${k}" aria-pressed="${portee === k}">${l}</button>`).join('')}</div>
    ${poidsEnTexte() ? '<div class="actions"><button type="button" class="bouton" data-action="poids-defaut">Rétablir les poids par défaut</button></div>' : ''}
  </section>${cartes}`;
}

/** Famille de la commune (typologie) : nom, traits et profil comparé à la France. */
function renduFamille(i: number): string {
  const c = etat.communes!;
  const t = etat.meta.typologie;
  const k = c.typ?.[i];
  if (!t) return '';
  if (k == null) return `<section class="bloc"><h3>Famille de communes</h3><p class="note">Donnée indisponible : moins de ${t.min_connues} des ${t.variables.length} caractéristiques sont connues pour cette commune.</p></section>`;
  const f = t.familles[k];
  const fmt = (id: string, v: number | null) => v == null ? 'donnée indisponible'
    : id === 'pop' ? `${nfr.format(Math.round(v))} hab.` : id === 'rev' ? euros(v) + ' /an' : id === 'pm' ? `${nfr.format(Math.round(v))} €/m²`
    : id === 'gar' ? `${nfr.format(Math.round(v * 10) / 10)} km` : id === 'ice' ? nfr.format(Math.round(v)) : id === 'apl' ? nfr.format(Math.round(v * 10) / 10)
    : id === 'jtc' ? `${nfr.format(Math.round(v))} j` : id === 'evp' ? `${v > 0 ? '+' : v < 0 ? '−' : ''}${nfr.format(Math.abs(Math.round(v * 100) / 100))} %/an` : `${nfr.format(Math.round(v * 10) / 10)} %`;
  return `<section class="bloc"><h3>Famille de communes</h3>
    <p class="famille-nom"><span class="pastille" style="background:${CAT[k % CAT.length]}"></span><b>${esc(f.nom)}</b></p>
    <p class="note">${nfr.format(f.effectif)} communes, ${nfr.format(Math.round(f.habitants / 1000) * 1000)} habitants. Profil type (médianes de la famille) comparé à l’ensemble des communes :</p>
    <table class="valeurs"><thead><tr><th scope="col">Caractéristique</th><th scope="col">Famille</th><th scope="col">Toutes</th></tr></thead><tbody>
      ${t.variables.map((v) => `<tr><th scope="row">${esc(v.lib.charAt(0).toUpperCase() + v.lib.slice(1))}</th><td>${fmt(v.id, f.medianes[v.id])}</td><td>${fmt(v.id, t.medianes_france[v.id])}</td></tr>`).join('')}
    </tbody></table>
    <p class="note">Familles calculées par regroupement statistique (k-moyennes) ; le nom résume la taille et les deux traits les plus marqués. Voir Méthode.</p></section>`;
}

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
  return `${renduFamille(i)}<section class="bloc"><h3>Communes qui lui ressemblent</h3>
    <p class="note">Les plus proches sur dix caractéristiques à poids égaux (${CARACTERISTIQUES.map((k) => k.court).join(', ')} ; détail dans Méthode). Entre parenthèses : reste à vivre comparé à ${esc(c.nom[i])}, avec vos réglages.</p>
    ${bascule}${liste}</section>`;
}
import { synchroniserUrl } from './adresse';

// ——— Tiroir : fiche, comparateur, classements ———
export type ContenuTiroir = { type: 'fiche'; i: number } | { type: 'comparateur'; liste: number[] } | { type: 'classements' } | { type: 'tableau' } | { type: 'trouver' } | { type: 'lieux' } | { type: 'catalogue' };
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
  evenement(c.type === 'comparateur' && c.liste.length >= 2 ? `comparaison/${c.liste.length}-communes` : `ouvert/${c.type}`);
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
    zone.innerHTML = renduFiche(i, null, contexteFiche(), extrasFiche(i));
    activerOnglets(zone);
    const det = await loadDetail(dep).catch(() => null);
    if (jeton !== jetonFiche || !tiroir || tiroir.type !== 'fiche') return;
    zone.innerHTML = renduFiche(i, det?.[etat.communes.code[i]] ?? null, contexteFiche(), extrasFiche(i));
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
      if (!t.liste.includes(i) && t.liste.length < MAX_COMPARES) { t.liste.push(i); if (t.liste.length >= 2) evenement(`comparaison/${t.liste.length}-communes`); }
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
  } else if (tiroir.type === 'catalogue') {
    zone.innerHTML = renduCatalogue();
    carte.setSelection([]);
  } else if (tiroir.type === 'lieux') {
    zone.innerHTML = renduLieux();
    const codes = mesLieux().map((l) => l.code).filter((x) => etat.idx.has(x));
    carte.setSelection(codes);
    // Changements repérés : chargés à la première ouverture, puis le panneau se redessine.
    chargerHistorique(mesLieux(), () => { if (tiroir?.type === 'lieux') zone.innerHTML = renduLieux(); });
  } else {
    zone.innerHTML = renduClassements();
    carte.setSelection([]);
  }
  zone.parentElement!.scrollTop = focus ? 0 : scroll;
  if (focus && !(tiroir.type === 'comparateur' && tiroir.liste.length < 2)) ($('tiroir-titre') as HTMLElement | null)?.focus({ preventScroll: true });
}

/** Copie le lien ou crée l'image de la fiche ou de la comparaison ouverte. */
function partager(t: { type: 'fiche'; i: number } | { type: 'comparateur'; liste: number[] }, action: string, format: 'portrait' | 'paysage') {
  const statut = $(t.type === 'fiche' ? 'fiche-partage-statut' : 'cmp-partage-statut');
  const quoi = t.type === 'fiche' ? 'fiche' : 'comparateur';
  if (action === 'copier-lien') {
    evenement(`partage/lien-${quoi}`);
    navigator.clipboard?.writeText(location.href).then(
      () => { statut.textContent = 'Lien copié.'; },
      () => { statut.textContent = `Copie impossible : ${location.href}`; });
    return;
  }
  statut.textContent = 'Image en préparation…';
  const c = etat.communes!;
  import('./partage').then(async (m) => {
    const blob = t.type === 'fiche' ? await m.imageCommune(t.i, format) : await m.imageComparaison(t.liste, format);
    const nom = t.type === 'fiche' ? c.nom[t.i] : `comparaison-${t.liste.map((i) => c.nom[i]).join('-')}`;
    const r = await m.partagerImage(blob, `${nom}-${format}`, t.type === 'fiche' ? `${c.nom[t.i]} sur Hexascop` : 'Comparaison Hexascop');
    if (r !== 'annule') evenement(`partage/image-${quoi}-${format}`);
    statut.textContent = r === 'partage' ? 'Image partagée.' : r === 'telecharge' ? 'Image téléchargée.' : '';
  }).catch((e) => { console.error(e); statut.textContent = 'Image impossible à créer sur cet appareil.'; });
}

/** Poids modifiés : la carte (si elle montre un indice), le panneau et l'adresse suivent. */
function apresPoids(focus: string) {
  if (INDICES.some((x) => x.id === etat.indicateur)) majValeurs();
  else rafraichirTiroir();
  synchroniserUrl();
  setTimeout(() => refocaliser(focus), 50);
}

/** Onglets propres au tiroir : indices synthétiques, famille et communes similaires. */
const extrasFiche = (i: number): [string, string, string][] => [['indices', 'Indices', renduIndices(i)], ['similaires', 'Similaires', renduSimilaires(i)]];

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
    // Partage (fiche et comparateur) : lien, ou image dessinée à la demande (module chargé au premier usage).
    if ((action === 'copier-lien' || action === 'image') && (tiroir?.type === 'fiche' || tiroir?.type === 'comparateur')) {
      partager(tiroir, action, (t.closest('[data-format]') as HTMLElement | null)?.dataset.format === 'paysage' ? 'paysage' : 'portrait');
      return;
    }
    if (tiroir?.type === 'fiche') {
      const i = tiroir.i;
      if (action === 'suivre') {
        if (lieu(c.code[i])) { retirer(c.code[i]); evenement('lieu/retire'); }
        else if (suivre(c.code[i], c.nom[i], 'coeur')) evenement('lieu/suivi');
        else { alert(`Mes lieux est plein (${MAX_LIEUX} communes) : retirez-en une avant d’en ajouter une autre.`); return; }
        rafraichirTiroir().then(() => refocaliser('[data-action="suivre"]'));
        return;
      }
      if (action === 'role') {
        const role = t.closest<HTMLElement>('[data-role]')!.dataset.role as Role;
        suivre(c.code[i], c.nom[i], role);
        evenement(`lieu/role-${role}`);
        rafraichirTiroir().then(() => refocaliser(`[data-role="${role}"]`));
        return;
      }
      if (action === 'comparer') {
        const cm = etat.chezMoi ? etat.idx.get(etat.chezMoi.code) ?? null : null;
        ouvrirTiroir({ type: 'comparateur', liste: cm != null && cm !== i ? [cm, i] : [i] });
      }
      if (action === 'portee') {
        portee = t.closest<HTMLElement>('[data-portee]')!.dataset.portee as Portee;
        rafraichirTiroir().then(() => refocaliser(`[data-portee="${portee}"]`));
        return;
      }
      if (action === 'poids-defaut') { poidsParDefaut(); apresPoids('#onglet-indices'); return; }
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
        evenement('export/comparateur');
        $('cmp-statut').textContent = 'Tableau téléchargé.';
      }
    } else if (tiroir?.type === 'catalogue') {
      // Une carte choisie : le panneau se ferme pour la montrer.
      const b = t.closest<HTMLElement>('button[data-carte], button[data-avance]');
      if (!b) return;
      fermerTiroir();
      (b.dataset.carte ? choisirCarte(b.dataset.carte as IndicateurId) : choisirAvance(b.dataset.avance as Parameters<typeof choisirAvance>[0])).catch((err) => console.error(err));
    } else if (tiroir?.type === 'lieux') {
      const li = t.closest<HTMLElement>('button[data-i]');
      if (li) { evenement('fiche-ouverte/mes-lieux'); ouvrirFiche(Number(li.dataset.i), true); return; }
      if (action === 'retirer-lieu') { retirer(t.closest<HTMLElement>('[data-code]')!.dataset.code!); evenement('lieu/retire'); rafraichirTiroir().then(() => $('tiroir-titre').focus()); return; }
      if (action === 'comparer-lieux') {
        const liste = lieuxTries().map((l) => etat.idx.get(l.code)).filter((x): x is number => x != null).slice(0, MAX_COMPARES);
        ouvrirTiroir({ type: 'comparateur', liste });
      }
    } else if (tiroir?.type === 'tableau') {
      const b = t.closest('button[data-i], button[data-dep], button[data-code]') as HTMLElement | null;
      if (b?.dataset.i) ouvrirFiche(Number(b.dataset.i), true);
      else if (b?.dataset.code) cadrerUnite(b.dataset.niveau as 'region' | 'epci' | 'hexagone', b.dataset.code);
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
        evenement('export/trouver');
        $('trouver-statut').textContent = 'Liste téléchargée.';
      }
    } else if (tiroir?.type === 'classements') {
      const li = t.closest('button[data-i]') as HTMLElement | null;
      if (li) { ouvrirFiche(Number(li.dataset.i), true); return; }
      if (action === 'plus') { optionsClassement.nombre += 100; rafraichirTiroir(); return; }
      if (action === 'export-csv') {
        const f = csvClassement();
        telecharger(f.nom, f.contenu);
        evenement('export/classements');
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
  zone.addEventListener('input', (e) => {
    const t = e.target as HTMLInputElement;
    if (tiroir?.type === 'catalogue' && t.id === 'cat-filtre') filtrerCatalogue(zone, t.value);
  });
  zone.addEventListener('change', (e) => {
    const t = e.target as HTMLInputElement | HTMLSelectElement;
    if (tiroir?.type === 'lieux' && t.dataset.roleCode) {
      const l = lieu(t.dataset.roleCode);
      if (l) { suivre(l.code, l.nom, t.value as Role); evenement(`lieu/role-${t.value}`); }
      rafraichirTiroir().then(() => refocaliser(`[data-role-code="${t.dataset.roleCode}"]`));
      return;
    }
    if (tiroir?.type === 'fiche' && t.dataset.poids) {
      const [ind, v] = t.dataset.poids.split('.');
      choisirPoids(ind as IndiceId, v, Number(t.value));
      apresPoids(`[data-poids="${t.dataset.poids}"]`);
      return;
    }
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
