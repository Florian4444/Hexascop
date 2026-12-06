# Étape 4 : performances et mobile

> **Mise à jour : la vue 3D a été retirée après cette étape.** La carte est désormais uniquement à plat (aplats de
> couleur, sans relief, inclinaison ni rotation), avec moins de géométrie à dessiner que dans les mesures 3D
> ci-dessous. Les transitions animées ont aussi été retirées : les couper en cours de route effaçait les couleurs
> quand on bougeait un curseur.

Mesures faites sur le build de production (`npm run build`), servi en gzip comme sur GitHub Pages ou Netlify,
avec Chromium piloté par Playwright. Chaque mesure part d'un cache vide.

**Limite importante.** Le conteneur n'a pas de GPU : WebGL y tourne en rendu logiciel (SwiftShader).
Les images par seconde affichées par ce navigateur ne disent donc rien d'un vrai appareil. On mesure à la place :
- le temps de JavaScript sur le fil principal, sans les attentes du GPU émulé ;
- la quantité de géométrie dessinée.

À confirmer sur un vrai téléphone.

## Chargement

« Carte prête » : les colonnes des départements sont affichées et la carte répond.

| Réseau | Avant | Après | Communes prêtes (recherche, fiches) |
|---|---:|---:|---:|
| Sans bridage | 2,39 s | **1,21 s** | 1,87 s |
| 4G (9 Mb/s, RTT 170 ms) | 3,62 s | **2,03 s** | 3,15 s |
| 4G, processeur bridé ×4 (téléphone moyen) | — | **2,46 s** | 3,63 s |
| 4G lente (1,6 Mb/s, RTT 150 ms) | 9,76 s | **4,95 s** | 12,5 s |

Ces temps incluent la compilation des shaders par le GPU émulé, plus lente que sur un vrai GPU.

Sur 4G lente, l'objectif de 3 s n'est pas atteint. Le JavaScript (MapLibre + deck.gl, 554 Ko compressés) met à lui
seul 2,8 s à arriver à ce débit. Ce socle est imposé par la pile technique.

Volume transféré : 1,71 Mo avant, **1,43 Mo** après.

## Fluidité : JavaScript du fil principal

| Situation | ×1 (ordinateur) | ×4 (téléphone moyen) |
|---|---:|---:|
| Une image, France (départements) | 2,5 ms | 7 à 10 ms |
| Une image, Lyon (communes, 3D) | 1,8 à 2,4 ms | 8 à 13 ms |
| Une image, Lyon (communes, 2D) | 1,7 à 2,4 ms | 7 à 14 ms |
| Un pas de curseur, vue France | 14 ms | ≈ 55 ms |
| Un pas de curseur, communes affichées | 19 ms | ≈ 75 ms |
| Bascule 3D ↔ 2D (répartie sur l'animation) | 40 à 85 ms | — |

- **Déplacement, zoom, rotation** : moins de 16 ms de JS par image, même au ×4. Les 60 images/s dépendent donc
  du GPU de l'appareil.
- **Curseurs** : la carte se recalcule environ 13 fois par seconde sur un téléphone moyen. La valeur affichée
  à côté du curseur, elle, suit le doigt sans délai.

Géométrie à Lyon (zoom 8,6, vue inclinée) :
- avant : 34 départements dessinés, environ 444 000 triangles pour les faces supérieures ;
- après : 17 à 20 départements, environ 256 000 triangles.

## Ce qui a changé

**Chargement**
- Les requêtes du premier affichage partent en même temps que le JS (préchargement) : style du fond de carte, meta,
  départements, contours.
- On n'attend plus les tuiles du fond de carte : les colonnes s'affichent dès que le style est prêt.
- Le fond de carte ne demande plus sa planche de pictogrammes ni ses polices. Il n'a pas d'étiquettes, elles ne
  servaient à rien.
- communes.json passe de 1 009 à 745 Ko compressés. Codes Insee et centroïdes sont encodés en écarts
  successifs. Les taux de taxe foncière vont dans les fichiers de détail par département.
- Le décodage est vérifié : les 34 917 codes correspondent tous aux fichiers de détail.

**Fluidité**
- Les transitions de deck.gl sont coupées pendant les curseurs et gardées pour les changements discrets
  (mode, indicateur, type de logement, « chez moi »). Chaque relance d'une transition relisait les tampons du GPU
  de façon synchrone, ce qui bloquait la page à chaque pas.
- Les communes sont regroupées en un calque par lot de départements chargés ensemble. Ajouter un lot ne
  retriangule plus les communes déjà présentes, et il y a moins d'appels de dessin.
- Seuls les départements à l'écran sont recalculés. Les autres le sont quand ils y reviennent.
- En vue inclinée, rien n'est chargé ni dessiné au-delà du quart supérieur de l'écran (l'horizon). Un fondu bleu
  nuit masque cette limite et rend le chapeau plus lisible.
- Le reste à vivre des 35 000 communes est calculé une seule fois par mise à jour, et non plus deux fois.
- La médiane pondérée de référence est calculée par un tri natif : 4 ms au lieu de 9 ms.
- Le rendu est plafonné à ×2 sur les écrans très denses : 2,25 fois moins de pixels sur un téléphone ×3.

**Mobile**
- La fiche s'ouvre à mi-hauteur, la commune restant visible au-dessus. Sa poignée la déplie ou la réduit, par un
  appui ou un glissé ; un glissé vers le bas la ferme.
- La légende se replie : barre de couleurs et pôles restent visibles, et un bouton déplie la hauteur et la
  référence. Elle se masque quand la fiche est ouverte.
- Toutes les cibles tactiles de l'application font au moins 44 px. Seuls les liens de crédit du fond de carte
  (MapLibre) restent plus petits.
- Les champs sont en 16 px, ce qui évite le zoom automatique d'iOS à la saisie.
- L'outre-mer passe dans une liste déroulante native.
- En 2D, l'indicateur passe sur sa propre ligne et les graduations de la légende sont allégées.
- Les hauteurs utilisent `dvh`, qui suit la barre d'adresse des navigateurs mobiles.
- L'info-bulle laissée par un appui se ferme dès que la carte bouge.

**Divers**
- Une recherche tapée pendant le chargement reçoit ses suggestions dès que les communes arrivent. L'index de
  recherche est préparé au repos.
- Le script de données réutilise les dernières métadonnées data.gouv.fr si l'API est injoignable, et le signale
  dans le journal.
- Nouveau fichier `public/_headers` : cache d'un an pour les fichiers à empreinte, revalidation des données
  (Netlify, Cloudflare Pages).
- Ajouter `?mesure` à l'URL expose les crochets du banc de mesure, sans effet sur l'usage normal.
