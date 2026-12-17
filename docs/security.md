# Revue de sécurité de FinTrack local

Revue du code et tests fonctionnels sur des bases temporaires. Cette revue ne constitue pas une certification ni un audit externe.

| Sujet | Contrôle et risque résiduel |
| --- | --- |
| Accès et identifiants | Chaque requête financière vérifie l’identité et la version de session en base. Les sélections et écritures financières incluent le propriétaire. Les tests vérifient le filtrage des catégories et le refus d’un profil tiers. Les profils financiers ne sont pas des comptes de connexion. |
| Validation et injections | Les entrées passent par des schémas Zod et les requêtes financières par Prisma. Les montants sont validés avant conversion en entiers. Les migrations SQL proviennent du dépôt. |
| Affichage | Les libellés sont rendus comme texte par React. Ne pas interpréter les descriptions comme du HTML. Les en-têtes Helmet protègent les réponses Express. Le client de développement est servi séparément par Vite. |
| Réseau | Écoute sur 127.0.0.1, hôte local contrôlé, origine du navigateur limitée à http://127.0.0.1:5173. Les écritures exigent cette origine exacte, y compris pour la connexion. CORS ne protège pas contre les programmes du poste. |
| Volumes et disponibilité | Corps JSON limité à 32 ko, pagination des listes principales et plafond des rapports. Aucune limitation de débit globale. Les synthèses de planification restent destinées à un usage individuel. |
| Confidentialité | Cache HTTP désactivé pour les réponses API. Les cartes utilisent les quatre derniers chiffres. Les fichiers .env et SQLite sont ignorés par Git. Protéger aussi les sauvegardes, captures et impressions. |
| Erreurs et journaux | Les erreurs inattendues renvoient un message générique. Le journal métier reste dans la base. Ne pas partager les traces de développement sans les relire. |
| Téléversements et secrets | Aucune route de dépôt de fichiers nécessaire dans cette version. Aucun identifiant bancaire requis. Ne jamais versionner de données personnelles. |
| Dépendances | Installer avec npm ci et contrôler les trois arbres avec npm audit. Le serveur impose une version corrigée d’effect pour la configuration Prisma. Réévaluer cette surcharge lors des mises à jour. |

Les tests couvrent notamment les refus d’origine, les requêtes trop grandes, l’isolation de données, les virements avec frais, les soldes, les budgets, les remboursements et la double confirmation. Avant toute ouverture réseau, revoir les origines, le déploiement HTTPS, la gestion des sessions et les limites de débit.

## Activation et sessions

- Un propriétaire unique sans mot de passe peut activer son compte avec un code aléatoire de 192 bits généré dans le terminal. Seule son empreinte est stockée. Le code expire après dix minutes et sa consommation est atomique. Une personne ayant accès au terminal et à la base avant activation peut en prendre le contrôle.
- Argon2id utilise 64 Mio, trois passes et un degré de parallélisme de un. La validation locale refuse des motifs courants mais ne consulte aucun répertoire externe de mots de passe compromis. Dix échecs par adresse IP et par route sur quinze minutes déclenchent une limitation.
- express-session renouvelle l’identifiant à la connexion. Le serveur garde au maximum 256 sessions en mémoire. Un redémarrage les invalide. La durée maximale est de douze heures, avec expiration après trente minutes sans requête de session. Un changement de mot de passe incrémente la version du compte et révoque les sessions précédentes.
- Le cookie HttpOnly et SameSite Strict est limité au chemin /api. Secure suit le protocole HTTPS. Le développement utilise HTTP sur la boucle locale. Les cookies ne sont pas isolés par port, donc seuls des services de confiance doivent fonctionner sur cet hôte.
- La déconnexion détruit la session côté serveur. Les onglets ouverts sont avertis. La récupération automatique et les inscriptions supplémentaires sont désactivées.
