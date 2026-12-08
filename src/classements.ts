// Classements des communes, filtrables par région, département et taille ; export CSV de la liste complète.
import { etat, esc, nomDep, type IndicateurId } from './etat';
import { INDICATEURS, optionsIndicateurs } from './indicateurs';
import { fragilite, FRAGILE_FORT } from './calc';
import { entier } from './format';
import { REGIONS_TRIEES, nomRegion } from './regions';
import { csv, nomFichier, texteReglages, NOTES_SOURCES, type Cellule } from './export';

export const TAILLES: [string, number, number][] = [
  ['Toutes', 0, Infinity],
  ['Moins de 2 000 hab.', 0, 2000],
  ['2 000 à 20 000', 2000, 20000],
  ['20 000 à 100 000', 20000, 100000],
  ['Plus de 100 000', 100000, Infinity],
];

export const optionsClassement = { indicateur: 'rav' as IndicateurId, ordre: 'haut' as 'haut' | 'bas', taille: 0, avecFragiles: false, region: '', dep: '', nombre: 30 };

const LIB_ORDRE: Record<IndicateurId, [string, string]> = {
  rav: ['Où il reste le plus', 'Où il reste le moins'],
  aideslog: ['Aides les plus élevées', 'Aides les plus faibles'],
  loyer: ['Loyers les plus chers', 'Loyers les moins chers'],
  achat: ['Prix les plus élevés', 'Prix les plus bas'],
  revenu: ['Niveau de vie le plus élevé', 'Niveau de vie le plus bas'],
  bien: ['Biens les plus chers', 'Biens les moins chers'],
  votrebien: ['Où votre logement coûte le plus', 'Où votre logement coûte le moins'],
  salaire: ['Salaires les plus élevés', 'Salaires les plus bas'],
  surfaceachat: ['Où vous achetez le plus grand', 'Où vous achetez le plus petit'],
  annees: ['Où il faut le plus d’années de revenus', 'Où il en faut le moins'],
  evolution: ['Plus fortes hausses de prix', 'Plus fortes baisses de prix'],
  ventes: ['Marchés les plus actifs', 'Marchés les moins actifs'],
  chomage: ['Chômage le plus élevé', 'Chômage le plus bas'],
  emplois: ['Plus d’emplois que d’actifs', 'Moins d’emplois que d’actifs'],
  evolemploi: ['Emploi en plus forte hausse', 'Emploi en plus forte baisse'],
  evolpop: ['Population en plus forte hausse', 'Population en plus forte baisse'],
  proprietaires: ['Le plus de propriétaires', 'Le moins de propriétaires'],
  sociaux: ['Le plus de logements sociaux', 'Le moins de logements sociaux'],
  residsec: ['Le plus de résidences secondaires', 'Le moins de résidences secondaires'],
  vacants: ['Le plus de logements vacants', 'Le moins de logements vacants'],
  medecins: ['Meilleur accès aux médecins', 'Accès aux médecins le plus faible'],
  fibre: ['Le mieux équipées en fibre', 'Le moins équipées en fibre'],
  catnat: ['Le plus d’arrêtés de catastrophe naturelle', 'Le moins d’arrêtés de catastrophe naturelle'],
  chaleur: ['Le plus de jours très chauds en 2050', 'Le moins de jours très chauds en 2050'],
  gare: ['Les plus éloignées d’une gare', 'Les plus proches d’une gare'],
  transports: ['Le plus d’actifs en transports en commun', 'Le moins d’actifs en transports en commun'],
  ilogement: ['Logement le plus abordable', 'Logement le moins abordable'],
  iservices: ['Meilleur accès aux services', 'Accès aux services le plus faible'],
  idynamisme: ['Les plus dynamiques', 'Les moins dynamiques'],
  iattractivite: ['Les plus attractives', 'Les moins attractives'],
  iclimat: ['Les plus exposées', 'Les moins exposées'],
  famille: ['', ''],
  trajet: ['Trajets les plus longs', 'Trajets les plus courts'],
  particules: ['Air le plus chargé en particules fines', 'Air le moins chargé en particules fines'],
  dioxyde: ['Le plus de dioxyde d’azote', 'Le moins de dioxyde d’azote'],
  eau: ['Eau la plus conforme', 'Eau la moins conforme'],
  temperature: ['Les plus chaudes', 'Les plus fraîches'],
  gel: ['Le plus de jours de gel', 'Le moins de jours de gel'],
  prixeau: ['Eau potable la plus chère', 'Eau potable la moins chère'],
  cambriolages: ['Le plus de cambriolages', 'Le moins de cambriolages'],
  violences: ['Le plus de violences physiques', 'Le moins de violences physiques'],
  dpe: ['Le plus de DPE en F ou G', 'Le moins de DPE en F ou G'],
  construction: ['Où l’on construit le plus', 'Où l’on construit le moins'],
  creations: ['Le plus de créations d’entreprises', 'Le moins de créations d’entreprises'],
  bornes: ['Les plus éloignées d’une borne', 'Les plus proches d’une borne'],
};

/** Indicateurs dont les valeurs des petites communes reposent sur très peu d'emplois, de ventes ou d'habitants. */
const VOLATILS = new Set<IndicateurId>(['evolution', 'ventes', 'emplois', 'evolemploi', 'evolpop', 'construction', 'creations', 'cambriolages', 'violences', 'ilogement', 'iservices', 'idynamisme', 'iattractivite', 'iclimat']);

interface LigneClassement { i: number; v: number; f: number; rang: number; exaequo: boolean }

/** Rangs « à la française » : des valeurs identiques à l'affichage partagent le même rang (1, 2, 2, 4). */
export function rangsExAequo(valeurs: string[]): { rang: number; exaequo: boolean }[] {
  return valeurs.map((v, k) => {
    let debut = k;
    while (debut > 0 && valeurs[debut - 1] === v) debut--;
    return { rang: debut + 1, exaequo: valeurs[k - 1] === v || valeurs[k + 1] === v };
  });
}

/** Communes classées selon les options courantes, et décompte des communes écartées. */
function classer() {
  const c = etat.communes!;
  const o = optionsClassement;
  const ind = INDICATEURS[o.indicateur];
  const [, pmin, pmax] = TAILLES[o.taille];
  const lignes: LigneClassement[] = [];
  let dansFiltre = 0, sansDonnee = 0, fragilesExclues = 0;
  for (let i = 0; i < c.code.length; i++) {
    if (o.dep && c.dep[i] !== o.dep) continue;
    if (o.region && etat.depByCode.get(c.dep[i])?.reg !== o.region) continue;
    const pop = c.pop[i];
    if (o.taille && (pop == null || pop < pmin || pop >= pmax)) continue;
    dansFiltre++;
    // Salaires : seules les communes publiées sont classées (pas la valeur de repli de l'intercommunalité).
    const v = o.indicateur === 'salaire' ? c.sal[i] : ind.commune(i);
    if (v == null) { sansDonnee++; continue; }
    const f = o.indicateur === 'rav' || o.indicateur === 'loyer' ? fragilite(i, c, etat.params) ?? 0 : 0;
    // Par défaut, les loyers estimés de façon fragile (modèle peu explicatif, intervalle large) ne sont pas classés.
    if (!o.avecFragiles && f & FRAGILE_FORT) { fragilesExclues++; continue; }
    lignes.push({ i, v, f, rang: 0, exaequo: false });
  }
  lignes.sort((a, b) => (o.ordre === 'haut' ? b.v - a.v : a.v - b.v) || c.nom[a.i].localeCompare(c.nom[b.i], 'fr'));
  rangsExAequo(lignes.map((l) => ind.fmt(l.v))).forEach((r, k) => Object.assign(lignes[k], r));
  return { lignes, dansFiltre, sansDonnee, fragilesExclues };
}

/** Zone géographique choisie, en clair. */
function zone(): string {
  const o = optionsClassement;
  if (o.dep) return nomDep(o.dep);
  if (o.region) return nomRegion(o.region);
  return 'France';
}

export function renduClassements(): string {
  const c = etat.communes!;
  const o = optionsClassement;
  const ind = INDICATEURS[o.indicateur];
  const { lignes, dansFiltre, sansDonnee, fragilesExclues } = classer();
  const top = lignes.slice(0, o.nombre);
  const enTete = lignes.filter((l) => l.rang === 1).length;
  const vmax = Math.max(...top.map((l) => Math.abs(l.v)), 1);
  const peutFragile = o.indicateur === 'rav' || o.indicateur === 'loyer';
  const deps = etat.deps.filter((d) => !o.region || d.reg === o.region).sort((a, b) => a.code.localeCompare(b.code));
  const filtre = o.dep || o.region || o.taille;

  return `<header class="fiche-tete"><p class="surtitre">Classements · ${esc(zone())}</p><h2 id="tiroir-titre" tabindex="-1">${LIB_ORDRE[o.indicateur][o.ordre === 'haut' ? 0 : 1]}</h2></header>
  <div class="cls-options">
    <label class="champ"><span class="etiquette">Indicateur</span>
      <select data-opt="indicateur">${optionsIndicateurs(o.indicateur, ['famille'])}</select></label>
    <div class="bascule" role="group" aria-label="Ordre" data-opt="ordre">
      <button type="button" data-valeur="haut" aria-pressed="${o.ordre === 'haut'}">${LIB_ORDRE[o.indicateur][0]}</button>
      <button type="button" data-valeur="bas" aria-pressed="${o.ordre === 'bas'}">${LIB_ORDRE[o.indicateur][1]}</button>
    </div>
    <div class="cls-zone">
      <label class="champ"><span class="etiquette">Région</span>
        <select data-opt="region"><option value="">Toutes</option>${REGIONS_TRIEES.map(([k, n]) => `<option value="${k}" ${k === o.region ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
      <label class="champ"><span class="etiquette">Département</span>
        <select data-opt="dep"><option value="">Tous</option>${deps.map((d) => `<option value="${d.code}" ${d.code === o.dep ? 'selected' : ''}>${d.code} · ${esc(d.nom)}</option>`).join('')}</select></label>
    </div>
    <div class="puces" role="group" aria-label="Taille de commune" data-opt="taille">
      ${TAILLES.map(([l], k) => `<button type="button" data-valeur="${k}" aria-pressed="${k === o.taille}">${l}</button>`).join('')}
    </div>
    ${peutFragile ? `<label class="case"><input type="checkbox" data-opt="avecFragiles" ${o.avecFragiles ? 'checked' : ''}> Inclure les communes dont le loyer est estimé de façon fragile</label>` : ''}
  </div>
  <p class="note">${ind.libelle()}.${VOLATILS.has(o.indicateur) && !o.taille ? ' Les très petites communes ont des valeurs instables (quelques ventes, emplois ou habitants suffisent à les déplacer) : choisissez une taille de commune pour comparer des communes comparables.' : ''}${top.some((l) => l.exaequo) ? ` Les communes ex æquo partagent le même rang (« = »)${enTete > 1 ? ` : ${entier(enTete)} communes sont à égalité en tête, à ${ind.fmt(lignes[0].v)}` : ''}.` : ''}</p>
  ${top.length ? '' : '<p class="note">Aucune commune ne correspond à ces critères.</p>'}
  <ol class="classement">
    ${top.map((l) => `<li><button type="button" data-i="${l.i}">
      <span class="rang"${l.exaequo ? ` title="Ex æquo" aria-label="${l.rang}, ex æquo"` : ''}>${l.exaequo ? '=' : ''}${l.rang}</span>
      <span class="nom">${esc(c.nom[l.i])}<span class="info">${esc(nomDep(c.dep[l.i]))} · ${c.pop[l.i] != null ? `${entier(c.pop[l.i])} hab.` : ''}${l.f & FRAGILE_FORT ? ' · <span class="marque fort" title="Loyer estimé de façon fragile">fragile</span>' : l.f ? ' · <span class="marque" title="Peu d’annonces dans la commune : estimation à prendre avec prudence">prudence</span>' : ''}</span></span>
      <span class="val">${ind.fmt(l.v)}</span>
      <span class="jauge" aria-hidden="true"><span style="width:${(Math.max(0, l.v) / vmax) * 100}%"></span></span>
    </button></li>`).join('')}
  </ol>
  <div class="actions-export">
    ${lignes.length > top.length ? `<button type="button" class="bouton petit" data-action="plus">Afficher ${entier(Math.min(100, lignes.length - top.length))} de plus</button>` : ''}
    ${lignes.length ? `<button type="button" class="bouton petit" data-action="export-csv">Télécharger les ${entier(lignes.length)} communes (CSV)</button>` : ''}
    <span class="note" role="status" id="cls-statut"></span>
  </div>
  <p class="note">${entier(lignes.length)} communes classées sur ${entier(dansFiltre)}${filtre ? ' correspondant aux filtres' : ''}${sansDonnee ? ` · ${entier(sansDonnee)} sans donnée (non classées)` : ''}${fragilesExclues ? ` · ${entier(fragilesExclues)} communes au loyer estimé de façon fragile non classées (case ci-dessus pour les inclure)` : ''}. Les arrondissements de Paris, Lyon et Marseille sont classés comme des communes.</p>`;
}

/** Liste complète du classement courant au format CSV. */
export function csvClassement(): { nom: string; contenu: string } {
  const c = etat.communes!;
  const o = optionsClassement;
  const ind = INDICATEURS[o.indicateur];
  const { lignes } = classer();
  const peutFragile = o.indicateur === 'rav' || o.indicateur === 'loyer';
  const t: Cellule[][] = [
    ['Rang', 'Ex æquo', 'Commune', 'Code commune (Insee)', 'Département', 'Région', 'Habitants', `${ind.court} (${ind.unite})`, ...(peutFragile ? ['Estimation de loyer fragile'] : [])],
    ...lignes.map((l) => [l.rang, l.exaequo, c.nom[l.i], c.code[l.i], nomDep(c.dep[l.i]), nomRegion(etat.depByCode.get(c.dep[l.i])?.reg), c.pop[l.i], l.v, ...(peutFragile ? [!!(l.f & FRAGILE_FORT)] : [])]),
  ];
  const taille = o.taille ? `, ${TAILLES[o.taille][0].toLowerCase()}` : '';
  return {
    nom: `hexascop-classement-${nomFichier(ind.court)}-${nomFichier(zone())}.csv`,
    contenu: csv(t, [
      `${LIB_ORDRE[o.indicateur][o.ordre === 'haut' ? 0 : 1]} : ${ind.libelle()} ; ${zone()}${taille}${!o.avecFragiles && peutFragile ? ', loyers estimés de façon fragile exclus' : ''}.`,
      texteReglages(etat.params), ...NOTES_SOURCES, `Généré depuis Hexascop le ${new Date().toLocaleDateString('fr-FR')}.`,
    ]),
  };
}
