# Life OS

Tableau de bord personnel pour piloter ses journées, ses objectifs, ses habitudes et son équilibre.
Sombre par défaut, responsive, installable, et **local-first** : vos données restent sur votre appareil.

Modules : Tableau de bord personnalisable · Aujourd'hui · Calendrier · Objectifs · Habitudes · Santé & énergie ·
Développement personnel · Journal · Statistiques · Coach · Historique · Réglages.

L'architecture, la structure, les pages, les services externes et le plan par étapes sont détaillés dans
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Démarrer

```bash
cd life-os
npm install
npm run dev        # http://localhost:5173
```

Au premier lancement : votre prénom, puis « Commencer » (base vide) ou « Explorer avec un exemple »
(six semaines de données fictives, signalées par un bandeau et effaçables en un clic dans Réglages › Données).

## Commandes

| Commande | Rôle |
|---|---|
| `npm run dev` | serveur de développement |
| `npm run build` | vérification TypeScript puis build de production dans `dist/` |
| `npm run preview` | sert le build de production (service worker actif) |
| `npm test` | tests unitaires |

Le dossier `dist/` est un site statique : il se publie tel quel (GitHub Pages, Netlify, n'importe quel hébergement de fichiers)
ou s'ouvre depuis un serveur local. Les chemins sont relatifs et la navigation passe par `#/`, aucune réécriture d'URL n'est nécessaire.

## Raccourcis

| Touche | Action |
|---|---|
| `⌘K` / `Ctrl+K` ou `/` | recherche globale et commandes |
| `N` | nouvelle tâche |
| `Échap` | fermer |
| Espace puis flèches | déplacer une tâche ou un widget au clavier |

## Données et confidentialité

- Stockage : IndexedDB du navigateur. Aucun compte, aucun serveur, aucun traceur.
- Sauvegarde : Réglages › Données › Exporter (JSON complet, restaurable) ou CSV par table.
- Verrouillage : code à 4-8 chiffres (PBKDF2), verrouillage automatique après inactivité.
  Le code protège l'accès à l'interface ; le chiffrement de la base est prévu en phase 2.
