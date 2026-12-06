// Bloc « Méthode et sources » : le calcul, les données (avec leur couverture réelle), les choix et les limites.
import { etat, esc } from './etat';
import { entier, pct } from './format';
import { SEUIL_T12_M2 } from './calc';
import { ABATTEMENT, BAREME, DECOTE, SEUIL_RECOUVREMENT } from './impot';

const lien = (url: string, txt: string) => `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(txt)}</a>`;

function couverture(): Record<string, { n: number; total: number }> {
  const c = etat.communes;
  if (!c) return {};
  const total = c.code.length;
  const compte = (col: (number | null)[]) => ({ n: col.filter((v) => v != null).length, total });
  const carb = { n: c.dep.filter((d) => etat.depByCode.get(d)?.carburant?.gazole != null).length, total };
  const frag = { n: c.fa.filter((v) => v != null && v > 0).length, total: c.fa.filter((v) => v != null).length };
  return { loyer: compte(c.la), pa: compte(c.pa), pm: compte(c.pm), rev: compte(c.rev), sal: compte(c.sal), carb, tf: { n: etat.meta.couverture?.tfpb ?? 0, total }, frag };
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
    <p class="formule">Reste à vivre = salaire net − impôt sur le revenu − loyer estimé − carburant − dépenses courantes ajustées selon la zone</p>
    <ul>
      <li><strong>Loyer estimé</strong> = surface × loyer d’annonce au m² de la commune (charges comprises). Indicateur « appartement T1-T2 » sous ${SEUIL_T12_M2} m², « T3 et plus » à partir de ${SEUIL_T12_M2} m², « maison » pour une maison.</li>
      <li><strong>Salaire</strong> = celui que vous saisissez, ou, en mode « salaire des emplois locaux », le salaire net mensuel moyen des emplois situés dans chaque commune.</li>
      <li><strong>Impôt sur le revenu</strong> = douzième de l’impôt annuel d’une personne seule sans enfant (une part), salariée du secteur privé. Le salaire net est converti en net imposable (ajout de la CSG non déductible et de la CRDS, à partir du brut reconstitué avec les taux de cotisation 2026), puis on applique la déduction forfaitaire de 10 % (au moins ${entier(ABATTEMENT.min)} €, au plus ${entier(ABATTEMENT.max)} € par an), le barème ${BAREME.map(([h, t], k) => `${pct(t * 100, 0)} ${k === BAREME.length - 1 ? 'au-delà' : `jusqu’à ${entier(h)} €`}`).join(', ')}, et la décote (${entier(DECOTE.forfait)} € − ${String(DECOTE.taux * 100).replace('.', ',')} % de l’impôt brut, si celui-ci ne dépasse pas ${entier(DECOTE.plafond)} €). Un impôt inférieur à ${SEUIL_RECOUVREMENT} € n’est pas dû. Désactivable dans « Hypothèses de calcul ».</li>
      <li><strong>Carburant</strong> = kilomètres par mois × consommation (6,5 L/100 km par défaut, réglable) × prix médian du carburant choisi dans le département.</li>
      <li><strong>Dépenses courantes</strong> = montant de base (${entier(base.valeur_mensuelle_eur)} € par mois par défaut, réglable) × (1 + écart de prix hors loyers de la zone).</li>
      <li><strong>Couleur</strong> : écart entre le reste à vivre de la commune et celui de la référence (votre « chez moi », ou à défaut la commune où vit le Français médian, pondération par la population). Les autres indicateurs (loyers, prix, salaires, revenus) se choisissent dans la liste au-dessus de la carte.</li>
      <li>En vue nationale, chaque département agrège ses communes : loyers moyens pondérés par la population, coefficient de prix pondéré par la population de chaque zone.</li>
    </ul>

    <h3>Les données</h3>
    <dl class="sources">
      <dt>Loyers</dt>
      <dd>${lien(s.loyers.page, s.loyers.titre)} — ${esc(s.loyers.producteur)}. <strong>« ${esc(s.loyers.mention)} »</strong>. Géographie : ${esc(s.loyers.geographie)}. Couverture : ${cv('loyer')}.
        Une estimation est signalée <em>fragile</em> si le R² ajusté du modèle est inférieur à ${String(f.r2_min).replace('.', ',')} ou si l’intervalle de prédiction est large (borne haute ≥ ${f.ratio_ip_max} × borne basse) : badge appuyé ; ou s’il y a moins de ${f.nbobs_min} annonces dans la commune : badge discret. ${cov.frag ? `${pct((cov.frag.n / cov.frag.total) * 100)} des estimations d’appartement sont concernées, le plus souvent faute d’annonces dans les petites communes.` : ''}</dd>
      <dt>Prix de vente</dt>
      <dd>${lien(s.achat.page, s.achat.titre)} — ${esc(s.achat.producteur)}. Années ${s.achat.annees.join(' et ')}. ${esc(s.achat.regle)} Médiane publiée seulement à partir de ${s.achat.min_ventes} ventes ; prix au m² retenus entre ${entier(s.achat.bornes.prix_m2_min)} et ${entier(s.achat.bornes.prix_m2_max)} €. Couverture : appartements ${cv('pa')} ; maisons ${cv('pm')}. DVF ne couvre ni la Moselle, ni le Bas-Rhin, ni le Haut-Rhin (la publicité foncière y relève du livre foncier, géré à part), ni Mayotte : les prix de vente y sont indisponibles. La fiche donne aussi le prix médian d’un bien vendu et sa surface médiane (médianes calculées séparément), et le prix estimé de votre logement (surface × prix médian au m², hors frais de notaire).</dd>
      <dt>Salaires</dt>
      <dd>${s.salaires ? `${lien(s.salaires.page, s.salaires.titre)} — ${esc(s.salaires.producteur)}. ${esc(s.salaires.libelle)}. Couverture : ${cv('sal')}. Données ${esc(s.salaires.annee ?? '')}, extraites de la ${lien(s.salaires.page_fichier, 'base du dossier complet')} (${esc(s.salaires.fichier)}). Quand la commune n’est pas publiée (secret statistique, le plus souvent faute de salariés en nombre suffisant), le mode « salaire des emplois locaux » utilise la moyenne de l’${lien(s.salaires.epci_page, 'intercommunalité')}, sinon celle du département, et l’indique dans l’info-bulle et la fiche.` : 'donnée indisponible'}</dd>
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
      ${s.zones_tendues ? `<dt>Zones tendues</dt>
      <dd>${lien(s.zones_tendues.page, s.zones_tendues.titre)} — ${esc(s.zones_tendues.producteur)}. ${esc(s.zones_tendues.definition)}${s.zones_tendues.rattaches?.length ? ` Codes de communes fusionnées depuis la liste, rattachés à leur commune actuelle : ${esc(s.zones_tendues.rattaches.join(', '))}.` : ''}</dd>` : ''}
      ${s.encadrement ? `<dt>Encadrement des loyers</dt>
      <dd>${lien(s.encadrement.page, s.encadrement.titre)} — ${esc(s.encadrement.producteur)}, page vérifiée par Service-Public.fr le ${new Date(s.encadrement.page_verifiee_le).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}, liste recopiée le ${new Date(s.encadrement.verifie_le).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}. ${s.encadrement.notes.map((n: string) => esc(n)).join(' ')}</dd>` : ''}
      <dt>Taxe foncière</dt>
      <dd>${lien(s.taxe_fonciere.page, s.taxe_fonciere.titre)} — ${esc(s.taxe_fonciere.producteur)}, ${s.taxe_fonciere.annee}. Taux affichés à titre indicatif, non comptés dans le reste à vivre. Couverture : ${cv('tf')}.</dd>
      <dt>Population et géographie</dt>
      <dd>${lien(s.population.page, s.population.titre)} ; ${lien(s.unites_urbaines.page, s.unites_urbaines.titre)} ; ${lien(s.contours.page, s.contours.titre)}. Les données sont jointes par code Insee, en géographie au 1er janvier 2025 ; Paris, Lyon et Marseille sont découpés en arrondissements.</dd>
    </dl>

    <h3>Les limites</h3>
    <ul>
      <li>Les loyers sont des <strong>loyers d’annonce</strong> (nouvelles locations), plus élevés que les loyers des baux en cours.</li>
      <li>Le calcul vaut pour <strong>une personne seule locataire</strong>. Il ne tient compte ni des aides au logement, ni de la prime d’activité, ni d’un crédit immobilier, ni des transports en commun.</li>
      <li>L’impôt est une <strong>estimation</strong> : pas de frais réels, de revenus du patrimoine, de réductions ni de crédits d’impôt, et la reconstitution du brut suppose un salarié non cadre du privé. Les règles particulières des départements d’outre-mer, qui réduisent l’impôt, ne sont pas appliquées : l’impôt y est surestimé.</li>
      <li>Le carburant est un prix médian départemental : il ne distingue pas les stations d’autoroute ou de grande surface.</li>
      ${[...m.panier.limites, ...base.limites].map((x) => `<li>${esc(x)}</li>`).join('')}
      <li>Le salaire moyen local est celui des <strong>emplois situés dans la commune</strong> (lieu de travail), secteur privé, en équivalent temps plein : ce n’est ni le salaire des habitants, ni un revenu de ménage. Une moyenne est tirée vers le haut par les hauts salaires.</li>
      <li>Les prix de vente DVF portent sur les ventes de ${s.achat.annees.join(' et ')} : la médiane d’une petite commune repose sur peu de ventes et varie fortement d’une année à l’autre.</li>
    </ul>
    <p class="note">Données générées le ${new Date(m.genere_le).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}.</p>
  </article>`;
}
