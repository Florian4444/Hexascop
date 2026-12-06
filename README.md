# Hexascop · Combien coûte la vie ici ?

Avec votre salaire, combien vous reste-t-il chaque mois une fois payés l'impôt sur le revenu, le loyer, le carburant et les dépenses courantes ?
Carte interactive des 34 917 communes françaises : choix de l'indicateur, recherche, fiche par commune, comparateur, classements.

**En ligne : https://florian4444.github.io/Hexascop/**

![Carte de l'Île-de-France, fiche de Bussy-Saint-Georges ouverte](captures/carte-2d.png)

**reste à vivre = salaire net − impôt sur le revenu − loyer − carburant − dépenses courantes ajustées par zone**

Le salaire est le vôtre, ou le salaire net moyen du lieu (Insee, Base Tous salariés). La page « Méthode et sources »
de l'application détaille chaque hypothèse, la couverture réelle des données et les limites.

## Données

Uniquement des données ouvertes. Une donnée manquante s'affiche « donnée indisponible », sans estimation silencieuse.

- **Loyers** : carte des loyers 2025 (ANIL, ministère de la Transition écologique). Estimations ANIL, à partir des données du Groupe
  SeLoger et de leboncoin.
- **Prix de vente** : DVF, demandes de valeurs foncières 2024-2025 (DGFiP, Etalab).
- **Salaires** : Insee, Base Tous salariés 2024.
- **Revenus** : Insee, Filosofi 2023. **Écarts de prix par zone** : Insee, écarts de prix 2022. **Unités urbaines** : Insee.
- **Carburants** : prix-carburants.gouv.fr.
- **Taxe foncière** : REI (DGFiP).
- **Population** : Insee, populations de référence 2023. **Contours** : Etalab, d'après IGN Admin Express COG 2025.

`npm run build-data` télécharge les sources, calcule les indicateurs et écrit `public/data/`, versionné ici. Il produit
aussi `data-report.md`, le rapport de couverture des données.

Les données communales sont publiées en colonnes : `communes.json` contient ce qu'il faut pour la carte du reste à
vivre ; les prix de vente, revenus, salaires et loyers d'appartement toutes typologies sont dans des fichiers
`communes-*.json` chargés à la demande (indicateur choisi, fiche, méthode).

## Développement

```sh
npm install
npm run dev         # serveur de développement
npm run build       # build statique dans dist/
npm run build-data  # régénère public/data (≈ 2 min, plusieurs Go de téléchargements mis en cache dans .cache/)
npm test            # tests (calcul, impôt, échelles, adresse)
npm run verifier-donnees  # contrôle de public/data (structure, mention ANIL, plages, couverture)
```

Pile : Vite, TypeScript, deck.gl, MapLibre (fond CARTO Dark Matter), D3. Le site est 100 % statique. Il est publié sur
GitHub Pages à chaque envoi sur `main` (`.github/workflows/pages.yml`), après le contrôle des données et les tests.

Les performances (chargement, fluidité, mobile) sont mesurées dans `rapport-performances.md`.
