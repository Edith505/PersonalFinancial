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

## Sauvegardes locales

Ouvrir **Paramètres > Sauvegarde et restauration**. Vérifier le nom de la base avant de commencer. Les archives sont destinées aux bases individuelles de FinTrack. Elles contiennent les données financières, préférences et journaux de la base sélectionnée. Le compte de connexion, son mot de passe, les sessions et les codes d’activation en sont exclus.

1. Choisir **Créer une sauvegarde**, une fréquence et une phrase secrète unique de 16 caractères minimum. Garder cette phrase dans un gestionnaire de mots de passe séparé. Elle ne peut pas être récupérée par FinTrack.
2. Utiliser le chemin affiché pour ouvrir le dossier `FinTrack-sauvegardes` du profil système qui exécute le serveur. Conserver les fichiers `.fintrack` dans un dossier privé et copier régulièrement une archive sur un second support. Ne pas utiliser les fichiers temporaires `.tmp`.
3. Pour contrôler une copie, choisir **Vérifier ou restaurer un fichier**, sélectionner l’archive et saisir sa phrase. La vérification seule laisse la base intacte.
4. Pour revenir à cette version, fermer les autres onglets et arrêter les outils externes qui modifient la base. Contrôler la date et les nombres de comptes et d’opérations. Saisir le mot de passe actuel du compte puis **RESTAURER**. Cette action remplace les données financières et les préférences. Elle conserve les identifiants actuels. Se reconnecter et vérifier les soldes. Pour annuler une restauration, reprendre la procédure avec la copie `avant-restauration` et la phrase de l’archive restaurée.

La planification crée une première copie immédiatement, puis toutes les 1, 6 ou 24 heures pendant le fonctionnement du serveur. La clé dérivée reste en mémoire après déconnexion. Arrêter la planification depuis les paramètres pour libérer la clé. La réactiver après redémarrage, changement du mot de passe ou restauration. Aucune purge automatique. Surveiller l’espace disponible et actualiser le panneau pour vérifier la dernière tentative.

### Fonctionnement et reprise

Une transaction de lecture SQLite donne une vue cohérente des écritures validées, y compris en mode WAL. FinTrack exporte les lignes des tables financières en préservant les entiers, puis chiffre le contenu en AES-256-GCM avec une clé dérivée par scrypt. Chaque fichier utilise un nouvel IV. Le serveur relit le fichier temporaire, vérifie le chiffrement et rejoue les données dans une base en mémoire avec le schéma local, les contraintes, `integrity_check` et `foreign_key_check`. Il renomme ensuite le fichier. La restauration utilise `BEGIN IMMEDIATE`, crée une sauvegarde de secours vérifiée avant le remplacement et annule la transaction en cas d’échec. Voir la [documentation des transactions SQLite](https://www.sqlite.org/lang_transaction.html).

Chaque archive chiffrée est limitée à 16 Mio et exige un propriétaire unique, le même identifiant interne, le même nom de base et le même schéma. Ne restaurer que ses propres archives de confiance. Le nom de fichier indique la base et la date. Pour une perte totale du poste, réinstaller la version correspondante et préparer une base vide de même type avec ses migrations et son compte local selon les étapes ci-dessus, puis vérifier l’archive avant de restaurer. La vérification refuse les bases incompatibles. Une copie sur le seul disque du serveur ne couvre pas la perte du disque.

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
- Export de rapports volumineux par lots et rapprochement avec des relevés importés.
- Prévisions d’intérêts et prise en charge de plusieurs fuseaux horaires.
