# Life OS · architecture, structure et plan de développement

Ce document répond aux cinq points de méthode demandés avant le développement, puis décrit ce qui a été livré en V1.

---

## 1. Architecture technique retenue

### Le choix : une application web « local-first »

| Critère | Décision | Pourquoi |
|---|---|---|
| Type d'application | **SPA installable (PWA)**, sans serveur | Une seule base de code pour ordinateur, tablette et smartphone ; installable sur l'écran d'accueil ; fonctionne hors ligne. |
| Interface | **React 19 + TypeScript strict**, Vite | Écosystème mûr, typage de bout en bout, build en moins d'une seconde. |
| Données | **IndexedDB via Dexie 4**, requêtes réactives (`useLiveQuery`) | Les écrans se mettent à jour d'eux-mêmes après chaque écriture ; transactions atomiques ; aucune donnée ne quitte l'appareil. |
| Graphiques | **SVG maison** (`src/components/charts.tsx`) | Contrôle total du rendu (marques fines, infobulles, vue tableau), aucun poids de bibliothèque, palette validée pour le daltonisme. |
| Glisser-déposer | **dnd-kit** | Souris, tactile **et clavier** (accessibilité). |
| Dates | **date-fns** + locale `fr` | Semaine ISO (lundi), formats français. |
| Style | **CSS natif à variables** (un design system dans `src/styles/app.css`) | Thème sombre et thème clair sélectionnés (pas une inversion automatique), zéro dépendance. |

### Pourquoi pas un backend dès la V1 ?

Un backend (comptes, base distante, synchronisation) apporte la synchronisation multi-appareils mais aussi : hébergement à payer, authentification à sécuriser, données intimes (journal, santé) stockées chez un tiers. Pour un usage personnel, **le local-first donne la meilleure confidentialité et la meilleure réactivité**, et l'export/import JSON couvre la sauvegarde. La synchronisation chiffrée de bout en bout est prévue en phase 3, sans changer le modèle de données.

### Fiabilité des données

- **Une seule porte d'écriture** : `src/db/repo.ts`. Horodatage, cohérence (ex. supprimer un objectif détache ses tâches) et journal d'historique au même endroit.
- **Transactions** pour toute opération multi-tables (import, suppression en cascade, données d'exemple).
- **Stockage persistant** demandé au navigateur (`navigator.storage.persist()`), pour qu'il n'efface pas la base en cas de manque d'espace.
- **Sauvegarde JSON versionnée** (`format`, `version`) et **restauration validée** avant toute écriture (tout ou rien).
- **Aucune valeur inventée** : une statistique sans donnée vaut « – », jamais 0.
- **Tests** : 16 tests unitaires sur la logique (séries, taux, planification, sauvegarde, coach) et un parcours de bout en bout dans Chromium.

---

## 2. Structure de l'application

```
life-os/
├── index.html                 CSP stricte : aucune ressource tierce
├── public/                    manifeste PWA, icône, service worker (hors ligne)
├── src/
│   ├── main.tsx / App.tsx      routes, thème, raccourcis, verrouillage, rappels
│   ├── db/
│   │   ├── schema.ts           modèle de données typé
│   │   ├── db.ts               base Dexie (versionnée, migrations)
│   │   ├── repo.ts             toutes les écritures + historique
│   │   ├── backup.ts           export / import / CSV / effacement
│   │   └── demo.ts             données d'exemple (à la demande, signalées)
│   ├── lib/                    logique pure, testée
│   │   ├── habits.ts           échéances, séries, record, taux
│   │   ├── planner.ts          créneaux libres, organisation de la journée
│   │   ├── stats.ts            scores, régularité, analyses par domaine
│   │   ├── coach.ts            recommandations, bilan, organisation de la semaine
│   │   ├── search.ts           recherche globale
│   │   ├── notifications.ts    rappels locaux
│   │   ├── security.ts         code PBKDF2, stockage persistant
│   │   └── settings.ts         préférences et widgets
│   ├── components/             design system, graphiques, éditeurs, mise en page
│   ├── widgets/                widgets du tableau de bord
│   └── pages/                  un fichier par module
└── tests/                      tests unitaires (Vitest + IndexedDB simulée)
```

### Modèle de données

| Table | Contenu | Clé |
|---|---|---|
| `tasks` | tâches **et** événements importants (date, heure, durée, priorité, domaine, objectif lié, rappel) | id |
| `goals` | objectifs (horizon jour/semaine/mois/année, perso/pro, étapes, échéance, prioritaire) | id |
| `habits` / `habitLogs` | habitudes (quotidienne, jours fixes, n fois par semaine) et coches datées | id / `habitId\|date` |
| `health` | une saisie par jour : sommeil, qualité, activité, eau, énergie, humeur | date |
| `timeLogs` | temps consacré par domaine de vie | id |
| `books`, `learnings`, `skills` | lectures, formations, compétences (avec historique de niveau) | id |
| `notes` | notes, idées, réflexions (étiquettes, épinglage) | id |
| `journal` | une page par jour : texte libre + réussites, leçons, gratitude, priorité de demain | date |
| `reviews` | bilans hebdomadaires | lundi de la semaine |
| `history` | journal de toutes les actions (créations, réalisations, suppressions) | auto |
| `settings` | préférences, disposition des widgets, verrouillage | clé |

Six **domaines de vie** transverses (Personnel, Travail, Santé, Apprentissage, Relations, Finances) relient tâches, objectifs, habitudes et temps : c'est ce qui permet l'analyse « progrès par domaine ».

---

## 3. Pages et interactions

| Page | Contenu | Interactions clés |
|---|---|---|
| **Tableau de bord** | salutation et date, progression du jour (anneau), tâches à venir, habitudes du jour, objectifs prioritaires, sommeil/eau/énergie, progression hebdomadaire, compteur de régularité, événements, journal rapide, coach | cocher sans quitter la page ; **mode Personnaliser** : glisser-déposer des widgets, masquer/afficher, enregistré automatiquement |
| **Aujourd'hui** | progression, liste « À faire », planning horaire, suggestions, tâches à planifier | ajout rapide (Entrée), **réordonner par glisser-déposer** (souris, tactile, clavier), reporter à demain, navigation de jour en jour, **organisation automatique** dans les créneaux libres, report des retards |
| **Calendrier** | mois complet : événements, avancement des tâches, score du jour, pages de journal | sélection d'un jour → détail, ajout, accès au planning et au journal |
| **Objectifs** | statistiques, filtres horizon / perso-pro / statut, cartes avec étapes, réalisations et historique | étapes cochables, avancement manuel sans étapes, épingler, atteindre, archiver, réactiver |
| **Habitudes** | habitudes du jour, cartes (série, record, taux 30 j), semaine en cours, **calendrier de régularité sur 26 semaines**, classement | cocher aujourd'hui ou corriger un jour passé, archiver sans perdre l'historique |
| **Santé & énergie** | saisie du jour (sommeil, qualité, énergie, humeur, activité, eau, note), temps consacré, évolution 7/30/90 jours | enregistrement automatique, objectifs en lignes de référence, vue tableau de chaque graphique |
| **Développement** | livres (à lire / en cours / lus), formations, compétences (niveau actuel/visé), réflexions et bilans, objectifs de progression | progression de lecture, notes, historique de niveau |
| **Journal** | page du jour (texte libre + 4 questions, humeur, note), historique avec recherche, notes et idées | enregistrement automatique, recherche plein texte, épinglage, étiquettes |
| **Statistiques** | régularité, taux de réalisation, habitudes les plus suivies, évolution quotidienne/hebdomadaire/mensuelle, répartition du temps, progrès par domaine | un filtre de période pour toute la page, infobulles au survol et au clavier, **vue tableau** |
| **Coach** | analyse, bilan de la semaine, organisation de la semaine, questions de réflexion | chaque conseil cite ses chiffres ; propositions appliquées en un clic |
| **Historique** | toutes les actions, groupées par jour | filtres et recherche |
| **Réglages** | profil, thème, journée type, objectifs santé, notifications, code de verrouillage, stockage, export/import | |

Transverses : **recherche globale et palette de commandes** (`⌘K` / `Ctrl+K` ou `/`), **ajout rapide** (`N`), navigation latérale (ordinateur), rail d'icônes (tablette), barre d'onglets (smartphone).

---

## 4. Fonctionnalités nécessitant une API ou un service externe

| Fonctionnalité | Besoin externe | V1 (livrée) | Plus tard |
|---|---|---|---|
| **Coach IA** conversationnel | Un modèle de langage (API Claude d'Anthropic, par exemple) | Coach **local à règles transparentes** : il analyse vos données réelles, cite ses chiffres, n'invente rien | Phase 2 : API Claude **via un petit serveur relais** (la clé ne doit jamais être dans le navigateur), envoi d'un résumé minimal et explicite, avec consentement |
| Notifications application fermée | Service de push web (VAPID) + serveur | Rappels locaux tant que l'app est ouverte ou installée | Phase 3 : Web Push |
| Synchronisation multi-appareils | Stockage distant | Export/import JSON | Phase 3 : synchronisation **chiffrée de bout en bout** |
| Sommeil, pas, activité automatiques | Apple Santé (HealthKit), Google Health Connect, Fitbit, Garmin, Oura… | Saisie manuelle (demandée en V1) | Phase 4 : import de fichiers d'export, puis connecteurs (HealthKit exige une app native) |
| Calendrier externe | Google Calendar / Microsoft Graph (OAuth) | Calendrier interne | Phase 3 : import iCal (.ics) sans compte, puis OAuth |
| Couvertures et métadonnées de livres | Open Library / Google Books | Saisie manuelle | Phase 2 (API gratuite, sans clé) |

Tout le reste (planification, séries, statistiques, recherche, export, verrouillage) fonctionne **sans aucun service externe**.

---

## 5. Plan de développement par étapes

### Phase 1 · V1 fonctionnelle — **livrée**
Les 8 modules, le tableau de bord personnalisable, calendrier, recherche globale, historique, export JSON/CSV et restauration, rappels locaux, code de verrouillage, thèmes sombre et clair, responsive, PWA hors ligne, tests.

### Phase 2 · Profondeur et IA (2 à 3 semaines)
- Coach IA conversationnel (API Claude via relais serveur, consentement explicite, résumé de données minimal).
- Chiffrement des données au repos (clé dérivée du code, AES-GCM).
- Tâches récurrentes ; sous-tâches ; glisser une tâche directement sur le planning horaire.
- Domaines de vie personnalisables (nom, couleur, icône).
- Métadonnées de livres (Open Library).

### Phase 3 · Multi-appareils (3 à 4 semaines)
- Comptes et synchronisation chiffrée de bout en bout.
- Notifications push application fermée.
- Import iCal, puis Google / Outlook Calendar.

### Phase 4 · Données automatiques
- Import des exports Apple Santé / Google Fit ; connecteurs Oura, Fitbit, Garmin.
- Application mobile native (Capacitor ou React Native) si l'intégration HealthKit est souhaitée.

---

## Sécurité : ce que la V1 garantit, et ce qu'elle ne garantit pas

**Garanti**
- Aucune donnée envoyée : pas de serveur, pas de traceur, pas de police ou script tiers (Content-Security-Policy `connect-src 'self'`).
- Code de verrouillage dérivé par PBKDF2-SHA-256 (210 000 itérations, sel aléatoire), comparaison à temps constant, verrouillage automatique après inactivité.
- Contenus saisis affichés comme texte (React), jamais interprétés comme HTML.

**Pas encore**
- Le code protège l'accès à l'interface ; **il ne chiffre pas la base**. Une personne ayant accès à votre session de navigateur et aux outils de développement pourrait lire IndexedDB. Le chiffrement au repos est la première tâche de la phase 2.
- Effacer les données du navigateur efface Life OS : **exportez régulièrement** (Réglages › Données ; un rappel s'affiche après 7 jours sans sauvegarde).
