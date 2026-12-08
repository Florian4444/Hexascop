// Légende de la carte.
import { classesLegende, BORNES, SEQ, BIV, CAT } from './scale';
import { eurosSigne, entier } from './format';
import { etat, esc, assurerColonnes, type IndicateurId } from './etat';
import { INDICATEURS, bornesIndicateur, anneesDvf, rangAnnee, optionsIndicateurs, type Indicateur } from './indicateurs';
import { $ } from './dom';
import { carte, choisirNiveau, irisDisponible } from './vue-carte';
import { majValeurs } from './maj';
import { synchroniserUrl } from './adresse';

const NOMS_NIVEAU = { region: 'région', departement: 'département', epci: 'intercommunalité', hexagone: 'hexagone', commune: 'commune', iris: 'quartier IRIS' } as const;
/** Choix du niveau de la carte. */
const choixNiveau = () => `<label class="niveau-choix">Carte par <select id="niveau">
  ${([['auto', 'département, puis commune au zoom'], ['region', 'région'], ['departement', 'département'], ['epci', 'intercommunalité'], ['hexagone', 'hexagones de même surface']] as const)
    .map(([v, l]) => `<option value="${v}" ${etat.niveau === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`;
import { effectifs, classeChoisie, choisirClasse, filtreActif, nbRetenues, filtres, bornesBiv, croisement } from './filtres';
import { majEstompe, majFiltres } from './maj';
import { ouvrirTiroir } from './tiroir';
import { choisirTravail } from './travail';

/** Histogramme cliquable : une colonne par classe de couleur, hauteur = nombre de communes retenues. */
function histogramme(couleurs: string[], libelles: string[], seq: boolean): string {
  if (effectifs.length !== couleurs.length) {
    return `<div class="barre${seq ? ' seq' : ''}" role="img" aria-label="Échelle de couleur en ${couleurs.length} classes">${couleurs.map((c) => `<span style="background:${c}"></span>`).join('')}</div>`;
  }
  const max = Math.max(1, ...effectifs);
  return `<div class="histo${classeChoisie != null ? ' choix' : ''}" role="group" aria-label="Nombre de communes par classe de couleur. Choisir une classe ne montre qu’elle sur la carte." style="--n:${couleurs.length}">${couleurs.map((c, k) => {
    const n = effectifs[k];
    return `<button type="button" class="classe" data-classe="${k}" aria-pressed="${classeChoisie === k}" title="${libelles[k]} : ${entier(n)} commune${n > 1 ? 's' : ''}" aria-label="${libelles[k]} : ${entier(n)} commune${n > 1 ? 's' : ''}"><span class="b" style="height:${n ? Math.max(6, (100 * n) / max) : 0}%;background:${c}"></span><span class="c" style="background:${c}"></span></button>`;
  }).join('')}</div>`;
}

/** Rappel de la sélection en cours (classe choisie, critères de recherche) avec de quoi l'effacer. */
function selection(libelles: string[]): string {
  const l: string[] = [];
  if (classeChoisie != null) l.push(`<p>Seule la classe « ${libelles[classeChoisie]} » est montrée (${entier(effectifs[classeChoisie])} communes). <button type="button" class="lien" data-action="toutes-classes">Toutes les classes</button></p>`);
  if (filtreActif()) l.push(`<p>Trouver ma commune : <b>${entier(nbRetenues)}</b> commune${nbRetenues > 1 ? 's' : ''} retenue${nbRetenues > 1 ? 's' : ''}. <button type="button" class="lien" data-action="voir-filtre">Modifier</button> · <button type="button" class="lien" data-action="effacer-filtre">Effacer</button></p>`);
  return l.length ? `<div class="selection">${l.join('')}</div>` : '';
}

// ——— Carte bivariée ———
/** « Croiser avec » : second indicateur de la carte (terciles × terciles). */
const choixCroiser = () => `<label class="niveau-choix">Croiser avec <select id="croiser">
  <option value="" ${etat.croiser ? '' : 'selected'}>aucun indicateur</option>
  ${optionsIndicateurs(etat.croiser ?? ('' as IndicateurId), ['famille']).replace(new RegExp(`<option value="${etat.indicateur}"[^<]*</option>`), '')}</select></label>`;

const NIV = ['bas', 'moyen', 'élevé'];
/** Libellé d'un tercile : « moins de 1 200 €/m² », « de … à … », « … et plus ». */
const plage = (ind: Indicateur, t: [number, number], k: number) => (k === 0 ? `moins de ${ind.fmt(t[0])}` : k === 1 ? `de ${ind.fmt(t[0])} à ${ind.fmt(t[1])}` : `${ind.fmt(t[1])} et plus`);
/** Libellés des 9 classes bivariées (indice 3 × tercile principal + tercile croisé). */
function libellesBiv(ind: Indicateur, ind2: Indicateur): string[] {
  const b = bornesBiv!;
  return BIV.map((_, k) => `${ind.court} ${NIV[Math.floor(k / 3)]} (${plage(ind, b.a, Math.floor(k / 3))}), ${ind2.court.toLowerCase()} ${NIV[k % 3]} (${plage(ind2, b.b, k % 3)})`);
}
/** Grille 3 × 3 cliquable : indicateur principal vers le haut, indicateur croisé vers la droite ; effectif dans chaque case. */
function grilleBiv(ind: Indicateur, ind2: Indicateur, libelles: string[]): string {
  const cases: string[] = [];
  for (let a = 2; a >= 0; a--) for (let b = 0; b < 3; b++) {
    const k = 3 * a + b, n = effectifs[k] ?? 0;
    const lib = `${libelles[k]} : ${entier(n)} commune${n > 1 ? 's' : ''}`;
    cases.push(`<button type="button" class="classe case${k === 8 ? ' fonce' : ''}" data-classe="${k}" aria-pressed="${classeChoisie === k}" title="${esc(lib)}" aria-label="${esc(lib)}" style="background:${BIV[k]}">${entier(n)}</button>`);
  }
  return `<div class="biv${classeChoisie != null ? ' choix' : ''}">
    <span class="biv-y" aria-hidden="true">↑ ${esc(ind.court)}</span>
    <div class="biv-grille" role="group" aria-label="Nombre de communes par croisement de terciles. Choisir une case ne montre qu’elle sur la carte.">${cases.join('')}</div>
    <span class="biv-x" aria-hidden="true">${esc(ind2.court)} →</span>
  </div>`;
}

// ——— Curseur temporel (prix d'achat au m²) ———
let lecture = 0;
function curseurAnnees(): string {
  const ans = anneesDvf();
  if (etat.indicateur !== 'achat' || !ans.length) return '';
  const recent = etat.meta.sources.achat.annees as number[];
  const k = rangAnnee();
  return `<div class="annees" role="group" aria-labelledby="annees-titre">
    <span id="annees-titre" class="annees-titre">Année des ventes</span>
    <div class="annees-boutons">
      <button type="button" class="jouer" data-action="jouer" aria-label="${lecture ? 'Arrêter le défilement' : `Faire défiler les années ${ans[0]} à ${ans[ans.length - 1]}`}">${lecture ? '❚❚' : '▶'}</button>
      ${ans.map((a) => `<button type="button" data-annee="${a}" aria-pressed="${k >= 0 && etat.annee === a}">${a}</button>`).join('')}
      <button type="button" data-annee="" aria-pressed="${k < 0}" title="Médiane des ventes ${recent.join(' et ')} réunies">${recent[0]}-${String(recent[recent.length - 1]).slice(2)}</button>
    </div>
  </div>`;
}
/** Choisit l'année (null : période récente) une fois les séries chargées. */
async function choisirAnnee(a: number | null, focus = true) {
  try { await assurerColonnes('achat', etat.params.salaireMode, etat.croiser, a); } catch (e) { console.error(e); return; }
  etat.annee = a;
  majValeurs();
  synchroniserUrl();
  if (focus) document.querySelector<HTMLElement>(`#legende [data-annee="${a ?? ''}"]`)?.focus();
}
/** Arrête le défilement des années. */
/** Précisions de légende des indicateurs du cadre de vie (sans valeur = gris). */
const NOTES_VIE: Partial<Record<string, string>> = {
  particules: 'Pollution de fond modélisée, hors abords des grands axes ; Hexagone seulement.',
  dioxyde: 'Pollution de fond modélisée, hors abords des grands axes ; Hexagone seulement.',
  temperature: 'Hexagone seulement.', gel: 'Hexagone seulement.',
  cambriolages: 'Gris : peu de faits enregistrés, non diffusés (secret statistique).',
  violences: 'Gris : peu de faits enregistrés, non diffusés (secret statistique).',
  dpe: 'Gris : moins de 30 diagnostics. Seuls les logements diagnostiqués (vente, location) sont comptés.',
  prixeau: 'Eau potable seule ; l’assainissement figure dans la fiche.',
};
export function arreterLecture() {
  if (!lecture) return;
  clearInterval(lecture);
  lecture = 0;
}
function basculerLecture() {
  if (lecture) { arreterLecture(); majLegende(); document.querySelector<HTMLElement>('#legende .jouer')?.focus(); return; }
  const ans = anneesDvf();
  let k = rangAnnee();
  if (k < 0 || k >= ans.length - 1) k = -1;
  const pas = () => {
    k++;
    if (k >= ans.length - 1) arreterLecture();
    choisirAnnee(ans[k], false).then(() => document.querySelector<HTMLElement>('#legende .jouer')?.focus());
  };
  lecture = window.setInterval(pas, 1400);
  pas();
}

/** Met en évidence, dans l'histogramme, la classe de la commune survolée. */
export function marquerClasse(k: number | null) {
  document.querySelectorAll('#legende .classe.survol').forEach((b) => b.classList.remove('survol'));
  if (k != null && k >= 0) document.querySelector(`#legende .classe[data-classe="${k}"]`)?.classList.add('survol');
}


// ——— Légende ———
export function majLegende() {
  const niveau = NOMS_NIVEAU[carte.map ? carte.niveauAffiche : 'departement'];
  const moyenne = niveau === 'commune' ? '' : ' (moyennes pondérées par la population)';
  const refTxt = `<div class="ref"><p>Référence : <b>${esc(etat.reference.libelle)}</b>, reste à vivre ${eurosSigne(etat.reference.rav)}.</p></div>`;
  if (INDICATEURS[etat.indicateur].categoriel) {
    const fam = etat.meta.typologie?.familles ?? [];
    const libelles = fam.map((f) => f.nom);
    $('legende').innerHTML = `
      <h2>Couleur : famille de communes</h2>
      <div class="familles${classeChoisie != null ? ' choix' : ''}" role="group" aria-label="Familles de communes. Choisir une famille ne montre qu’elle sur la carte.">
        ${fam.map((f, k) => { const n = effectifs[k] ?? 0; return `<button type="button" class="classe famille" data-classe="${k}" aria-pressed="${classeChoisie === k}">
          <span class="pastille" style="background:${CAT[k % CAT.length]}"></span><span class="nom">${esc(f.nom)}</span><span class="n">${entier(n)}</span></button>`; }).join('')}
      </div>
      <div class="leg-detail">${choixNiveau()}</div>
      <p class="pied leg-detail"><span class="indispo"></span>Donnée indisponible (trop de caractéristiques manquantes) · familles calculées par regroupement statistique sur ${etat.meta.typologie?.variables.length ?? ''} caractéristiques (Méthode) · nombre de communes par famille${niveau === 'commune' ? '' : ` · vue par ${niveau} : famille la plus répandue (en nombre de communes)`}</p>
      ${selection(libelles)}
      ${boutonLegende()}`;
    return;
  }
  const ind2 = bornesBiv ? croisement() : null;
  if (ind2) {
    const ind = INDICATEURS[etat.indicateur];
    const libelles = libellesBiv(ind, ind2);
    const b = bornesBiv!;
    $('legende').innerHTML = `
      <h2>Couleur : ${esc(ind.court)} croisé avec ${esc(ind2.court.toLowerCase())}</h2>
      ${curseurAnnees()}
      ${grilleBiv(ind, ind2, libelles)}
      <div class="leg-detail">
        <dl class="biv-seuils"><dt>${esc(ind.court)}</dt><dd>${[0, 1, 2].map((k) => plage(ind, b.a, k)).join(' · ')}</dd>
          <dt>${esc(ind2.court)}</dt><dd>${[0, 1, 2].map((k) => plage(ind2, b.b, k)).join(' · ')}</dd></dl>
        ${choixCroiser()}${choixNiveau()}
        <p class="pied"><span class="indispo"></span>Donnée indisponible (l’un des deux indicateurs) · terciles des communes : un tiers des communes dans chaque classe · vue par ${niveau}${moyenne}</p>
      </div>
      ${selection(libelles)}
      ${boutonLegende()}`;
    return;
  }
  if (etat.indicateur !== 'rav') {
    const ind = INDICATEURS[etat.indicateur];
    const b = bornesIndicateur(etat.indicateur);
    const signe = (v: number) => (v > 0 && ind.signe ? '+' : v < 0 ? '−' : '');
    const court = (v: number) => (ind.unite === '€' ? `${entier(v / 1000)}\u00a0k`
      : `${signe(v)}${ind.pas < 1 ? new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 }).format(Math.abs(v)) : entier(Math.abs(v))}`);
    const n = b.length + 1;
    const lib = (v: number) => ind.fmt(v);
    const libelles = Array.from({ length: n }, (_, k) => (k === 0 ? `moins de ${lib(b[0])}` : k === n - 1 ? `${lib(b[k - 1])} et plus` : `de ${lib(b[k - 1])} à ${lib(b[k])}`));
    $('legende').innerHTML = `
      <h2>Couleur : ${esc(ind.libelle())}</h2>
      ${curseurAnnees()}
      ${histogramme(SEQ.slice(0, n), libelles, true)}
      <div class="graduations seq">${b.map((v) => `<span>${court(v)}</span>`).join('')}</div>
      <div class="poles"><span>Moins de ${court(b[0])}${ind.unite === '€' ? '€' : ` ${b[0] < 2 && /^[a-zéèû]+s$/.test(ind.unite) ? ind.unite.slice(0, -1) : ind.unite}`}</span><span>${court(b[b.length - 1])}${ind.unite === '€' ? '€' : ''} et plus</span></div>
      <div class="leg-detail">${choixCroiser()}${choixNiveau()}</div>
      <p class="pied leg-detail"><span class="indispo"></span>${etat.indicateur === 'trajet' ? `${etat.travail ? `À plus de ${etat.trajets?.limite ?? 60} min ou donnée indisponible · seuils fixes : zones de 15, 30 et 45 minutes · temps sans embouteillages` : 'Choisissez votre lieu de travail dans les réglages'}` : etat.indicateur === 'aideslog' ? 'Donnée indisponible · seuils fixes, la classe la plus claire signifie aucune aide · Mayotte non estimée' : etat.indicateur === 'eau' ? 'Donnée indisponible · seuils fixes' : `Donnée indisponible · classes par septiles des communes`}${rangAnnee() >= 0 ? `, mêmes seuils pour toutes les années (${anneesDvf()[0]}-${anneesDvf()[anneesDvf().length - 1]}) ; une année comptant moins de ${etat.meta.sources.achat.min_ventes ?? 10} ventes n’a pas de valeur ; prix de chaque année, sans correction de l’inflation` : ''} · vue par ${niveau}${moyenne}${etat.indicateur === 'salaire' ? '<br>Commune non publiée (secret statistique) : moyenne de son intercommunalité.' : ''}${ind.dvf ? '<br>Alsace-Moselle et Mayotte : non couvertes par les ventes DVF.' : ''}${NOTES_VIE[etat.indicateur] ? `<br>${NOTES_VIE[etat.indicateur]}` : ''}${irisDisponible() ? `<br>Zoomez sur une ville d’au moins ${entier(etat.meta.sources.iris.seuil)} habitants : valeurs par quartier (IRIS${etat.indicateur === 'revenu' ? `, Filosofi ${etat.meta.sources.iris.filosofi}` : `, recensement ${etat.meta.sources.iris.recensement}`}).` : ''}</p>
      ${selection(libelles)}
      ${boutonLegende()}`;
    return;
  }
  const cl = classesLegende();
  const e = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${entier(Math.abs(v))}\u00a0€`;
  const libelles = cl.map(({ de, a }) => (de === -Infinity || de == null ? `écart inférieur à ${e(a!)}`
    : a === Infinity || a == null ? `écart de ${e(de)} et plus` : `écart de ${e(de)} à ${e(a)}`));
  const pied = `${choixCroiser()}${choixNiveau()}<p class="pied"><span class="indispo"></span>Donnée indisponible · vue par ${niveau}${moyenne}</p>`;
  $('legende').innerHTML = `
    <h2>Couleur : écart de reste à vivre avec ${etat.chezMoi ? 'chez moi' : 'la référence'}</h2>
    ${histogramme(cl.map((c) => c.couleur), libelles, false)}
    <div class="graduations"><span>−${BORNES[4]} €</span><span>−${BORNES[2]}</span><span>±${BORNES[0]}</span><span>+${BORNES[2]}</span><span>+${BORNES[4]} €</span></div>
    <div class="poles"><span>◀ Plus cher${etat.chezMoi ? ' que chez moi' : ''}</span><span>Moins cher ▶</span></div>
    ${noteTravail()}
    <div class="leg-detail">${pied}${refTxt}</div>
    ${selection(libelles)}
    ${boutonLegende()}`;
}

/**
 * Lieu de travail choisi : le reste à vivre n'existe qu'à portée de trajet. Dit dans la légende (repliée comprise),
 * avec de quoi retirer le lieu de travail, pour qu'une carte presque grise ne passe pas pour une panne.
 */
function noteTravail(): string {
  const t = etat.travail, tr = etat.trajets;
  if (!t || !etat.meta?.sources.trajets) return '';
  const portee = tr?.code !== t.code ? `Calcul des trajets depuis ${esc(t.nom)}…`
    : tr.erreur ? `Temps de trajet indisponibles vers ${esc(t.nom)} : le carburant ne compte que les autres kilomètres.`
    : `<span class="leg-travail-long">Reste à vivre calculé à moins de ${tr.limite} min en voiture de <b>${esc(t.nom)}</b>, votre lieu de travail ; au-delà, trajet non calculé (gris).</span><span class="leg-travail-court">Travail à <b>${esc(t.nom)}</b> : calculé à moins de ${tr.limite} min (gris au-delà).</span>`;
  // Mobile, légende repliée : la phrase courte, pour ne pas prendre la place de la carte.
  return `<p class="leg-travail">${portee} <button type="button" class="lien" id="retirer-travail">Retirer<span class="leg-travail-long"> le lieu de travail</span></button></p>`;
}

// Sur mobile, la légende se replie : titre, barre de couleurs et pôles restent visibles, le détail se déplie.
let legendeOuverte = false;
export const boutonLegende = () =>
  `<button type="button" class="legende-bascule" id="legende-bascule" aria-expanded="${legendeOuverte}" aria-controls="legende">${legendeOuverte ? 'Moins de détails' : 'Détails'}</button>`;
export function brancherLegende() {
  $('legende').addEventListener('change', (e) => {
    const s = e.target as HTMLSelectElement;
    if (s.id === 'croiser') {
      const v = (s.value || null) as IndicateurId | null;
      assurerColonnes(etat.indicateur, etat.params.salaireMode, v).then(() => {
        etat.croiser = v;
        majValeurs();
        synchroniserUrl();
        document.getElementById('croiser')?.focus();
      }, (err) => { console.error(err); s.value = etat.croiser ?? ''; });
      return;
    }
    if (s.id !== 'niveau') return;
    choisirNiveau(s.value as typeof etat.niveau, () => {
      majValeurs();
      synchroniserUrl();
      document.getElementById('niveau')?.focus();
    }).catch((err) => { console.error(err); s.value = etat.niveau; });
  });
  $('legende').addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    if (t.id === 'retirer-travail') { $('infobulle').hidden = true; choisirTravail(null); return; }
    const cl = t.closest<HTMLElement>('[data-classe]');
    if (cl) {
      const k = Number(cl.dataset.classe);
      choisirClasse(classeChoisie === k ? null : k);
      majEstompe();
      document.querySelector<HTMLElement>(`#legende [data-classe="${k}"]`)?.focus();
      return;
    }
    const an = t.closest<HTMLElement>('[data-annee]');
    if (an) { arreterLecture(); choisirAnnee(an.dataset.annee ? Number(an.dataset.annee) : null); return; }
    const action = t.closest<HTMLElement>('[data-action]')?.dataset.action;
    if (action === 'jouer') { basculerLecture(); return; }
    if (action === 'toutes-classes') { choisirClasse(null); majEstompe(); $('legende').focus(); return; }
    if (action === 'voir-filtre') { ouvrirTiroir({ type: 'trouver' }); return; }
    if (action === 'effacer-filtre') {
      Object.assign(filtres, { seuils: {}, taille: 0, region: '', dep: '' });
      majFiltres();
      $('legende').focus();
      return;
    }
    if (!t.closest('#legende-bascule')) return;
    legendeOuverte = !legendeOuverte;
    $('legende').classList.toggle('ouverte', legendeOuverte);
    majLegende();
  });
}
