// Panneau « Trouver ma commune » : critères, nombre de communes retenues et liste triée par reste à vivre.
import { etat, esc, nomDep } from './etat';
import { CRITERES, filtres, retenues, nbRetenues, filtreActif, colonnesFiltres } from './filtres';
import { TAILLES } from './classements';
import { ravs } from './vue-carte';
import { REGIONS_TRIEES, nomRegion } from './regions';
import { euros, entier } from './format';
import { csv, texteReglages, NOTES_SOURCES, type Cellule } from './export';

export const optionsTrouver = { nombre: 30 };

/** Communes retenues, du reste à vivre le plus élevé au plus faible (sans donnée : en fin de liste). */
function resultats(): number[] {
  const out: number[] = [];
  for (let i = 0; i < retenues.length; i++) if (retenues[i]) out.push(i);
  const r = (i: number) => (Number.isNaN(ravs[i]) ? -Infinity : ravs[i]);
  return out.sort((a, b) => r(b) - r(a));
}

function resumeCriteres(): string {
  const p: string[] = CRITERES.filter((k) => k.id in filtres.seuils && (k.dispo?.() ?? true))
    .map((k) => `${k.lib} ${k.options.find(([v]) => v === filtres.seuils[k.id])?.[1] ?? filtres.seuils[k.id]}`);
  if (filtres.taille) p.push(`Communes de ${TAILLES[filtres.taille][0].toLowerCase()}`);
  if (filtres.dep) p.push(nomDep(filtres.dep));
  else if (filtres.region) p.push(nomRegion(filtres.region));
  return p.join(' ; ');
}

export function renduTrouver(): string {
  const c = etat.communes!;
  const actif = filtreActif();
  const liste = actif ? resultats() : [];
  const top = liste.slice(0, optionsTrouver.nombre);
  const deps = etat.deps.filter((d) => !filtres.region || d.reg === filtres.region).sort((a, b) => a.code.localeCompare(b.code));
  const pret = colonnesFiltres();
  return `<header class="fiche-tete"><p class="surtitre">Trouver ma commune</p><h2 id="tiroir-titre" tabindex="-1">Les communes qui vous correspondent</h2></header>
  <p class="note">Avec vos réglages (salaire, ménage, logement). Combinez les critères : sur la carte, les autres communes s’estompent.</p>
  <form class="trouver" onsubmit="return false">
    ${CRITERES.filter((k) => k.dispo?.() ?? true).map((k) => `<label class="champ"><span class="etiquette">${k.lib}</span>
      <select data-critere="${k.id}"><option value="">Peu importe</option>${k.options.map(([v, l]) => `<option value="${v}" ${filtres.seuils[k.id] === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`).join('')}
    <label class="champ"><span class="etiquette">Région</span>
      <select data-zone="region"><option value="">Toutes</option>${REGIONS_TRIEES.map(([k, n]) => `<option value="${k}" ${k === filtres.region ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
    <label class="champ"><span class="etiquette">Département</span>
      <select data-zone="dep"><option value="">Tous</option>${deps.map((d) => `<option value="${d.code}" ${d.code === filtres.dep ? 'selected' : ''}>${d.code} · ${esc(d.nom)}</option>`).join('')}</select></label>
    <div class="champ large"><span class="etiquette" id="trouver-taille">Taille de commune</span>
      <div class="puces" role="group" aria-labelledby="trouver-taille">
        ${TAILLES.map(([l], k) => `<button type="button" data-taille="${k}" aria-pressed="${k === filtres.taille}">${l}</button>`).join('')}
      </div></div>
  </form>
  <div class="trouver-bilan" role="status">${!pret ? 'Chargement des données…'
    : actif ? `<strong>${entier(nbRetenues)}</strong> commune${nbRetenues > 1 ? 's' : ''} sur ${entier(c.code.length)} ${nbRetenues > 1 ? 'répondent' : 'répond'} à vos critères.`
    : 'Choisissez au moins un critère.'}</div>
  ${actif ? `<div class="actions-export"><button type="button" class="bouton petit" data-action="effacer">Effacer les critères</button>
    ${liste.length ? `<button type="button" class="bouton petit" data-action="export-csv">Télécharger la liste (CSV)</button>` : ''}<span class="note" role="status" id="trouver-statut"></span></div>` : ''}
  ${top.length ? `<ol class="classement">${top.map((i, k) => `<li><button type="button" data-i="${i}">
      <span class="rang">${k + 1}</span>
      <span class="nom">${esc(c.nom[i])}<span class="info">${esc(nomDep(c.dep[i]))} · ${c.pop[i] != null ? `${entier(c.pop[i])} hab.` : ''}</span></span>
      <span class="val">${Number.isNaN(ravs[i]) ? 'reste à vivre indisponible' : `${euros(ravs[i])}<span class="info">reste à vivre</span>`}</span>
    </button></li>`).join('')}</ol>` : ''}
  ${liste.length > top.length ? `<button type="button" class="bouton petit" data-action="plus">Afficher ${entier(Math.min(100, liste.length - top.length))} de plus</button>` : ''}
  ${actif ? '<p class="note">Communes classées par reste à vivre décroissant. Une commune sans donnée pour un critère choisi est écartée.</p>' : ''}`;
}

export function csvTrouver(): { nom: string; contenu: string } {
  const c = etat.communes!;
  const crit = CRITERES.filter((k) => k.id in filtres.seuils && (k.dispo?.() ?? true));
  const t: Cellule[][] = [
    ['Commune', 'Code commune (Insee)', 'Département', 'Région', 'Habitants', 'Reste à vivre (€/mois)', ...crit.filter((k) => k.id !== 'rav').map((k) => k.lib)],
    ...resultats().map((i) => [c.nom[i], c.code[i], nomDep(c.dep[i]), nomRegion(etat.depByCode.get(c.dep[i])?.reg), c.pop[i], Number.isNaN(ravs[i]) ? null : ravs[i],
      ...crit.filter((k) => k.id !== 'rav').map((k) => k.valeur(i, ravs[i]))]),
  ];
  return {
    nom: 'hexascop-trouver-ma-commune.csv',
    contenu: csv(t, [`Critères : ${resumeCriteres()}.`, texteReglages(etat.params), ...NOTES_SOURCES, `Généré depuis Hexascop le ${new Date().toLocaleDateString('fr-FR')} : ${location.href}`]),
  };
}
