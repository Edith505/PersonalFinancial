# Revue de sécurité de la V1 locale

Revue du code et tests fonctionnels sur des bases temporaires. Cette revue ne constitue pas une certification ni un audit externe.

| Sujet | Contrôle et risque résiduel |
| --- | --- |
| Accès et identifiants | L’API résout un utilisateur local côté serveur. Les sélections et écritures financières incluent le propriétaire. Les tests vérifient le filtrage des catégories et le refus d’un profil tiers. Les profils financiers ne sont pas des comptes de connexion. |
| Validation et injections | Les entrées passent par des schémas Zod et les requêtes financières par Prisma. Les montants sont validés avant conversion en entiers. Les migrations SQL proviennent du dépôt. |
| Affichage | Les libellés sont rendus comme texte par React. Ne pas interpréter les descriptions comme du HTML. Les en-têtes Helmet protègent les réponses Express. Le client de développement est servi séparément par Vite. |
| Réseau | Écoute sur 127.0.0.1, hôte local contrôlé, origine du navigateur limitée à http://127.0.0.1:5173. Les clients sans en-tête Origin restent admis. CORS ne protège pas contre les programmes du poste. |
| Volumes et disponibilité | Corps JSON limité à 32 ko, pagination des listes principales et plafond des rapports. Aucune limitation de débit globale. Les synthèses de planification restent destinées à un usage individuel. |
| Confidentialité | Cache HTTP désactivé pour les réponses API. Les cartes utilisent les quatre derniers chiffres. Les fichiers .env et SQLite sont ignorés par Git. Protéger aussi les sauvegardes, captures et impressions. |
| Erreurs et journaux | Les erreurs inattendues renvoient un message générique. Le journal métier reste dans la base. Ne pas partager les traces de développement sans les relire. |
| Téléversements et secrets | Aucune route de dépôt de fichiers nécessaire dans cette version. Aucun identifiant bancaire requis. Ne jamais versionner de données personnelles. |
| Dépendances | Installer avec npm ci et contrôler les trois arbres avec npm audit. Le serveur impose une version corrigée d’effect pour la configuration Prisma. Réévaluer cette surcharge lors des mises à jour. |

Les tests couvrent notamment les refus d’origine, les requêtes trop grandes, l’isolation de données, les virements avec frais, les soldes, les budgets, les remboursements et la double confirmation. Avant toute ouverture réseau, prévoir une authentification, des autorisations par session, une protection CSRF adaptée, une limitation des requêtes et une nouvelle revue.
