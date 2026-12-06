# Rapport de couverture des données

Unités géographiques : **34 917** (communes au 1er janvier 2025, dont les 45 arrondissements de Paris, Lyon et Marseille à la place des trois communes).

| Indicateur | Communes couvertes | % | Manquantes |
|---|---:|---:|---:|
| Population 2023 | 34 900 | 100,0 % | 17 |
| Point intérieur (centroïde) | 34 917 | 100,0 % | 0 |
| Loyer appartement (ANIL) | 34 900 | 100,0 % | 17 |
| Loyer appartement T1-T2 | 34 900 | 100,0 % | 17 |
| Loyer appartement T3+ | 34 900 | 100,0 % | 17 |
| Loyer maison (ANIL) | 34 900 | 100,0 % | 17 |
|   dont loyer appartement fragile | 25 960 | 74,3 % |  |
|   dont loyer maison fragile | 24 874 | 71,2 % |  |
| Prix d'achat appartement (≥ 10 ventes) | 3 367 | 9,6 % | 31 550 |
| Prix d'achat maison (≥ 10 ventes) | 16 783 | 48,1 % | 18 134 |
| Prix médian d'un appartement vendu | 3 367 | 9,6 % | 31 550 |
| Prix médian d'une maison vendue | 16 783 | 48,1 % | 18 134 |
| Revenu médian (Filosofi 2023) | 30 836 | 88,3 % | 4 081 |
| Salaire moyen EQTP de la commune (BTS) | 5 106 | 14,6 % | 29 811 |
| Salaire moyen : commune ou intercommunalité | 34 897 | 99,9 % | 20 |
| Carburants (médiane départementale) | 34 788 | 99,6 % | 129 |
| Taxe foncière (REI) | 34 915 | 100,0 % | 2 |
| Zonage A/B/C | 34 917 | 100,0 % | 0 |
|   dont zone tendue | 1 474 | 4,2 % |  |
|   dont encadrement des loyers (tout ou partie) | 95 | 0,3 % |  |

## Communes manquantes (aperçu)
- **Loyers ANIL** (17) — par département : 976 : 17
  - 97601 Acoua, 97602 Bandraboua, 97603 Bandrele, 97604 Bouéni, 97605 Chiconi, 97606 Chirongui, 97607 Dembeni, 97608 Dzaoudzi, 97609 Kani-Kéli, 97610 Koungou, 97611 Mamoudzou, 97612 Mtsamboro… (+5)
- **Population** (17) — par département : 976 : 17
  - 97601 Acoua, 97602 Bandraboua, 97603 Bandrele, 97604 Bouéni, 97605 Chiconi, 97606 Chirongui, 97607 Dembeni, 97608 Dzaoudzi, 97609 Kani-Kéli, 97610 Koungou, 97611 Mamoudzou, 97612 Mtsamboro… (+5)
- **Revenu médian** (4 081) — par département : 65 : 183 · 21 : 178 · 52 : 172 · 55 : 170 · 11 : 132 · 32 : 129 · 02 : 124 · 08 : 120
  - 01006 Ambléon, 01019 Armix, 01023 Asnières-sur-Saône, 01051 Bolozon, 01066 La Burbanche, 01162 Flaxieu, 01190 Innimond, 01279 Oncieu, 01309 Pouillat, 01311 Prémillieu, 01439 Vésines, 01456 Vongnes… (+4069)
- **Taxe foncière** (2) — par département : 49 : 1 · 09 : 1
  - 09304 Suzan, 49126 Orée d'Anjou
- **Carburants** (129) — par département : 972 : 34 · 971 : 32 · 974 : 24 · 973 : 22 · 976 : 17
  - 97101 Les Abymes, 97102 Anse-Bertrand, 97103 Baie-Mahault, 97104 Baillif, 97105 Basse-Terre, 97106 Bouillante, 97107 Capesterre-Belle-Eau, 97108 Capesterre-de-Marie-Galante, 97109 Gourbeyre, 97110 La Désirade, 97111 Deshaies, 97112 Grand-Bourg… (+117)

## DVF : détail du filtrage
Années retenues : 2024 et 2025. Mutations lues : 2 543 422 ; ventes retenues : 1 520 081.
Exclusions : nature autre que vente 149 978 · sans logement 741 709 · plusieurs logements 90 047 · avec local d'activité 29 416 · incomplètes 936 · surface hors bornes 2 292 · prix au m² hors bornes 8 963.
Ventes dont le code commune n'existe pas en géographie 2025 (non rattachées) : 529 — codes : 97127 (529). Mutations non contiguës dans le fichier : 0.

Carburants : prix au 2026-12-06 10:15:04, relevés postérieurs au 2026-11-06 uniquement. REI : millésime 2025. Filosofi : niveau de vie médian France métropolitaine 25 920 €/an.

# Communes test

Exemple de calcul (paramètres d'illustration, à valider) : salaire net 2 000 €/mois, appartement de 45 m² (indicateur T1-T2) ou maison de 90 m², 1 000 km/mois en voiture à 6,5 L/100 km (gazole), **panier hors logement et carburant de 1 000 €/mois au niveau de prix de la province** (valeur provisoire, à fixer).

|  | Paris 11e Arrondissement | Lyon 3e Arrondissement | Bordeaux | Guéret | Royère-de-Vassivière |
|---|---:|---:|---:|---:|---:|
| Code Insee | 75111 | 69383 | 33063 | 23096 | 23165 |
| Département | 75 | 69 | 33 | 23 | 23 |
| Population 2023 | 138 170 | 100 679 | 267 991 | 12 955 | 565 |
| Zone panier | Région parisienne (unité urbaine de Paris) | Province | Province | Province | Province |
| Coefficient panier | +5,0 % (réf. province) | +0,0 % (réf. province) | +0,0 % (réf. province) | +0,0 % (réf. province) | +0,0 % (réf. province) |
| Loyer appartement (€/m² cc) | 31,72 [25,2 – 40,0] | 16,40 [12,8 – 21,0] | 15,99 [12,3 – 20,8] | 9,44 [7,6 – 11,7] | 7,74 [6,1 – 9,8] |
|   R² · obs. · niveau | 0,92 · 17 411 · commune | 0,86 · 30 256 · commune | 0,82 · 84 641 · commune | 0,78 · 3 753 · commune | 0,74 · 5 · maille |
|   estimation fragile | non | non | non | non | oui (obs) |
| Loyer appart. T1-T2 (€/m² cc) | 33,28 [26,4 – 41,9] | 18,87 [14,6 – 24,4] | 18,54 [14,4 – 23,9] | 11,17 [9,0 – 13,9] | 9,61 [7,5 – 12,3] |
|   R² · obs. · niveau | 0,85 · 14 088 · commune | 0,69 · 19 582 · commune | 0,64 · 56 919 · commune | 0,62 · 2 100 · commune | 0,77 · 2 · maille |
|   estimation fragile | non | non | non | non | oui (obs) |
| Loyer appart. T3+ (€/m² cc) | 30,42 [24,4 – 37,9] | 15,22 [11,8 – 19,7] | 14,60 [10,7 – 19,9] | 8,12 [6,6 – 10,0] | 6,51 [5,1 – 8,4] |
|   R² · obs. · niveau | 0,84 · 3 306 · commune | 0,76 · 10 876 · commune | 0,66 · 28 156 · commune | 0,62 · 1 655 · commune | 0,63 · 3 · maille |
|   estimation fragile | non | non | non | non | oui (obs) |
| Loyer maison (€/m² cc) | 24,79 [14,1 – 43,6] | 17,89 [12,4 – 25,8] | 15,51 [11,0 – 21,8] | 9,56 [7,5 – 12,2] | 7,43 [5,9 – 9,4] |
|   R² · obs. · niveau | 0,70 · 33 · maille | 0,80 · 252 · commune | 0,81 · 4 258 · commune | 0,68 · 506 · commune | 0,72 · 16 · maille |
|   estimation fragile | oui (ip) | oui (ip) | non | non | oui (obs) |
| Prix achat appartement (€/m², médiane) | 9 844 (4 445 ventes) | 4 500 (2 532 ventes) | 4 167 (6 271 ventes) | 1 066 (102 ventes) | donnée indisponible (0 ventes) |
| Prix achat maison (€/m², médiane) | donnée indisponible (1 ventes) | 5 934 (84 ventes) | 4 890 (1 947 ventes) | 1 184 (185 ventes) | 1 342 (26 ventes) |
| Prix médian appartement vendu (€) | 346 000 (surface médiane 36 m²) | 255 000 (surface médiane 62 m²) | 204 000 (surface médiane 51 m²) | 63 000 (surface médiane 66 m²) | donnée indisponible |
| Prix médian maison vendue (€) | donnée indisponible | 711 000 (surface médiane 115 m²) | 480 000 (surface médiane 98 m²) | 105 000 (surface médiane 93 m²) | 86 000 (surface médiane 68 m²) |
| Salaire net moyen EQTP (€/mois) | 2 900 (commune) | 3 058 (commune) | 2 723 (commune) | 2 141 (commune) | donnée indisponible ; intercommunalité : 2 080 |
| Niveau de vie médian (€/an) | 34 270 | 30 190 | 27 590 | 23 040 | 23 310 |
| Gazole (€/L, médiane dép.) | 2,199 | 2,039 | 1,999 | 2,049 | 2,049 |
| SP95-E10 (€/L, médiane dép.) | 1,990 | 1,909 | 1,879 | 1,939 | 1,939 |
| SP95 (€/L, médiane dép.) | 2,299 | 1,990 | 1,941 | 1,979 | 1,979 |
| TFPB taux communal (%) | 20,50 | 31,89 | 48,48 | 46,16 | 39,26 |
| TFPB toutes collectivités (%) | 21,21 | 32,82 | 49,54 | 50,99 | 41,97 |
| Loyer estimé 45 m² appart. (€/mois) | 1 498 | 849 | 834 | 503 | 432 |
| Loyer estimé 90 m² maison (€/mois) | 2 231 | 1 610 | 1 396 | 860 | 669 |
| Carburant (€/mois) | 143 | 133 | 130 | 133 | 133 |
| Panier ajusté (€/mois) | 1 050 | 1 000 | 1 000 | 1 000 | 1 000 |
| **Reste à vivre, appartement** | **-691 €** | **18 €** | **36 €** | **364 €** | **434 €** |
| **Reste à vivre, maison** | **-1 424 €** | **-743 €** | **-526 €** | **6 €** | **198 €** |

# Fichiers produits (public/data)

| Fichier(s) | Nombre | Taille | gzip | Plus gros fichier |
|---|---:|---:|---:|---:|
| communes-appartements.json | 1 | 215.6 Ko | 42.6 Ko | 215.6 Ko |
| communes-marche.json | 1 | 204.6 Ko | 6.8 Ko | 204.6 Ko |
| communes-revenus.json | 1 | 200.6 Ko | 61.3 Ko | 200.6 Ko |
| communes-salaires.json | 1 | 341.0 Ko | 52.3 Ko | 341.0 Ko |
| communes-ventes.json | 1 | 717.3 Ko | 99.7 Ko | 717.3 Ko |
| communes.json | 1 | 1.85 Mo | 491.3 Ko | 1.85 Mo |
| departements.json | 1 | 39.5 Ko | 8.1 Ko | 39.5 Ko |
| detail/* | 101 | 12.10 Mo | 1.34 Mo | 312.7 Ko |
| geo/* | 2 | 149.4 Ko | 43.9 Ko | 113.7 Ko |
| geo/communes/* | 101 | 11.79 Mo | 3.98 Mo | 255.0 Ko |
| meta.json | 1 | 12.0 Ko | 4.1 Ko | 12.0 Ko |
| **Total** | 212 | 27.58 Mo | 6.11 Mo | |