// Catalogue des cartes : les indicateurs regroupés par question, une phrase chacun, et les vues avancées de la carte.
import { etat, assurerColonnes, esc, type IndicateurId } from './etat';
import { INDICATEURS, anneesDvf } from './indicateurs';
import { SEUIL_ZOOM_IRIS } from './map';
import { $ } from './dom';
import { carte, choisirNiveau } from './vue-carte';
import { majValeurs } from './maj';
import { synchroniserUrl } from './adresse';
import { evenement } from './mesure';
import { arreterLecture } from './legende';

/** Chaque carte une seule fois ; l'ordre des questions suit celui d'un projet de déménagement. */
export const QUESTIONS: { titre: string; cartes: [IndicateurId, string][] }[] = [
  { titre: 'Combien me resterait-il ?', cartes: [
    ['rav', 'Ce qu’il vous resterait chaque mois une fois payés l’impôt, le loyer, le carburant et les courses, selon vos réglages.'],
    ['aideslog', 'Les aides personnelles au logement que votre ménage pourrait recevoir en louant dans le parc privé.'],
    ['trajet', 'Le temps de voiture jusqu’à votre lieu de travail, à choisir dans les réglages.'],
    ['prixeau', 'Le prix du mètre cube d’eau potable, fixé par chaque service d’eau.'],
  ] },
  { titre: 'Puis-je me loger ?', cartes: [
    ['loyer', 'Le loyer d’annonce au m², charges comprises, pour le type de logement choisi.'],
    ['achat', 'Le prix médian au m² des ventes, avec un curseur pour remonter les années.'],
    ['bien', 'Le prix médian d’un appartement ou d’une maison réellement vendu.'],
    ['votrebien', 'Ce que coûterait un logement de la surface choisie, au prix médian local.'],
    ['surfaceachat', 'Les m² que vos revenus permettent d’acheter avec un crédit aux règles actuelles.'],
    ['annees', 'Le nombre d’années de revenus nécessaires pour acheter un logement de votre surface.'],
    ['evolution', 'La hausse ou la baisse du prix au m² entre deux périodes.'],
    ['ventes', 'Le nombre de ventes par an : un marché actif, ou presque sans transactions.'],
    ['ilogement', 'Un score sur 100 qui rapporte les prix et les loyers aux revenus des habitants.'],
    ['proprietaires', 'La part des ménages propriétaires de leur logement.'],
    ['sociaux', 'La part des ménages logés en HLM.'],
    ['residsec', 'La part des résidences secondaires parmi les logements.'],
    ['vacants', 'La part des logements inoccupés.'],
    ['dpe', 'La part des diagnostics énergétiques classés F ou G (passoires thermiques).'],
    ['construction', 'Le nombre de logements mis en chantier chaque année, rapporté à la population.'],
  ] },
  { titre: 'Y a-t-il du travail ?', cartes: [
    ['revenu', 'Le niveau de vie médian des habitants : la moitié gagne moins, la moitié plus.'],
    ['salaire', 'Le salaire net moyen des emplois du privé situés dans la commune.'],
    ['chomage', 'Le taux de chômage des 15-64 ans, au sens du recensement.'],
    ['emplois', 'Les emplois de la commune pour 100 actifs qui y habitent : pôle d’emploi ou commune résidentielle.'],
    ['evolemploi', 'Le nombre d’emplois gagnés ou perdus entre deux recensements.'],
    ['creations', 'Les entreprises créées dans l’année, rapportées à la population.'],
    ['idynamisme', 'Un score sur 100 qui réunit l’évolution de l’emploi, le chômage et la concentration d’emplois.'],
  ] },
  { titre: 'Fait-il bon y vivre ?', cartes: [
    ['medecins', 'Le nombre de consultations de médecin généraliste accessibles par habitant.'],
    ['fibre', 'La part des logements et locaux raccordables à la fibre.'],
    ['gare', 'La distance à la gare desservie la plus proche.'],
    ['transports', 'La part des actifs qui vont travailler en transports en commun.'],
    ['bornes', 'La distance à la borne publique de recharge électrique la plus proche.'],
    ['iservices', 'Un score sur 100 qui réunit médecins, fibre et gare.'],
    ['evolpop', 'La population qui augmente ou qui baisse, en moyenne chaque année.'],
    ['iattractivite', 'Un score sur 100 qui mesure ce que les ménages choisissent : population, prix, logements vacants.'],
    ['particules', 'La pollution de fond aux particules fines, à comparer à la valeur guide de l’OMS.'],
    ['dioxyde', 'La pollution de fond au dioxyde d’azote, surtout liée à la circulation.'],
    ['eau', 'La part des contrôles de l’eau du robinet conformes (pesticides, nitrates…).'],
    ['cambriolages', 'Les cambriolages de logement enregistrés, pour 1 000 logements.'],
    ['violences', 'Les violences physiques hors cadre familial enregistrées, pour 1 000 habitants.'],
  ] },
  { titre: 'Quels risques demain ?', cartes: [
    ['chaleur', 'Les jours à 35 °C ou plus attendus vers 2050.'],
    ['catnat', 'Les arrêtés de catastrophe naturelle (inondations, sécheresse…) depuis 1982.'],
    ['temperature', 'La température moyenne de l’année, climat de référence.'],
    ['gel', 'Les jours de gel par an, climat de référence.'],
    ['iclimat', 'Un score d’exposition qui réunit catastrophes passées, chaleur future et radon.'],
  ] },
  { titre: 'À quelle commune ressemble-t-elle ?', cartes: [
    ['famille', 'Des familles de communes qui se ressemblent : villes de locataires, petites villes aisées, rural touristique, rural en déclin, etc.'],
  ] },
];

type Avance = 'hexagone' | 'croiser' | 'temps' | 'iris';
const AVANCEES: [Avance, string, string][] = [
  ['hexagone', 'Carte en hexagones', 'Des cases de même taille : la carte n’est plus dominée par les grandes communes rurales.'],
  ['croiser', 'Croiser deux cartes', 'Deux indicateurs à la fois, sur neuf couleurs : par exemple le reste à vivre et le niveau de vie.'],
  ['temps', 'Remonter le temps', 'Les prix au m² année par année, avec lecture automatique.'],
  ['iris', 'Voir les quartiers', 'Dans les grandes villes, le niveau de vie quartier par quartier (IRIS).'],
];

const sansAccents = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export function renduCatalogue(): string {
  const debut = anneesDvf()[0];
  return `<header class="fiche-tete"><p class="surtitre">Toutes les cartes</p><h2 id="tiroir-titre" tabindex="-1">Que voulez-vous savoir ?</h2></header>
  <div class="recherche cat-recherche">
    <label for="cat-filtre" class="visuel-masque">Chercher une carte</label>
    <input type="search" id="cat-filtre" placeholder="Médecins, loyer, chaleur…" autocomplete="off" spellcheck="false" />
  </div>
  <p class="note" id="cat-vide" role="status" hidden>Aucune carte ne correspond.</p>
  ${QUESTIONS.map((q) => `<section class="cat-question">
    <h3>${esc(q.titre)}</h3>
    <ul class="cat-liste">${q.cartes.map(([id, phrase]) => `<li data-texte="${esc(sansAccents(`${INDICATEURS[id].court} ${phrase} ${q.titre}`))}">
      <button type="button" data-carte="${id}" aria-current="${id === etat.indicateur}"><b>${esc(INDICATEURS[id].court)}</b><span>${esc(phrase)}</span></button></li>`).join('')}</ul>
  </section>`).join('')}
  <section class="cat-question">
    <h3>Autres façons de voir la carte</h3>
    <ul class="cat-liste">${AVANCEES.filter(([a]) => a !== 'temps' || debut).map(([a, titre, phrase]) => `<li data-texte="${esc(sansAccents(`${titre} ${phrase}`))}">
      <button type="button" data-avance="${a}"><b>${esc(titre)}</b><span>${esc(a === 'temps' ? `${phrase.slice(0, -1)}, depuis ${debut}.` : phrase)}</span></button></li>`).join('')}</ul>
  </section>`;
}

/** Filtre la liste sans la redessiner (le champ garde le focus). */
export function filtrerCatalogue(zone: HTMLElement, texte: string) {
  const mots = sansAccents(texte).split(/\s+/).filter(Boolean);
  let n = 0;
  zone.querySelectorAll<HTMLElement>('.cat-question').forEach((s) => {
    let visibles = 0;
    s.querySelectorAll<HTMLElement>('li').forEach((li) => {
      const ok = mots.every((m) => li.dataset.texte!.includes(m));
      li.hidden = !ok;
      if (ok) visibles++;
    });
    s.hidden = !visibles;
    n += visibles;
  });
  $('cat-vide').hidden = n > 0;
}

/** Indicateur, croisement et année appliqués ensemble, une fois leurs colonnes chargées. */
async function appliquer(ind: IndicateurId, croiser: IndicateurId | null, annee: number | null) {
  await assurerColonnes(ind, etat.params.salaireMode, croiser, annee);
  arreterLecture();
  etat.indicateur = ind;
  etat.croiser = croiser;
  etat.annee = annee;
  $<HTMLSelectElement>('indicateur').value = ind;
  majValeurs();
  synchroniserUrl();
}

/** Affiche la carte choisie ; un croisement en cours est gardé s'il porte sur un autre indicateur. */
export async function choisirCarte(id: IndicateurId) {
  evenement(`indicateur/${id}`);
  evenement('catalogue/carte');
  await appliquer(id, etat.croiser === id || INDICATEURS[id].categoriel ? null : etat.croiser, null);
}

/** Vues avancées : le même résultat que les réglages de la légende. */
export async function choisirAvance(a: Avance) {
  evenement(`catalogue/${a}`);
  if (a === 'hexagone') {
    await choisirNiveau('hexagone', () => { majValeurs(); synchroniserUrl(); });
  } else if (a === 'croiser') {
    // Une carte de familles (catégories) ne se croise pas : le reste à vivre la remplace.
    const ind: IndicateurId = INDICATEURS[etat.indicateur].categoriel ? 'rav' : etat.indicateur;
    await appliquer(ind, ind === 'revenu' ? 'rav' : 'revenu', null);
  } else if (a === 'temps') {
    await appliquer('achat', null, anneesDvf()[0]);
  } else {
    // Quartiers : niveau de vie, sans croisement, sur une grande ville (les IRIS apparaissent au zoom).
    if (etat.niveau !== 'auto') await choisirNiveau('auto', () => undefined);
    await appliquer('revenu', null, null);
    carte.flyTo([4.835, 45.758], SEUIL_ZOOM_IRIS + 0.6);
  }
}
