// Bloc « Méthode et sources » : le calcul, les données (avec leur couverture réelle), les choix et les limites.
import { etat, esc } from './etat';
import { entier, pct } from './format';
import { surfaceHex } from './hexagones';
import { SEUIL_T12_M2 } from './calc';
import { INDICES, SEUIL_POIDS, centilesVariable, correlation, scores, poidsDe } from './indices';
import { ABATTEMENT, BAREME, DECOTE, DECOTE_COUPLE, PLAFOND_QF, SEUIL_RECOUVREMENT } from './impot';
import { BAREME as AL, BAREME_DEPUIS } from './aides-logement';
const dateFr = (d: string) => new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

const lien = (url: string, txt: string) => `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(txt)}</a>`;

function couverture(): Record<string, { n: number; total: number }> {
  const c = etat.communes;
  if (!c) return {};
  const total = c.code.length;
  const compte = (col: (number | null)[]) => ({ n: col.filter((v) => v != null).length, total });
  const carb = { n: c.dep.filter((d) => etat.depByCode.get(d)?.carburant?.gazole != null).length, total };
  const frag = { n: c.fa.filter((v) => v != null && v > 0).length, total: c.fa.filter((v) => v != null).length };
  const vide = { n: 0, total };
  return { apl: c.apl ? compte(c.apl) : vide, fib: c.fib ? compte(c.fib) : vide, gar: c.gar ? compte(c.gar) : vide, jtc: c.jtc ? compte(c.jtc) : vide, rad: c.rad ? compte(c.rad) : vide,
    cho: c.cho ? compte(c.cho) : vide, za: c.za ? compte(c.za) : vide, loyer: compte(c.la), pa: compte(c.pa), pm: compte(c.pm), rev: compte(c.rev), sal: compte(c.sal), carb, tf: { n: etat.meta.couverture?.tfpb ?? 0, total }, frag,
    ...Object.fromEntries((['pf', 'tmo', 'eau', 'pxe', 'cam', 'dpe', 'con', 'cre', 'irv'] as const).map((k) => [k, c[k] ? compte(c[k]!) : vide])) };
}

/** Indices : variables, sens, poids, couverture et corrélations entre variables d'un même indice. */
function methodeIndices(): string {
  const c = etat.communes;
  if (!c) return '';
  const nf = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return INDICES.map((ind) => {
    const ps = ind.variables.map((v) => centilesVariable(c, ind, v));
    const n = Array.from(scores(c, ind.id)).filter((x) => !Number.isNaN(x)).length;
    const paires: string[] = [];
    for (let a = 0; a < ps.length; a++) for (let b = a + 1; b < ps.length; b++) {
      const r = correlation(ps[a], ps[b]);
      paires.push(`${esc(ind.variables[a].lib.toLowerCase())} / ${esc(ind.variables[b].lib.toLowerCase())} : ${r == null ? 'non calculable' : nf.format(r)}`);
    }
    return `<dt>${esc(ind.court)}</dt><dd>${esc(ind.note)} Variables : ${ind.variables.map((v) => `${esc(v.lib.toLowerCase())} (${v.sens > 0 ? (ind.risque ? 'plus = plus exposé' : 'plus = mieux') : (ind.risque ? 'moins = plus exposé' : 'moins = mieux')}, poids ${poidsDe(ind.id, v.id)})`).join(' ; ')}.
      ${ind.geometrique ? 'Moyenne géométrique des rangs.' : 'Moyenne arithmétique des rangs.'} Score calculé pour ${entier(n)} communes sur ${entier(c.code.length)}.
      Corrélations de rang entre variables : ${paires.join(' ; ')}.</dd>`;
  }).join('');
}

export function renduMethode(): string {
  const m = etat.meta;
  const s = m.sources;
  const cov = couverture();
  const cv = (k: string) => (cov[k] ? `${entier(cov[k].n)} communes sur ${entier(cov[k].total)} (${pct((cov[k].n / cov[k].total) * 100)})` : '');
  const z = m.panier.zones;
  const base = m.panier.base_par_defaut;
  const f = s.loyers.fragilite;

  return `
  <article class="methode-article">
    <p class="kicker">Méthode et sources</p>
    <h2 id="methode-titre">Comment ce reste à vivre est calculé</h2>
    <p class="chapo">Toutes les valeurs viennent de données publiques ouvertes. Quand une donnée manque, la carte l’affiche comme <em>donnée indisponible</em> : elle n’est jamais estimée en silence.</p>

    <h3>Le calcul</h3>
    <p class="formule">Reste à vivre = salaires nets du ménage − impôt sur le revenu − loyer estimé + aides au logement estimées − carburant − dépenses courantes ajustées selon la zone et la taille du ménage</p>
    <ul>
      <li><strong>Loyer estimé</strong> = surface × loyer d’annonce au m² de la commune (charges comprises). Indicateur « appartement T1-T2 » sous ${SEUIL_T12_M2} m², « T3 et plus » à partir de ${SEUIL_T12_M2} m², « maison » pour une maison.</li>
      <li><strong>Ménage</strong> = une personne seule ou un couple, avec ou sans enfants à charge (réglage « Votre ménage »). Par défaut : une personne seule sans enfant.</li>
      <li><strong>Salaires</strong> = ceux que vous saisissez (le vôtre et, en couple, celui de votre conjoint), ou, en mode « salaire des emplois locaux », le salaire net mensuel moyen des emplois situés dans chaque commune, pour chaque adulte qui travaille.</li>
      <li><strong>Impôt sur le revenu</strong> = douzième de l’impôt annuel du foyer, composé de salariés du secteur privé (un couple est supposé marié ou pacsé, donc imposé ensemble). Parts : 1 pour une personne seule, 2 pour un couple, ½ part pour chacun des deux premiers enfants et 1 part à partir du troisième, ½ part de plus pour un parent isolé ; l’avantage des parts d’enfants est plafonné (${entier(PLAFOND_QF.demiPart)} € par demi-part, ${entier(PLAFOND_QF.parentIsole)} € pour la première part d’un parent isolé). Chaque salaire net est converti en net imposable (ajout de la CSG non déductible et de la CRDS, à partir du brut reconstitué avec les taux de cotisation 2026), puis on applique la déduction forfaitaire de 10 % (au moins ${entier(ABATTEMENT.min)} €, au plus ${entier(ABATTEMENT.max)} € par an), le barème ${BAREME.map(([h, t], k) => `${pct(t * 100, 0)} ${k === BAREME.length - 1 ? 'au-delà' : `jusqu’à ${entier(h)} €`}`).join(', ')}, et la décote (${entier(DECOTE.forfait)} € − ${String(DECOTE.taux * 100).replace('.', ',')} % de l’impôt brut, si celui-ci ne dépasse pas ${entier(DECOTE.plafond)} € ; pour un couple, ${entier(DECOTE_COUPLE.forfait)} € − ${String(DECOTE_COUPLE.taux * 100).replace('.', ',')} %, jusqu’à ${entier(DECOTE_COUPLE.plafond)} €). Un impôt inférieur à ${SEUIL_RECOUVREMENT} € n’est pas dû. Désactivable dans « Hypothèses de calcul ».</li>
      <li><strong>Aides au logement</strong> = allocation de logement d’un locataire du parc privé, logement non meublé, selon le barème national en vigueur depuis le ${new Date(BAREME_DEPUIS).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })} : loyer retenu dans la limite d’un plafond qui dépend de la zone (1, 2 ou 3) et du ménage (par exemple ${AL.plafonds[1][0].toLocaleString('fr-FR')} € pour une personne seule en zone 1, ${AL.plafonds[3][0].toLocaleString('fr-FR')} € en zone 3), plus un forfait de charges (${AL.charges.metropole[0].toLocaleString('fr-FR')} €, et ${AL.charges.metropole[1].toLocaleString('fr-FR')} € par enfant), moins une participation personnelle : la plus élevée de ${pct(AL.p0.taux * 100, 1)} du loyer et des charges retenus et de ${AL.p0.forfait.toLocaleString('fr-FR')} €, plus un taux (selon le ménage et le rapport entre le loyer et celui de référence) appliqué aux ressources annuelles au-delà d’un abattement (${entier(AL.r0[0])} € pour une personne seule). Les ressources sont les salaires imposables de douze mois moins 10 %, arrondies à la centaine supérieure. L’aide baisse puis s’annule quand le loyer dépasse ${AL.degressivite[2].degr.toLocaleString('fr-FR')} à ${AL.degressivite[1].suppr.toLocaleString('fr-FR')} fois le plafond ; on retire ensuite ${AL.minoration} € et la CRDS (0,5 %) ; rien n’est versé sous ${AL.seuilVersement} €. Le loyer estimé comprend les charges : il sert tel quel pour cette baisse, ce qui peut minorer un peu l’aide. Non estimées à Mayotte (barème propre), ni outre-mer pour un ménage d’un enfant (abattement en vigueur non vérifié). Paramètres : ${lien('https://www.legifrance.gouv.fr/loda/id/JORFTEXT000039160721', 'arrêté du 27 septembre 2019 modifié')}, repris d’${lien('https://github.com/openfisca/openfisca-france', 'OpenFisca-France')}, modèle ouvert de calcul des prestations ; montant exact : ${lien('https://www.service-public.gouv.fr/particuliers/vosdroits/F12006', 'simulateur officiel')}. Désactivable dans « Hypothèses de calcul ».</li>
      <li><strong>Carburant</strong> = kilomètres par mois × consommation (6,5 L/100 km par défaut, réglable) × prix médian du carburant choisi dans le département. Avec un lieu de travail, les kilomètres du mois comprennent l’aller-retour en voiture depuis chaque commune, multiplié par le nombre de jours de trajet.</li>
      <li><strong>Dépenses courantes</strong> = montant de base d’une personne seule (${entier(base.valeur_mensuelle_eur)} € par mois par défaut, réglable) × (1 + écart de prix hors loyers de la zone) × unités de consommation du ménage. L’échelle de l’Insee (dite de l’OCDE modifiée) compte 1 unité pour le premier adulte, 0,5 pour le second et 0,3 par enfant de moins de 14 ans : un couple avec deux jeunes enfants dépense 2,1 fois ce que dépense une personne seule pour le même niveau de vie.</li>
      <li><strong>Capacité d’achat</strong> = ce que le ménage peut emprunter avec une mensualité égale à ${m.credit ? pct(m.credit.taux_effort_max * 100, 0) : '35 %'} de ses revenus nets, sur la durée choisie (${m.credit?.duree_max_ans ?? 25} ans au plus), au taux moyen des crédits nouveaux à l’habitat${m.credit ? ` (${String(m.credit.taux).replace('.', ',')} % en ${new Date(`${m.credit.mois}-15`).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })})` : ''}, plus l’apport. Rapportée au prix médian au m², elle donne la <strong>surface achetable</strong>. Les <strong>années de revenus</strong> divisent le prix estimé de votre logement par les revenus nets annuels du ménage.</li>
      <li><strong>Couleur</strong> : écart entre le reste à vivre de la commune et celui de la référence (votre « chez moi », ou à défaut la commune où vit le Français médian, pondération par la population). Les autres indicateurs (loyers, prix, salaires, revenus) se choisissent dans la liste au-dessus de la carte.</li>
      <li>En vue nationale, chaque département agrège ses communes : loyers moyens pondérés par la population, coefficient de prix pondéré par la population de chaque zone, aides au logement moyennes des zones des aides pondérées par leur population.</li>
    </ul>

    <h3>Les données</h3>
    <p>Éditions utilisées, date où chacune a été repérée et prochaines publications attendues : <a href="${import.meta.env.BASE_URL.replace(/\/?$/, '/')}calendrier/">calendrier des données</a>.</p>
    <dl class="sources">
      <dt>Loyers</dt>
      <dd>${lien(s.loyers.page, s.loyers.titre)} — ${esc(s.loyers.producteur)}. <strong>« ${esc(s.loyers.mention)} »</strong>. Géographie : ${esc(s.loyers.geographie)}. Couverture : ${cv('loyer')}.
        Une estimation est signalée <em>fragile</em> si le R² ajusté du modèle est inférieur à ${String(f.r2_min).replace('.', ',')} ou si l’intervalle de prédiction est large (borne haute ≥ ${f.ratio_ip_max} × borne basse) : badge appuyé ; ou s’il y a moins de ${f.nbobs_min} annonces dans la commune : badge discret. ${cov.frag ? `${pct((cov.frag.n / cov.frag.total) * 100)} des estimations d’appartement sont concernées, le plus souvent faute d’annonces dans les petites communes.` : ''}</dd>
      <dt>Prix de vente</dt>
      <dd>${lien(s.achat.page, s.achat.titre)} — ${esc(s.achat.producteur)}. Années ${s.achat.annees.join(' et ')}. ${esc(s.achat.regle)} Médiane publiée seulement à partir de ${s.achat.min_ventes} ventes ; prix au m² retenus entre ${entier(s.achat.bornes.prix_m2_min)} et ${entier(s.achat.bornes.prix_m2_max)} €. Couverture : appartements ${cv('pa')} ; maisons ${cv('pm')}. DVF ne couvre ni la Moselle, ni le Bas-Rhin, ni le Haut-Rhin (la publicité foncière y relève du livre foncier, géré à part), ni Mayotte : les prix de vente y sont indisponibles. La fiche donne aussi le prix médian d’un bien vendu et sa surface médiane (médianes calculées séparément), et le prix estimé de votre logement (surface × prix médian au m², hors frais de notaire).</dd>
      <dt>Salaires</dt>
      <dd>${s.salaires ? `${lien(s.salaires.page, s.salaires.titre)} — ${esc(s.salaires.producteur)}. ${esc(s.salaires.libelle)}. Couverture : ${cv('sal')}. Données ${esc(s.salaires.annee ?? '')}, extraites de la ${lien(s.salaires.page_fichier, 'base du dossier complet')} (${esc(s.salaires.fichier)}). Quand la commune n’est pas publiée (secret statistique, le plus souvent faute de salariés en nombre suffisant), le mode « salaire des emplois locaux » utilise la moyenne de l’${lien(s.salaires.epci_page, 'intercommunalité')}, sinon celle du département, et l’indique dans l’info-bulle et la fiche.` : 'donnée indisponible'}</dd>
      ${s.credit ? `<dt>Crédit immobilier</dt>
      <dd>${lien(s.credit.page, s.credit.titre)} — ${esc(s.credit.producteur)}, série ${esc(s.credit.serie)}. ${s.hcsf ? `${lien(s.hcsf.page, s.hcsf.titre)} : ${esc(s.hcsf.regle)}` : ''}</dd>` : ''}
      ${s.recensement ? `<dt>Logement, emploi et population</dt>
      <dd>${lien(s.recensement.page, s.recensement.titre)} — ${esc(s.recensement.producteur)}, recensement ${s.recensement.annee} (enquêtes annuelles de ${s.recensement.annee - 2} à ${s.recensement.annee + 2})${s.recensement.precedent ? `, évolutions depuis le recensement ${s.recensement.precedent}` : ''}. ${Object.values(s.recensement.definitions ?? {}).map((x) => esc(String(x))).join(' ')} Couverture : ${cv('cho')} (Mayotte, recensée selon d’autres modalités, et les communes sans habitants n’ont pas de valeur).</dd>` : ''}
      ${s.apl ? `<dt>Services du quotidien</dt>
      <dd>${lien(s.apl.page, s.apl.titre)} — ${esc(s.apl.producteur)}, ${s.apl.annee}. ${esc(s.apl.definition)} Moyenne France pondérée par la population standardisée, comme le recommande la DREES. Couverture : ${cv('apl')} (Mayotte non couverte).
        ${s.bpe ? `${lien(s.bpe.page, s.bpe.titre)} — ${esc(s.bpe.producteur)} : nombre d’équipements dans la commune (médecin généraliste, pharmacie, supermarché ou hypermarché, boulangerie, école, collège, lycée, poste, urgences) et, à défaut, distance à vol d’oiseau entre le point intérieur de la commune et l’équipement le plus proche. La distance réelle par la route est plus longue.` : ''}
        ${s.fibre ? `${lien(s.fibre.page, s.fibre.titre)} — ${esc(s.fibre.producteur)}, ${esc(s.fibre.trimestre ?? '')}. ${esc(s.fibre.definition)} Couverture : ${cv('fib')}.` : ''}</dd>` : ''}
      ${s.catnat ? `<dt>Risques et climat</dt>
      <dd>${lien(s.catnat.page, s.catnat.titre)} — ${esc(s.catnat.producteur)}, arrêtés de ${s.catnat.premier} à ${s.catnat.dernier}. ${esc(s.catnat.definition)} Les arrêtés « sécheresse » concernent les dégâts dus au retrait-gonflement des argiles. Paris, Lyon et Marseille : valeur de la commune entière pour chaque arrondissement.
        ${s.radon ? `${lien(s.radon.page, s.radon.titre)} — ${esc(s.radon.producteur)}. ${esc(s.radon.definition)} Couverture : ${cv('rad')}.` : ''}
        ${s.chaleur ? `${lien(s.chaleur.page, s.chaleur.titre)} — ${esc(s.chaleur.producteur)}. ${esc(s.chaleur.definition)} Ce sont des projections climatiques, pas des observations. Couverture : ${cv('jtc')}.` : ''}</dd>` : ''}
      ${s.air ? `<dt>Air, eau et climat actuel</dt>
      <dd>${lien(s.air.page, s.air.titre)} — ${esc(s.air.producteur)}, ${s.air.annee}. ${esc(s.air.definition)} Indicateur publié par Ecolab « en cours de revue ». Couverture : ${cv('pf')}.
        ${s.eau ? `${lien(s.eau.page, s.eau.titre)} — ${esc(s.eau.producteur)}, ${s.eau.annee}. ${esc(s.eau.definition)} Quand plusieurs réseaux desservent la commune, le plus faible taux est retenu. Couverture : ${cv('eau')}.` : ''}
        ${s.prix_eau ? `${lien(s.prix_eau.page, s.prix_eau.titre)} — ${esc(s.prix_eau.producteur)}, exercice ${s.prix_eau.annee} (prix au 1er janvier ${s.prix_eau.annee + 1}). ${esc(s.prix_eau.definition)} Moyenne simple des services quand la commune en a plusieurs. Couverture : ${cv('pxe')} ; les services qui ne déclarent pas leur prix n’ont pas de valeur.` : ''}
        ${s.temperature ? `${lien(s.temperature.page, s.temperature.titre)} — ${esc(s.temperature.producteur)}. ${esc(s.temperature.definition)} ${s.gel ? esc(s.gel.definition) : ''} Couverture : ${cv('tmo')} (Hexagone et Corse).` : ''}</dd>` : ''}
      ${s.delinquance ? `<dt>Délinquance enregistrée</dt>
      <dd>${lien(s.delinquance.page, s.delinquance.titre)} — ${esc(s.delinquance.producteur)}, ${s.delinquance.annee}. ${esc(s.delinquance.definition)} Indicateurs retenus : ${(s.delinquance.indicateurs as [string, string][]).map(([, l]) => esc(l.toLowerCase())).join(', ')}. Une commune dont un indicateur compte moins de 5 faits sur l’une des trois dernières années n’est pas diffusée (secret statistique) : elle est grise sur la carte, et non comptée comme sans délit. Taux France : faits de toutes les communes, non diffusées comprises. Couverture des cambriolages : ${cv('cam')}.</dd>` : ''}
      ${s.dpe ? `<dt>Logement : énergie et construction</dt>
      <dd>${lien(s.dpe.page, s.dpe.titre)} — ${esc(s.dpe.producteur)}, extraction du ${dateFr(s.dpe.extrait)} (${entier(s.dpe.total)} diagnostics). ${esc(s.dpe.definition)} Seuls les logements diagnostiqués (vente, location, construction) sont comptés : ce n’est pas tout le parc. Valeur affichée à partir de ${s.dpe.min} diagnostics. Couverture : ${cv('dpe')}.
        ${s.construction ? `${lien(s.construction.page, s.construction.titre)} — ${esc(s.construction.producteur)}, ${s.construction.debut}-${s.construction.fin}. ${esc(s.construction.definition)} Couverture : ${cv('con')}.` : ''}</dd>` : ''}
      ${s.creations ? `<dt>Créations d’entreprises</dt>
      <dd>${lien(s.creations.page, s.creations.titre)} — ${esc(s.creations.producteur)}, ${s.creations.annee}. ${esc(s.creations.definition)} Couverture : ${cv('cre')}.</dd>` : ''}
      ${s.irve ? `<dt>Bornes de recharge</dt>
      <dd>${lien(s.irve.page, s.irve.titre)} — ${esc(s.irve.producteur)}${s.irve.maj ? `, mise à jour du ${dateFr(s.irve.maj)}` : ''} : ${entier(s.irve.points)} points de charge dans ${entier(s.irve.stations)} stations. ${esc(s.irve.definition)} Distance à vol d’oiseau depuis le point intérieur de la commune. Paris, Lyon et Marseille : distance seulement, la localisation des points par arrondissement étant peu fiable. Couverture : ${cv('irv')}.</dd>` : ''}
      ${s.gares ? `<dt>Mobilité</dt>
      <dd>${lien(s.gares.page, s.gares.titre)} — ${esc(s.gares.producteur)}, horaires du ${new Date(s.gares.debut).toLocaleDateString('fr-FR')} au ${new Date(s.gares.fin).toLocaleDateString('fr-FR')}, jour de référence : mardi ${new Date(s.gares.jour).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}. ${esc(s.gares.definition)}${s.gares_idf ? ` ${lien(s.gares_idf.page, s.gares_idf.titre)} — ${esc(s.gares_idf.producteur)}, horaires du ${new Date(s.gares_idf.debut).toLocaleDateString('fr-FR')} au ${new Date(s.gares_idf.fin).toLocaleDateString('fr-FR')}, ${s.gares_idf.mardis?.length ?? 0} mardis ; ${entier(s.gares_idf.gares)} gares, dont ${entier(s.gares_idf.fusionnees)} déjà présentes dans les horaires SNCF. ${esc(s.gares_idf.definition)}` : ''} Distance à vol d’oiseau depuis le point intérieur de la commune, jusqu’à 150 km. Couverture : ${cv('gar')}. Les modes de transport domicile-travail viennent du recensement.</dd>` : ''}
      <dt>Composition du ménage</dt>
      <dd>${lien('https://www.insee.fr/fr/metadonnees/definition/c1802', 'Insee, définition des unités de consommation')} ; ${lien('https://www.service-public.gouv.fr/particuliers/vosdroits/F2705', 'Service-Public.fr, quotient familial d’un couple')}.</dd>
      <dt>Impôt sur le revenu</dt>
      <dd>Barème et décote de la loi de finances pour 2026, applicables aux revenus de 2025, le barème le plus récent publié : ${lien('https://www.service-public.gouv.fr/particuliers/vosdroits/F34328', 'Service-Public.fr, calcul de l’impôt')} ; ${lien('https://www.service-public.gouv.fr/particuliers/vosdroits/F1989', 'déduction forfaitaire de 10 %')} ; ${lien('https://www.service-public.gouv.fr/particuliers/vosdroits/F2302', 'cotisations salariales du secteur privé')} ; ${lien('https://www.service-public.gouv.fr/particuliers/vosdroits/F2971', 'CSG et CRDS')}.</dd>
      <dt>Revenus</dt>
      <dd>${lien(s.revenu.page, s.revenu.titre)} — ${esc(s.revenu.producteur)}. ${esc(s.revenu.libelle)}. Couverture : ${cv('rev')} (secret statistique pour les petites communes ; Filosofi 2023 ne couvre pas la Guadeloupe, la Martinique, la Guyane ni Mayotte).</dd>
      <dt>Carburants</dt>
      <dd>${lien(s.carburants.page, s.carburants.titre)} — ${esc(s.carburants.producteur)}. Prix médian par département des relevés postérieurs au ${esc(s.carburants.depuis)} (extraction du ${esc(s.carburants.date)}). Le flux ne contient pas les stations d’outre-mer : le carburant y est indisponible dès que des kilomètres sont saisis. La Corse ne vend pas de SP95-E10 : le SP95 est alors affiché sous son propre nom. Couverture : ${cv('carb')}.</dd>
      <dt>Écarts de prix</dt>
      <dd>${esc(m.panier.enquete)}. ${Object.values(z).filter((x) => x.url).map((x) => `${esc(x.libelle)} : ${x.ecart_pct > 0 ? '+' : ''}${pct(x.ecart_pct)} (${lien(x.url!, 'source')})`).join(' · ')}. Province : référence (0 %). La « région parisienne » de l’Insee est l’unité urbaine de Paris, pas toute l’Île-de-France.</dd>
      <dt>Dépenses courantes par défaut</dt>
      <dd>${esc(base.libelle)} : ${esc(base.calcul)} Sources : ${base.sources.map((x) => lien(x.url, x.titre)).join(' ; ')}.</dd>
      ${s.zonage_abc ? `<dt>Zonage A/B/C</dt>
      <dd>${lien(s.zonage_abc.page, s.zonage_abc.titre)} — ${esc(s.zonage_abc.producteur)}${s.zonage_abc.vigueur ? `, en vigueur depuis le ${esc(s.zonage_abc.vigueur)}` : ''}. ${esc(s.zonage_abc.definition)}</dd>` : ''}
      ${s.zonage_apl ? `<dt>Zones des aides au logement</dt>
      <dd>${lien(s.zonage_apl.page, s.zonage_apl.titre)} — ${esc(s.zonage_apl.producteur)}. ${esc(s.zonage_apl.definition)} Codes rattachés à la géographie 2025${s.zonage_apl.mixtes?.length ? ` ; ${s.zonage_apl.mixtes.length} communes nouvelles à cheval sur plusieurs zones (${esc(s.zonage_apl.mixtes.join(', '))}) : l’aide n’y est retenue que si elle est la même dans chacune, sinon elle est indisponible` : ''}. Couverture : ${cv('za')}.</dd>` : ''}
      ${s.zones_tendues ? `<dt>Zones tendues</dt>
      <dd>${lien(s.zones_tendues.page, s.zones_tendues.titre)} — ${esc(s.zones_tendues.producteur)}. ${esc(s.zones_tendues.definition)}${s.zones_tendues.rattaches?.length ? ` Codes de communes fusionnées depuis la liste, rattachés à leur commune actuelle : ${esc(s.zones_tendues.rattaches.join(', '))}.` : ''}</dd>` : ''}
      ${s.encadrement ? `<dt>Encadrement des loyers</dt>
      <dd>${lien(s.encadrement.page, s.encadrement.titre)} — ${esc(s.encadrement.producteur)}, page vérifiée par Service-Public.fr le ${new Date(s.encadrement.page_verifiee_le).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}, liste recopiée le ${new Date(s.encadrement.verifie_le).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}. ${s.encadrement.notes.map((n: string) => esc(n)).join(' ')}</dd>` : ''}
      <dt>Taxe foncière</dt>
      <dd>${lien(s.taxe_fonciere.page, s.taxe_fonciere.titre)} — ${esc(s.taxe_fonciere.producteur)}, ${s.taxe_fonciere.annee}. Taux affichés à titre indicatif, non comptés dans le reste à vivre. Couverture : ${cv('tf')}.</dd>
      <dt>Population et géographie</dt>
      <dd>${lien(s.population.page, s.population.titre)} ; ${lien(s.unites_urbaines.page, s.unites_urbaines.titre)} ; ${lien(s.contours.page, s.contours.titre)}. Les données sont jointes par code Insee, en géographie au 1er janvier 2025 ; Paris, Lyon et Marseille sont découpés en arrondissements.</dd>
      <dt>Régions et intercommunalités</dt>
      <dd>Rattachement des communes aux intercommunalités : ${lien(s.salaires.epci_page ?? 'https://www.insee.fr/fr/information/2510634', 'composition communale des EPCI')} (Insee). Contours des intercommunalités obtenus en réunissant ceux de leurs communes. La valeur d’une intercommunalité est la moyenne de ses communes pondérée par leur population ; celle d’une région, la moyenne de ses départements pondérée de même. Ces moyennes situent un territoire mais masquent les écarts entre ses communes.</dd>
      ${s.iris ? `<dt>Quartiers (IRIS)</dt>
      <dd>${lien(s.iris.page, s.iris.titre)} — ${esc(s.iris.producteur)}, via le service de la Géoplateforme. ${esc(s.iris.definition)} Ici, ${entier(s.iris.iris)} IRIS dans les ${entier(s.iris.communes)} communes et arrondissements d’au moins ${entier(s.iris.seuil)} habitants, affichés en zoomant pour le niveau de vie médian, le chômage, les propriétaires, les logements sociaux et la vacance.
        ${lien(s.iris.revenus.page, s.iris.revenus.titre)} — ${esc(s.iris.revenus.producteur)}. ${esc(s.iris.revenus.definition)} Valeurs ${s.iris.filosofi}, dans la géographie des IRIS de l’époque : un IRIS redécoupé depuis n’a pas de valeur. Niveau de vie connu pour ${entier(s.iris.couverture.rev)} IRIS.
        ${lien(s.iris.logement.page, s.iris.logement.titre)} et ${lien(s.iris.activite.page, s.iris.activite.titre)} — ${esc(s.iris.logement.producteur)}, ${s.iris.recensement} : parts calculées comme pour les communes (chômage au sens du recensement, 15-64 ans). Ces petits effectifs sont issus de sondages : un écart de quelques points entre deux quartiers n’est pas significatif.</dd>` : ''}
      <dt>Vue en hexagones</dt>
      <dd>La France est découpée en hexagones de même surface : environ ${entier(surfaceHex(12))} km² en vue d’ensemble, ${entier(surfaceHex(5))} km² puis ${entier(surfaceHex(2.5))} km² en zoomant. Chaque commune est rattachée à l’hexagone qui contient son point de référence (une commune étendue n’est comptée que dans un seul) ; la valeur d’un hexagone est la moyenne de ses communes pondérée par la population. Contrairement aux communes, qui vont de moins d’un km² à plus de 700 km², ces cellules donnent le même poids visuel à chaque portion de territoire. La grille suit la projection de la carte : la surface est exacte au centre de l’Hexagone, à 10 % près entre le nord et le sud, plus petite outre-mer. Un hexagone sans habitant n’a pas de valeur.</dd>
      <dt>Prix d’achat année par année</dt>
      <dd>Médiane des prix au m² des ventes DVF de chaque année (${(s.achat?.toutes ?? []).join(', ')}), avec la même règle que pour la période récente ; une année comptant moins de ${s.achat?.min_ventes ?? 10} ventes dans la commune n’a pas de valeur. Les couleurs utilisent les mêmes seuils pour toutes les années (septiles de l’ensemble des prix annuels des communes), si bien qu’une commune qui change de couleur a changé de prix. Prix de chaque année, sans correction de l’inflation.</dd>
      <dt>Carte croisée (deux indicateurs)</dt>
      <dd>Chaque indicateur est coupé en trois classes de même effectif (terciles des communes) : bas, moyen, élevé. Les neuf croisements reçoivent chacun une couleur ; l’indicateur principal fonce vers le vert, l’indicateur croisé vers le violet, les deux ensemble vers le bleu sombre. Palette construite pour rester lisible avec une vision des couleurs atypique ; chaque case de la légende donne son nombre de communes, et l’info-bulle nomme les deux classes. Une commune où l’une des deux valeurs manque est grisée.</dd>
      <dt>Communes similaires</dt>
      <dd>Dans la fiche, les communes les plus proches sur dix caractéristiques : population (échelle logarithmique), niveau de vie médian, taux de chômage, emplois pour 100 actifs occupés, part de propriétaires, part de résidences secondaires, accès aux médecins généralistes, distance à une gare (échelle logarithmique), évolution de la population et jours très chauds en 2050. Chaque caractéristique est centrée et réduite (écart à la moyenne des communes divisé par l’écart-type), puis la distance est l’écart quadratique moyen sur les caractéristiques connues à la fois pour les deux communes, à poids égaux (au moins sept sur dix). Le reste à vivre et les prix n’entrent pas dans le calcul : ils permettent justement de comparer des communes qui se ressemblent par ailleurs.</dd>
      <dt>Indices synthétiques (méthode commune)</dt>
      <dd>Chaque variable est transformée en rang centile orienté : la part des communes qui font moins bien (les ex aequo comptent pour moitié). Un 72 se lit « mieux placée que 72 % des communes » ; le rang résiste aux valeurs extrêmes. Le score d’un indice est la moyenne des rangs de ses variables avec les poids affichés (1 par défaut, réglables de 0 à 3 dans la fiche) ; il n’est calculé que si au moins ${Math.round(SEUIL_POIDS * 100)} % du poids est renseigné, et marqué « partiel » en dessous de 100 %. Aucune valeur manquante n’est remplacée. Le rang d’une commune est donné parmi les communes de même taille (au choix : du département, ou de France), avec une fourchette : les poids varient au hasard de ±20 % cent fois, et la fourchette couvre 90 % des rangs obtenus. Sur la carte, la valeur d’un département est la moyenne des scores de ses communes pondérée par la population. Les indices ne s’additionnent pas en une note unique : il n’y a pas de « meilleure commune de France ».</dd>
      ${methodeIndices()}
      <dt>Familles de communes (typologie)</dt>
      <dd>Regroupement des communes en ${m.typologie?.k ?? 8} familles par k-moyennes sur ${m.typologie ? m.typologie.variables.map((v) => esc(v.lib)).join(', ') : 'onze caractéristiques'}. La population, les écarts à une gare, les emplois, les résidences secondaires et les prix sont pris en logarithme ; chaque caractéristique est centrée, réduite et écrêtée à ±3 écarts-types, pour que quelques valeurs extrêmes ne forment pas une famille à elles seules. Une commune dont moins de ${m.typologie?.min_connues ?? 8} caractéristiques sont connues n’est rangée dans aucune famille. Le calcul est déterministe (graine fixe, meilleur de six essais). Le nom de chaque famille est produit automatiquement : la taille de sa commune médiane, puis ses deux traits les plus éloignés de la moyenne ; la fiche donne le profil complet. Sur la carte, huit teintes ne peuvent pas toutes se distinguer pour une vision des couleurs atypique : la légende nomme chaque famille et permet de n’en montrer qu’une.</dd>
      <dt>Lieu de travail et temps de trajet</dt>
      <dd>${s.trajets ? `Temps et distances en voiture calculés avec ${lien('https://project-osrm.org/', 'OSRM')} (Open Source Routing Machine, profil voiture) sur le réseau routier ${lien(s.trajets.page, 'OpenStreetMap')} (${esc(s.trajets.licence)})${s.trajets.osm_date ? `, extrait du ${esc(dateFr(s.trajets.osm_date))}` : ''}${s.trajets.calcule_le ? `, calcul du ${esc(dateFr(s.trajets.calcule_le))}` : ''}. D’une commune à l’autre : de la mairie à la mairie quand sa position est connue (${s.trajets.points_mairie != null ? `${entier(s.trajets.points_mairie)} communes` : 'la plupart des communes'}), sinon d’un point intérieur au contour de la commune. Seuls les trajets de moins de ${s.trajets.limite} minutes sont conservés (${entier(s.trajets.paires)} trajets, ${entier(s.trajets.lieux)} lieux de travail) ; au-delà, le reste à vivre n’est pas calculé. Les temps supposent des routes dégagées, aux vitesses du profil voiture d’OSRM : <strong>ils ne comptent ni les embouteillages, ni le stationnement</strong>, et sous-estiment donc les trajets aux heures de pointe, surtout dans les grandes agglomérations. Les bacs sont compris ; les péages ne sont pas comptés dans le coût. Un seul lieu de travail par ménage ; les lieux de travail à l’étranger (Suisse, Luxembourg…) ne sont pas couverts. Le coût affiché est celui du carburant seulement, pas l’usure, l’entretien ou l’assurance de la voiture.` : 'Temps de trajet indisponibles dans cette version des données.'}</dd>
      <dt>Recherche par code postal ou adresse</dt>
      <dd>${lien('https://geoservices.ign.fr/documentation/services/services-geoplateforme/geocodage', 'Service de géocodage de la Géoplateforme')} (IGN, Base adresse nationale). Seule une saisie qui ressemble à un code postal ou à une adresse lui est envoyée, pour trouver la commune ; la recherche par nom de commune reste sur votre appareil.</dd>
    </dl>

    <h3>Les limites</h3>
    <ul>
      <li>Les loyers sont des <strong>loyers d’annonce</strong> (nouvelles locations), plus élevés que les loyers des baux en cours.</li>
      <li>Le calcul vaut pour un <strong>ménage locataire</strong>. Il ne tient compte ni des prestations sociales (allocations familiales, aides au logement, prime d’activité), ni des frais de garde, ni d’un crédit immobilier en cours, ni des transports en commun. Les enfants sont supposés avoir moins de 14 ans et vivre à plein temps dans le ménage.</li>
      <li>La <strong>capacité d’achat</strong> est un ordre de grandeur : l’assurance emprunteur (comprise dans les 35 %), les frais de notaire et de garantie ne sont pas déduits, et chaque banque fixe son propre taux.</li>
      <li>L’impôt est une <strong>estimation</strong> : pas de frais réels, de revenus du patrimoine, de réductions ni de crédits d’impôt, et la reconstitution du brut suppose un salarié non cadre du privé. Les règles particulières des départements d’outre-mer, qui réduisent l’impôt, ne sont pas appliquées : l’impôt y est surestimé.</li>
      <li>Les chiffres du recensement d’une petite commune reposent sur peu de logements ou d’habitants enquêtés : ce sont des estimations, à lire comme des ordres de grandeur.</li>
      <li>Les distances aux équipements et aux gares sont mesurées <strong>à vol d’oiseau</strong> depuis le point intérieur de la commune (son centre géographique, qui n’est pas toujours le bourg) : elles sous-estiment le trajet réel.</li>
      <li>Le carburant est un prix médian départemental : il ne distingue pas les stations d’autoroute ou de grande surface.</li>
      ${[...m.panier.limites, ...base.limites].map((x) => `<li>${esc(x)}</li>`).join('')}
      <li>Le salaire moyen local est celui des <strong>emplois situés dans la commune</strong> (lieu de travail), secteur privé, en équivalent temps plein : ce n’est ni le salaire des habitants, ni un revenu de ménage. Une moyenne est tirée vers le haut par les hauts salaires.</li>
      <li>Les prix de vente DVF portent sur les ventes de ${s.achat.annees.join(' et ')} : la médiane d’une petite commune repose sur peu de ventes et varie fortement d’une année à l’autre.${s.achat.debut ? ` L’évolution compare la médiane de ${s.achat.debut.join(' et ')} à celle de ${s.achat.annees.join(' et ')} (au moins ${s.achat.min_ventes} ventes sur chaque période) : elle reflète aussi les changements dans les biens vendus (neuf, taille, quartier).` : ''}</li>
    </ul>
    <p class="note">Données générées le ${new Date(m.genere_le).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}.</p>
  </article>`;
}
