// Panneau de réglages, résumé de l'en-tête et « chez moi ».
import { libelleMenage, type Params } from './calc';
import { euros, entier } from './format';
import { etat, esc, DEFAUTS } from './etat';
import { $ } from './dom';
import { majValeurs } from './maj';
import { synchroniserUrl } from './adresse';
import { brancherRecherche } from './recherche';
import { choisirTravail } from './travail';
import { evenement } from './mesure';
import { suivre, retirer, habite } from './lieux';

// ——— Réglages ———
export function champNombre(id: keyof Params, label: string, unite: string, min: number, max: number, pas: number, aide?: string) {
  return `<div class="champ"><label for="${id}">${label}</label>
    <div class="saisie"><input type="number" id="${id}" name="${id}" min="${min}" max="${max}" step="${pas}" inputmode="decimal" value="${etat.params[id]}"><span class="unite">${unite}</span></div>
    ${aide ? `<p class="aide">${aide}</p>` : ''}</div>`;
}
export function champCurseur(id: keyof Params, label: string, min: number, max: number, pas: number, fmt: (v: number) => string) {
  return `<div class="champ"><label for="${id}">${label} <output id="${id}-out">${fmt(etat.params[id] as number)}</output></label>
    <input type="range" id="${id}" name="${id}" min="${min}" max="${max}" step="${pas}" value="${etat.params[id]}"></div>`;
}
export function bascule(id: keyof Params, label: string, options: [string, string][]) {
  return `<div class="champ"><span class="etiquette" id="${id}-l">${label}</span><div class="bascule" role="group" aria-labelledby="${id}-l" data-champ="${id}">
    ${options.map(([v, t]) => `<button type="button" data-valeur="${v}" aria-pressed="${String(etat.params[id]) === v}">${t}</button>`).join('')}</div></div>`;
}

export function construireReglages() {
  const form = $<HTMLFormElement>('reglages');
  const m2 = (v: number) => `${v} m²`;
  form.innerHTML = `
    ${bascule('menage', 'Votre ménage', [['seul', 'Seul'], ['couple', 'En couple']])}
    ${champNombre('enfants', 'Enfants à charge', 'enfant(s)', 0, 8, 1)}
    ${bascule('salaireMode', 'Salaire pris en compte', [['perso', 'Mon salaire'], ['local', 'Salaire des emplois locaux']])}
    <div id="bloc-salaire">${champNombre('salaire', 'Votre salaire mensuel net avant impôt', '€ / mois', 0, 50000, 50)}</div>
    <div id="bloc-salaire2">${champNombre('salaire2', 'Salaire net de votre conjoint', '€ / mois', 0, 50000, 50, '0 si votre conjoint n’a pas de revenu d’activité.')}</div>
    <div id="bloc-actif2">${bascule('salaire2', 'Votre conjoint', [['actif', 'Travaille'], ['inactif', 'Sans emploi']])}</div>
    <p class="aide" id="aide-salaire"></p>
    ${bascule('logement', 'Vous cherchez', [['app', 'Un appartement'], ['mai', 'Une maison']])}
    ${champCurseur('surface', 'Surface', 9, 250, 1, m2)}
    <div class="champ travail"><label for="travail">Lieu de travail</label>
      <div class="recherche-travail"><input id="travail" type="search" placeholder="Commune ou adresse de travail" autocomplete="off" spellcheck="false" value="${esc(etat.travail?.nom ?? '')}" aria-describedby="aide-travail"><ul id="travail-liste" class="suggestions" hidden></ul></div>
      <p class="aide" id="aide-travail"></p></div>
    <div id="bloc-jours">${champCurseur('jours', 'Jours de trajet par mois', 0, 23, 1, (v) => `${v} jour${v > 1 ? 's' : ''}`)}</div>
    <div id="bloc-km">${champCurseur('km', 'Kilomètres en voiture par mois', 0, 4000, 50, (v) => (v ? `${entier(v)} km` : 'aucun'))}</div>
    <details class="avance"><summary>Hypothèses de calcul</summary><div>
      ${bascule('impot', 'Impôt sur le revenu', [['true', 'Déduit'], ['false', 'Non déduit']])}
      <p class="aide">Estimé pour des salariés du privé, imposés ensemble s’ils sont en couple (mariés ou pacsés) : barème 2026 (revenus 2025), quotient familial et son plafonnement, déduction forfaitaire de 10 %, décote.</p>
      ${bascule('aides', 'Aides au logement', [['true', 'Ajoutées'], ['false', 'Non comptées']])}
      <p class="aide">Allocation de logement estimée pour un locataire du parc privé, selon vos salaires, votre ménage, le loyer et la zone de la commune (barème national en vigueur). Les autres prestations (allocations familiales, prime d’activité) ne sont pas comptées.</p>
      ${bascule('carburant', 'Carburant', [['gazole', 'Gazole'], ['e10', 'SP95-E10']])}
      ${champNombre('conso', 'Consommation', 'L / 100 km', 2, 20, 0.1)}
      ${champNombre('panierBase', 'Dépenses courantes (hors logement et carburant)', '€ / mois', 0, 10000, 10,
        'Pour une personne seule. Valeur par défaut : dépenses d’une personne seule (Insee, Budget de famille 2017, hors loyer, charges et carburant), actualisées par l’indice des prix 2025. Ajustée ensuite selon la zone (Insee, écarts de prix 2022), puis multipliée par les unités de consommation du ménage (Insee : 1 pour le premier adulte, 0,5 pour le second, 0,3 par enfant de moins de 14 ans).')}
    </div></details>
    <details class="avance"><summary>Achat immobilier</summary><div>
      ${champNombre('apport', 'Apport personnel', '€', 0, 5000000, 1000)}
      ${champNombre('duree', 'Durée du crédit', 'ans', 5, 25, 1, 'Règle du Haut Conseil de stabilité financière : mensualité d’au plus 35 % des revenus nets, assurance comprise, sur 25 ans au plus. Taux : moyenne des crédits nouveaux à l’habitat (Banque de France).')}
    </div></details>
    <div class="chezmoi" id="chezmoi"></div>`;

  form.addEventListener('input', (ev) => {
    const t = ev.target as HTMLInputElement;
    const k = t.name as keyof Params;
    if (!k) return;
    let v = Number(t.value);
    if (!Number.isFinite(v)) return;
    if (k === 'enfants') v = Math.min(8, Math.max(0, Math.round(v)));
    if (k === 'duree') v = Math.min(25, Math.max(5, Math.round(v)));
    (etat.params as any)[k] = v;
    const out = document.getElementById(`${k}-out`);
    if (out) out.textContent = k === 'surface' ? `${v} m²` : k === 'jours' ? `${v} jour${v > 1 ? 's' : ''}` : v ? `${entier(v)} km` : 'aucun';
    planifierMaj();
  });
  form.addEventListener('click', (ev) => {
    const b = (ev.target as HTMLElement).closest('.bascule button') as HTMLButtonElement | null;
    if (!b) return;
    const groupe = b.parentElement!;
    const k = groupe.dataset.champ as keyof Params;
    const v = b.dataset.valeur;
    if (k === 'salaire2') {
      // Mode « emplois locaux » : seul compte le fait que le conjoint travaille ou non.
      etat.params.salaire2 = v === 'actif' ? (etat.params.salaire2 > 0 ? etat.params.salaire2 : DEFAUTS.salaire2) : 0;
      $<HTMLInputElement>('salaire2').value = String(etat.params.salaire2);
    } else (etat.params as any)[k] = v === 'true' ? true : v === 'false' ? false : v;
    groupe.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    evenement(`reglage/${k}`);
    if (k === 'salaireMode' || k === 'menage') majChampSalaire();
    if (k === 'logement') {
      // Surface type ANIL de chaque bien de référence
      const s = b.dataset.valeur === 'mai' ? 90 : 45;
      etat.params.surface = s;
      $<HTMLInputElement>('surface').value = String(s);
      $('surface-out').textContent = `${s} m²`;
    }
    planifierMaj();
  });
  // Mesure : le nom du réglage modifié, jamais sa valeur (une fois la saisie terminée).
  form.addEventListener('change', (ev) => { const n = (ev.target as HTMLInputElement).name; if (n) evenement(`reglage/${n}`); });
  form.addEventListener('submit', (e) => e.preventDefault());
  majChampSalaire();
  brancherTravail();
  const poignee = $<HTMLButtonElement>('poignee');
  poignee.addEventListener('click', () => poignee.setAttribute('aria-expanded', String(poignee.getAttribute('aria-expanded') !== 'true')));
  // Mobile : la légende se pose au-dessus du résumé des réglages, quelle que soit sa hauteur (une à trois lignes).
  const majBasPanneau = () => {
    document.documentElement.style.setProperty('--bas-panneau', `${Math.ceil(poignee.getBoundingClientRect().height)}px`);
    window.dispatchEvent(new Event('resize'));
  };
  if ('ResizeObserver' in window) new ResizeObserver(majBasPanneau).observe(poignee);
  // Réglages repliés au départ (le résumé et « Personnaliser » restent visibles) : sur mobile et tablette, la carte d'abord ;
  // sur grand écran, tant que le visiteur n'a rien réglé (première visite), le profil d'exemple plutôt qu'un formulaire.
  if (window.innerWidth < 1100 || !localStorage.getItem('ccvi-params')) poignee.setAttribute('aria-expanded', 'false');
}

/** Champ « Lieu de travail » : recherche de commune (nom, code postal ou adresse), effacement par le bouton du champ. */
function brancherTravail() {
  const input = $<HTMLInputElement>('travail');
  brancherRecherche(input, $('travail-liste'), (i) => choisirTravail(i));
  // Champ vidé (croix du champ de recherche ou effacement) : plus de lieu de travail.
  input.addEventListener('search', () => { if (!input.value.trim() && etat.travail) choisirTravail(null); });
  input.addEventListener('change', () => { if (!input.value.trim() && etat.travail) choisirTravail(null); });
  majChampTravail();
}

/** Aide du lieu de travail et champs qui en dépendent (jours de trajet, autres kilomètres). */
export function majChampTravail() {
  // Données sans temps de trajet : le champ n'est pas proposé.
  const dispo = !etat.meta || !!etat.meta.sources.trajets;
  (document.querySelector('.champ.travail') as HTMLElement).hidden = !dispo;
  const t = dispo ? etat.travail : null;
  $('bloc-jours').hidden = !t;
  const lab = document.querySelector('label[for="km"]');
  if (lab?.firstChild) lab.firstChild.textContent = t ? 'Autres kilomètres en voiture par mois ' : 'Kilomètres en voiture par mois ';
  const tr = etat.trajets;
  $('aide-travail').textContent = !t
    ? 'Facultatif : le carburant compte alors l’aller-retour en voiture depuis chaque commune.'
    : tr?.code !== t.code ? 'Chargement des temps de trajet…'
    : tr.erreur ? `Temps de trajet indisponibles vers ${t.nom} : le carburant ne compte que les autres kilomètres.`
    : `Aller-retour en voiture compté chaque jour de trajet (temps sans embouteillages, au-delà de ${tr.limite} minutes : non calculé).`;
  const input = $<HTMLInputElement>('travail');
  if (document.activeElement !== input) input.value = t?.nom ?? '';
}

/** Hauteur occupée par l'en-tête et la barre d'outils : le panneau de réglages s'arrête en dessous. */
export function majHautOutils() {
  const b = document.querySelector('.outils')!.getBoundingClientRect().bottom;
  document.documentElement.style.setProperty('--haut-outils', `${Math.ceil(b)}px`);
}

export function majChampSalaire() {
  const local = etat.params.salaireMode === 'local';
  const couple = etat.params.menage === 'couple';
  $('bloc-salaire').hidden = local;
  $('bloc-salaire2').hidden = local || !couple;
  $('bloc-actif2').hidden = !local || !couple;
  document.querySelectorAll('#bloc-actif2 button').forEach((x) => x.setAttribute('aria-pressed', String((x as HTMLElement).dataset.valeur === (etat.params.salaire2 > 0 ? 'actif' : 'inactif'))));
  $('aide-salaire').textContent = local
    ? `Chaque commune est calculée avec le salaire net mensuel moyen (équivalent temps plein) des emplois du privé qui y sont situés (Insee, Base Tous salariés)${couple ? ', pour chaque adulte qui travaille' : ''}. Sans valeur publiée pour la commune (secret statistique) : moyenne de l’intercommunalité, sinon du département, signalée comme telle.`
    : '';
}

let maj = 0;
/** Regroupe les saisies (curseurs, chiffres, boutons) dans une mise à jour par image. */
export function planifierMaj() {
  cancelAnimationFrame(maj);
  maj = requestAnimationFrame(() => {
    localStorage.setItem('ccvi-params', JSON.stringify(etat.params));
    majValeurs();
    synchroniserUrl();
  });
}

export function majResume() {
  const p = etat.params;
  const type = p.logement === 'app' ? 'appartement' : 'maison';
  const couple = p.menage === 'couple';
  const deux = couple && p.salaire2 > 0;
  const sal = p.salaireMode === 'local' ? `<b>salaire${deux ? 's' : ''} moyen${deux ? 's' : ''} local${deux ? 'aux' : ''}</b>` : `<b>${euros(p.salaire + (couple ? p.salaire2 : 0))}</b> net`;
  const menage = couple || p.enfants ? ` · ${libelleMenage(p)}` : '';
  const travail = etat.travail && etat.meta?.sources.trajets ? ` · travail à ${esc(etat.travail.nom)}` : '';
  $('resume').innerHTML = `${sal}${menage} · ${type}&nbsp;${p.surface}&nbsp;m²${travail}${p.km ? ` · ${entier(p.km)} km` : ''}`;
  const avec = p.salaireMode === 'local'
    ? `Avec <strong>${deux ? 'deux salaires moyens' : 'le salaire moyen'} de chaque commune</strong>`
    : `Avec <strong>${euros(p.salaire + (couple ? p.salaire2 : 0))} net par mois</strong>`;
  $('dek').innerHTML = `${avec}${couple || p.enfants ? ` pour un ménage « ${libelleMenage(p)} »` : ''}, que vous reste-t-il ici une fois payés l’impôt, le loyer, le carburant et les dépenses courantes&nbsp;?`;
  requestAnimationFrame(majHautOutils);
  const cm = $('chezmoi');
  cm.innerHTML = etat.chezMoi
    ? `<span>Chez moi : <b>${esc(etat.chezMoi.nom)}</b></span><button type="button" class="lien" id="oublier">oublier</button>`
    : `<span>Astuce : ouvrez votre commune, choisissez « Suivre » puis « J’habite ici » pour comparer toute la carte à votre situation.</span>`;
  document.getElementById('oublier')?.addEventListener('click', () => definirChezMoi(null));
}

/** Commune « J'habite » (référence de la carte) ; null la retire de Mes lieux. La carte suit par surChangement (main.ts). */
export function definirChezMoi(c: { code: string; nom: string } | null) {
  if (c) suivre(c.code, c.nom, 'habite');
  else { const h = habite(); if (h) retirer(h.code); }
}
