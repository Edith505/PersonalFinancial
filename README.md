# Personal Financial

Application locale de finances personnelles en français. Le tableau de bord distingue les soldes actuels des mouvements du mois. Chaque rapport porte sur une seule devise. Les exemples et les captures proviennent d’une base fictive.

![Tableau de bord en mode sombre](docs/dashboard.png)

## Fonctionnalités

- Suivre les comptes, les profils, les catégories et les cartes. Afficher les limites de crédit, le disponible et les dates du cycle.
- Saisir, rechercher, corriger et annuler des opérations. Une opération en attente reste hors du solde et du budget jusqu’à sa comptabilisation.
- Enregistrer des virements, y compris entre devises, avec montant reçu et frais facultatifs. Seuls les frais constituent une dépense. Le taux est calculé à partir des montants saisis.
- Planifier des échéances, confirmer ou ignorer une occurrence et arrêter une série. La confirmation est manuelle. L’application ne passe aucun ordre bancaire.
- Comparer les dépenses aux budgets mensuels, suivre les remboursements, réserver une partie de l’épargne et suivre les dépenses par projet. Une réservation ne déplace pas les fonds et ne bloque pas les retraits.
- Regrouper les revenus et dépenses par mois, compte, profil, catégorie, carte ou projet. Les rapports couvrent au plus 366 jours et 2 000 lignes. Réduire la période au besoin. Pour créer un PDF, choisir **Imprimer / PDF**, puis **Enregistrer au format PDF** dans le navigateur.

<details>
<summary>Capture des filtres sur mobile</summary>

<img src="docs/mobile.png" width="320" alt="Rapport financier avec filtres de période, devise et profil">

</details>

## Installation et données de démonstration

Environnement vérifié sous Windows avec Node.js 22.23.4, npm 10 et Git. Utiliser Git Bash à la racine du dépôt. Le premier démarrage nécessite le téléchargement des dépendances. Les trois répertoires ont chacun leur fichier de verrouillage npm.

```bash
npm ci
(cd client && npm ci)
cd server
npm ci
cp -n .env.example .env
npm run db:generate
npm run db:validate
npx prisma migrate deploy
npm run db:seed
cd ..
npm run auth:setup --prefix server
npm run dev
```

Ouvrir [l’application locale](http://127.0.0.1:5173/). Vite relaie les requêtes vers [l’API](http://127.0.0.1:3001/). Arrêter les deux processus avec Ctrl+C.

Le fichier `server/.env.example` choisit `file:./prisma/demo.db`. Sur une base vierge, la démonstration crée deux profils, quatre comptes, une carte, un objectif et un projet. Les opérations fictives sont datées du jour de l’initialisation à partir du 1er novembre 2026. Relancer le seed sur une base existante ne recrée pas ces opérations. Pour une installation déjà configurée, conserver le fichier .env et lancer simplement `npm run dev` depuis la racine.

## Activer son compte local

Pour une installation existante, arrêter le serveur et sauvegarder la base. Installer les dépendances avec `npm ci` dans le dossier server, puis lancer `npm run db:generate` et `npx prisma migrate deploy` dans ce même dossier. Chaque base doit recevoir les migrations avant utilisation. Le profil financier et ses données restent associés au même utilisateur.

Depuis la racine, lancer **une seule fois** `npm run auth:setup --prefix server` dans un terminal interactif. Utiliser PowerShell intégré à VS Code avec `npm.cmd` si le terminal refuse le mode interactif. Garder le code privé. Démarrer avec `npm run dev` et ouvrir http://127.0.0.1:5173/. Saisir le code sous 10 minutes, son nom, son courriel et une phrase secrète unique de 15 à 128 caractères. Avant activation, relancer la commande remplace un code expiré. Une fois le compte activé, l’inscription se ferme.

Conserver le mot de passe dans un gestionnaire. La récupération par courriel est indisponible. Dans Paramètres, un changement de mot de passe ferme toutes les sessions. Le bouton de déconnexion se trouve à côté du choix du thème.

## Vérifier la base avant l’activation du propriétaire

Depuis la racine, lancer `npm run db:owner:check --prefix server`. Cette commande ouvre la base configurée en lecture seule, contrôle son intégrité et signale les propriétaires ambigus. Elle ne crée aucun identifiant de connexion. Le script de démonstration ne rajoute plus de données dès qu’un utilisateur existe.

Si des données personnelles ont été saisies dans `demo.db`, conserver cette base et la sauvegarder avant de préparer leur transfert. Changer la variable de configuration ne déplace aucune donnée. Ne pas utiliser le nom du fichier ou le courriel enregistré comme preuve d’identité.

## Créer un espace personnel distinct

Arrêter le serveur. Dans `server/.env`, remplacer la ligne DATABASE_URL par `DATABASE_URL=file:./prisma/personal.db`. Pour la première utilisation uniquement, exécuter depuis la racine du projet les commandes suivantes.

```bash
cd server
npx prisma migrate deploy
npm run db:personal
cd ..
npm run auth:setup --prefix server
npm run dev
```

L’initialisation crée un utilisateur local, un profil et les devises CAD et MGA. Commencer par les paramètres, puis créer un compte et des catégories. Le seed de démonstration refuse la base personnelle. Pour changer de base, arrêter le serveur, changer la variable et redémarrer. Les données ne sont pas transférées.

Pour sauvegarder, arrêter tous les processus qui utilisent SQLite, copier la base et ses éventuels fichiers annexes dans un dossier privé chiffré, puis vérifier la copie. Garder les sauvegardes hors du dépôt. Tester une restauration sur une copie avant tout remplacement.

## Architecture et développement

| Couche | Responsabilités |
| --- | --- |
| client/src | React, TypeScript, Vite, React Router, Tailwind CSS, shadcn/ui et Recharts. Les pages de rapports et graphiques sont chargées à la demande. |
| server/src | Express, validation Zod, services financiers, contrôles du propriétaire et journalisation des modifications. |
| server/prisma | Schéma Prisma, migrations SQLite et initialisation des bases avec l’adaptateur better-sqlite3. |
| server/tests | Tests HTTP Node sur une base temporaire reconstruite à partir des migrations. |

Les montants sont stockés en unités mineures entières et transportés sous forme de chaînes. Les périodes des rapports sont en UTC. Le serveur recalcule les soldes à partir du solde initial et des mouvements comptabilisés. Une annulation conserve l’historique. Les frais liés se corrigent en annulant le virement correspondant.

```bash
npm run typecheck
npm run build
npm test --prefix server
npm run db:seed:check --prefix server
npm audit
npm audit --prefix client
npm audit --prefix server
```

## Sécurité et limites de la V1

Usage individuel sur un poste de confiance. La connexion protège les routes privées. SQLite reste accessible aux personnes qui peuvent lire les fichiers du poste. Ne pas exposer les ports sur le réseau. Ne jamais saisir de numéro complet de carte, de code PIN ou de cryptogramme. Les PDF contiennent les informations affichées et doivent rester privés.

Voir la [revue de sécurité](docs/security.md) pour les contrôles et leurs limites.

## Améliorations envisagées

- Récupération de compte avec vérification d’identité.
- Sauvegardes chiffrées intégrées et restauration guidée.
- Export de rapports volumineux par lots et rapprochement avec des relevés importés.
- Prévisions d’intérêts et prise en charge de plusieurs fuseaux horaires.
