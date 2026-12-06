// Panneau de réglages, résumé de l'en-tête et « chez moi ».
import { libelleMenage, type Params } from './calc';
import { euros, entier } from './format';
import { etat, esc, DEFAUTS } from './etat';
import { $ } from './dom';
import { majValeurs } from './maj';
import { synchroniserUrl } from './adresse';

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
    ${champCurseur('km', 'Kilomètres en voiture par mois', 0, 4000, 50, (v) => (v ? `${entier(v)} km` : 'aucun'))}
    <details class="avance"><summary>Hypothèses de calcul</summary><div>
      ${bascule('impot', 'Impôt sur le revenu', [['true', 'Déduit'], ['false', 'Non déduit']])}
      <p class="aide">Estimé pour des salariés du privé, imposés ensemble s’ils sont en couple (mariés ou pacsés) : barème 2026 (revenus 2025), quotient familial et son plafonnement, déduction forfaitaire de 10 %, décote. Les prestations sociales (allocations familiales, aides au logement, prime d’activité) ne sont pas comptées.</p>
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
    if (out) out.textContent = k === 'surface' ? `${v} m²` : v ? `${entier(v)} km` : 'aucun';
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
  form.addEventListener('submit', (e) => e.preventDefault());
  majChampSalaire();
  const poignee = $<HTMLButtonElement>('poignee');
  poignee.addEventListener('click', () => poignee.setAttribute('aria-expanded', String(poignee.getAttribute('aria-expanded') !== 'true')));
  // Mobile et tablette : réglages repliés au départ, la carte d'abord (le résumé reste visible).
  if (window.innerWidth < 1100) poignee.setAttribute('aria-expanded', 'false');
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
  $('resume').innerHTML = `${sal}${menage} · ${type} ${p.surface} m²${p.km ? ` · ${entier(p.km)} km` : ''}`;
  const avec = p.salaireMode === 'local'
    ? `Avec <strong>${deux ? 'deux salaires moyens' : 'le salaire moyen'} de chaque commune</strong>`
    : `Avec <strong>${euros(p.salaire + (couple ? p.salaire2 : 0))} net par mois</strong>`;
  $('dek').innerHTML = `${avec}${couple || p.enfants ? ` pour un ménage « ${libelleMenage(p)} »` : ''}, on ne vit pas de la même façon partout. La carte montre ce qu’il vous reste chaque mois, une fois payés l’impôt sur le revenu, le loyer, le carburant et les dépenses courantes.`;
  requestAnimationFrame(majHautOutils);
  const cm = $('chezmoi');
  cm.innerHTML = etat.chezMoi
    ? `<span>Chez moi : <b>${esc(etat.chezMoi.nom)}</b></span><button type="button" class="lien" id="oublier">oublier</button>`
    : `<span>Astuce : ouvrez une commune et choisissez « C’est chez moi » pour comparer toute la carte à votre situation.</span>`;
  document.getElementById('oublier')?.addEventListener('click', () => definirChezMoi(null));
}

export function definirChezMoi(c: { code: string; nom: string } | null) {
  etat.chezMoi = c;
  localStorage.setItem('ccvi-chezmoi', JSON.stringify(c));
  majValeurs();
}
