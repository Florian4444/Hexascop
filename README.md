# Hexascop · Combien coûte la vie ici ?

Avec votre salaire, combien vous reste-t-il chaque mois une fois payés l'impôt sur le revenu, le loyer, le carburant et les dépenses courantes ?
Carte interactive des 34 917 communes françaises : choix de l'indicateur, recherche, fiche par commune, comparateur, classements,
vue tableau. Chaque commune et chaque département a aussi sa page statique, lisible sans la carte (et sans JavaScript),
par exemple [Bordeaux](https://florian4444.github.io/Hexascop/commune/bordeaux-33063/) ou la
[liste des départements](https://florian4444.github.io/Hexascop/departements/).

**En ligne : https://florian4444.github.io/Hexascop/**

![Carte de l'Île-de-France, fiche de Bussy-Saint-Georges ouverte](captures/carte-2d.png)

**reste à vivre = salaires nets du ménage − impôt sur le revenu − loyer + aides au logement estimées − carburant − dépenses courantes ajustées par zone et par taille de ménage**

Le ménage est une personne seule ou un couple, avec ou sans enfants. Les salaires sont les vôtres, ou le salaire net moyen du lieu
(Insee, Base Tous salariés). La carte donne aussi la capacité d'achat immobilier (règle du HCSF, taux moyen de la Banque de France). La page « Méthode et sources »
de l'application détaille chaque hypothèse, la couverture réelle des données et les limites.

## Données

Uniquement des données ouvertes. Une donnée manquante s'affiche « donnée indisponible », sans estimation silencieuse.

- **Loyers** : carte des loyers 2025 (ANIL, ministère de la Transition écologique). Estimations ANIL, à partir des données du Groupe
  SeLoger et de leboncoin.
- **Prix de vente** : DVF, demandes de valeurs foncières (DGFiP, Etalab) : prix des deux dernières années, évolution depuis les
  deux premières années publiées, ventes par an.
- **Crédit immobilier** : taux moyen des crédits nouveaux à l'habitat (Banque de France, série MIR diffusée par la BCE) ; règle
  d'octroi du Haut Conseil de stabilité financière (35 % des revenus, 25 ans).
- **Salaires** : Insee, Base Tous salariés 2024.
- **Revenus** : Insee, Filosofi 2023. **Écarts de prix par zone** : Insee, écarts de prix 2022. **Unités urbaines** : Insee.
- **Carburants** : prix-carburants.gouv.fr.
- **Taxe foncière** : REI (DGFiP).
- **Aides au logement** : zones 1, 2 et 3 des communes (DILA, données du simulateur de Service-Public.fr) ; barème national en
  vigueur (arrêté du 27 septembre 2019 modifié), calcul repris d'OpenFisca-France pour un locataire du parc privé.
- **Logement, emploi, population** : Insee, recensement de la population (dossier complet) : statut d'occupation, résidences
  secondaires, logements vacants, chômage, emplois, évolution de la population, modes de transport domicile-travail.
- **Services** : accessibilité potentielle localisée aux médecins généralistes (DREES) ; Base permanente des équipements 2025
  géolocalisée (Insee) ; Indicateur France Très Haut Débit, part des locaux raccordables à la fibre (ANCT, d'après l'Arcep).
- **Risques et climat** : arrêtés de catastrophe naturelle (base GASPAR) ; potentiel radon (ASNR) ; nombre annuel de jours
  très chauds projeté (Météo-France, Climadiag Commune).
- **Mobilité** : horaires théoriques des trains SNCF (GTFS, SNCF Voyageurs) et du RER et du Transilien (GTFS, Île-de-France Mobilités) : gare desservie la plus proche, trains par jour et lignes franciliennes. Les Chemins de fer de la Corse ne sont pas couverts.
- **Cadre de vie** : qualité de l'air de fond (PM2,5, NO₂), température moyenne et jours de gel, conformité de l'eau
  distribuée (indicateurs territoriaux d'Ecolab, d'après l'Ineris, Météo-France et le ministère de la Santé) ; prix de
  l'eau (SISPEA, Office français de la biodiversité) ; délinquance enregistrée (SSMSI, ministère de l'Intérieur) ;
  diagnostics de performance énergétique (ADEME) ; logements commencés (Sitadel, SDES) ; créations d'entreprises
  (Insee, SIDE) ; bornes de recharge (base nationale consolidée IRVE, transport.data.gouv.fr).
- **Quartiers (IRIS)** des communes d'au moins 10 000 habitants : contours (IGN, Géoplateforme), niveau de vie médian
  (Insee, Filosofi 2021), logement et activité (Insee, recensement 2022). Les fichiers SISPEA sont au format `.xls` :
  leur lecture demande Python et `xlrd` (`pip install xlrd`).
- **Population** : Insee, populations de référence 2023. **Contours** : Etalab, d'après IGN Admin Express COG 2025.
- **Règles du marché locatif** : zonage A/B/C (ministère du Logement), zones tendues (liste du simulateur de
  Service-Public.fr), encadrement des loyers (liste de Service-Public.fr recopiée dans `config/encadrement-loyers.json`).

`npm run build-data` télécharge les sources, calcule les indicateurs et écrit `public/data/` ainsi que
`data-report.md`, le rapport de couverture. Ces fichiers ne sont plus versionnés : le workflow « Données »
(`.github/workflows/donnees.yml`) les régénère chaque lundi (et à la demande depuis l'onglet Actions), les contrôle et
les publie dans la release [`donnees`](../../releases/tag/donnees) (version précédente conservée), puis relance la
mise en ligne. Pour travailler sur le site, `npm run donnees` installe la dernière version publiée dans `public/data/`.

Les temps de trajet en voiture entre communes (lieu de travail) viennent du workflow « Trajets »
(`.github/workflows/trajets.yml`) : il prépare le réseau routier OpenStreetMap de France métropolitaine avec OSRM,
calcule les trajets de moins de 60 minutes (`scripts/trajets.js`), les publie dans la release
[`trajets`](../../releases/tag/trajets) puis relance « Données ». Calcul lourd (environ 1 h 15) : il tourne
automatiquement une fois par an, le 12 janvier, et peut être lancé à la demande depuis l'onglet Actions.

Chaque mois, le workflow « Vérification des sources » (`scripts/verifier-sources.js`) signale dans un ticket
« sources » les liens cassés, les nouvelles éditions (carte des loyers, année DVF) et toute valeur recopiée
(barème de l'impôt, cotisations, liste de l'encadrement) qui ne figure plus sur Service-Public.fr.

**Historique des données.** Après chaque génération, `scripts/historiser.js` repère les nouvelles éditions des séries
suivies (loyers, prix DVF, revenus, population, recensement, salaires, médecins, fibre, catastrophes naturelles, gares,
prix de l'eau, bornes, carburants, taux des crédits). Une édition est identifiée par l'empreinte de ses valeurs : une
régénération sans valeur modifiée n'en crée pas. Chaque nouvelle édition est comparée à la précédente de la même série,
et seuls les écarts qui dépassent les seuils de `config/seuils-changement.json` sont retenus (assez de ventes, estimation
de loyer non fragile, communes connues dans les deux éditions). Le site publie `data/journal.json` (éditions et résumés)
et `data/changements/<département>.json` (derniers changements de chaque commune) ; les éditions elles-mêmes sont gardées
dans la release [`historique`](../../releases/tag/historique), à ne pas supprimer. Les pages communes datent leur
dernière modification (`dateModified`) du dernier changement réellement repéré, et non de la régénération.
`npm run historiser` le fait en local (historique dans `.historique/`).

**Calendrier des données.** La page `/calendrier/` montre, pour chaque série suivie, l'édition utilisée, la date où elle a
été repérée et la prochaine publication attendue. Le rythme et les mois habituels sont dans `config/calendrier.json`
(mois seulement s'ils sont réguliers ; sinon « date non annoncée »). La vérification mensuelle des sources signale une
publication habituelle passée depuis plus de deux mois sans nouvelle édition repérée.

La mesure d'audience (GoatCounter, sans cookie ni identifiant, `src/mesure.ts`) ne s'active que si la variable du
dépôt `GOATCOUNTER` contient le code du site. Ce qui est mesuré est décrit dans la page `confidentialite/`.

**Publication.** Le workflow « Publication du site » (`.github/workflows/pages.yml`) compile le site
(`.github/actions/construire`) et le publie à chaque envoi sur `main`, ainsi qu'après chaque mise à jour des données.
Variables et secrets du dépôt (Settings > Secrets and variables > Actions) :

| Nom | Sorte | Effet |
| --- | --- | --- |
| `DOMAINE` | variable | Adresse du site sur Cloudflare (ex. `https://hexascop.fr`). Définie : publication aussi sur Cloudflare (`wrangler.jsonc`), compilée pour cette adresse. |
| `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` | secrets | Accès au compte Cloudflare (jeton du modèle « Edit Cloudflare Workers »). |
| `REDIRECTION` | variable | `oui` : GitHub Pages ne sert plus que des pages qui renvoient vers `DOMAINE`, à la même page, paramètres et réglages du visiteur compris (`scripts/redirections.js`, `src/reprise.ts`). À définir une fois le domaine vérifié. |
| `SITE_URL`, `BASE_PATH` | variables | Adresse et chemin de la compilation GitHub Pages. Inutiles avec `DOMAINE`. |

Cloudflare sert `dist` tel quel (Worker sans code, offre Workers Paid : 100 000 fichiers par version, 25 Mio par fichier,
contrôlés par `npm run verifier-site`). En-têtes de cache dans `public/_headers`, page d'erreur `404.html`. Le nom de
domaine se branche une fois dans le tableau de bord Cloudflare (Workers & Pages > hexascop > Settings > Domains & Routes).

Le stockage local étant propre à chaque adresse, la redirection recopie les réglages, les communes suivies et le refus
de la mesure dans le lien, après `#` (partie jamais envoyée aux serveurs) ; la nouvelle adresse les range sans jamais
remplacer une valeur déjà présente, puis retire ce fragment du lien.

Les données communales sont publiées en colonnes : `communes.json` contient ce qu'il faut pour la carte du reste à
vivre ; les prix de vente, revenus, salaires et loyers d'appartement toutes typologies sont dans des fichiers
`communes-*.json` chargés à la demande (indicateur choisi, fiche, méthode).

## Développement

```sh
npm install
npm run donnees     # installe les données publiées dans public/data
npm run dev         # serveur de développement (http://localhost:4321/Hexascop/)
npm run build       # site statique dans dist/ : carte + 35 000 pages (≈ 1 min, ≈ 650 Mo)
npm run build-data  # régénère public/data (≈ 2 min, plusieurs Go de téléchargements mis en cache dans .cache/)
npm test            # tests (calcul, impôt, échelles, adresse, pages)
npm run verifier-donnees  # contrôle de public/data (structure, mention ANIL, plages, couverture)
npm run verifier-sources  # liens, nouvelles éditions et valeurs recopiées des sources
npm run verifier-site     # contrôle de dist (une page par commune, sitemap, mention ANIL)
```

Pile : Astro, TypeScript, deck.gl, MapLibre (fond CARTO Dark Matter), D3. Le site est 100 % statique : la page
d'accueil charge la carte (`src/main.ts`) ; les pages communes (`src/pages/commune/[slug].astro`) et départements sont
générées à la compilation à partir de `public/data`, avec le même rendu de fiche que la carte (`src/fiche.ts`) et un
petit simulateur (`src/ile-commune.ts`) qui recalcule le budget avec vos réglages, partagés avec la carte. Sitemap et
données structurées (schema.org) sont produits à la compilation. Il est publié sur
GitHub Pages à chaque envoi sur `main` (`.github/workflows/pages.yml`), avec les données de la release `donnees`,
après leur contrôle et les tests.

Les performances (chargement, fluidité, mobile) sont mesurées dans `rapport-performances.md`.
