---
type: registre-preuves
projet: SocialBrand Studio
date: 2026-11-13
timezone: Europe/Paris
---

# Preuves et limites

[Retour à la mémoire](README.md)

## Légende

- **Code lu aujourd'hui** : comportement présent dans les fichiers le 13 novembre 2026.
- **Commande exécutée aujourd'hui** : résultat réellement obtenu pendant cette transmission.
- **Résultat historique rapporté** : résultat de juillet visible dans le chat, Git ou GitHub, non rejoué intégralement aujourd'hui.
- **Proposition** : suite recommandée, non implémentée.
- **Inconnu** : information non vérifiée.

## Registre du 13 novembre 2026

| Sujet                                                     | Qualification                           | Preuve ou limite                                                                                |
| --------------------------------------------------------- | --------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Version 0.4.0                                             | Code lu aujourd'hui                     | `package.json`, manifeste et constantes contrôlées par `version:check`                          |
| Brand Kits, éditeur, lots, projets et sauvegardes         | Code lu aujourd'hui                     | `src/App.tsx`, services de rendu, Dexie, pages bibliothèque et batch                            |
| Connexion avant tableau de bord et onboarding obligatoire | Code lu aujourd'hui                     | `src/features/cloud/AppAccessGate.tsx`                                                          |
| Mode local limité à la session                            | Code lu aujourd'hui                     | clé `sessionStorage` dans `AppAccessGate`                                                       |
| Neuf tables Supabase avec RLS                             | Code lu aujourd'hui + commande exécutée | migration et succès de `npm run cloud:check` avant l'étape de typage                            |
| Connecteurs sociaux indisponibles                         | Code lu aujourd'hui                     | `UnavailableSocialConnector` rejette toutes les opérations                                      |
| Brouillons/publications non branchés                      | Code lu aujourd'hui                     | types dans `src/types/content.ts`, aucune table ni page correspondante                          |
| Dépôt propre                                              | Commande exécutée aujourd'hui           | `git status -sb` : `master...origin/master`, aucun changement avant documentation               |
| `master` local et distant                                 | Commande exécutée aujourd'hui           | `git ls-remote` et HEAD local : `e98e46c`                                                       |
| PR #6 fusionnée                                           | Commande exécutée aujourd'hui           | GitHub CLI : fusion le 18 juillet 2026, commit `e98e46c`                                        |
| Validation et déploiement GitHub                          | Résultat historique vérifié aujourd'hui | Actions du 18 juillet conclues `success` sur `e98e46c`                                          |
| PWA accessible                                            | Commande exécutée aujourd'hui           | requête HEAD : HTTP 200 le 13 novembre 2026                                                     |
| Validation complète de juillet                            | Résultat historique rapporté            | 17 fichiers, 73 tests, lint/typecheck/format/cloud/PWA/build réussis ; couverture globale ~39 % |
| Validation complète du 13 novembre                        | Échec d'environnement documenté         | versions, PWA et cloud réussis ; arrêt sur `tsc` absent                                         |
| Réinstallation du 13 novembre                             | Commande interrompue                    | `npm ci` actif mais sans achèvement après plus de cinq minutes ; aucun lockfile modifié         |
| Test réel du lien magique                                 | Inconnu aujourd'hui                     | non rejoué ; ancien `STATUS.md` le signalait déjà comme restant                                 |
| État live de la base Supabase                             | Inconnu aujourd'hui                     | aucune lecture MCP/SQL du projet distant pendant cette transmission                             |
| Publication réelle sur un réseau                          | Non réalisée                            | aucun connecteur livré et aucun jeton fournisseur accepté                                       |
| Lots 6 à 10                                               | Proposition                             | feuille de route, aucun code ajouté pendant cette tâche                                         |

## Contradictions et corrections à conserver visibles

### `STATUS.md` disait que la PR #6 restait à fusionner

Ce texte datait du 16 juillet. Git et GitHub prouvent que la PR a été fusionnée le 18 juillet. `STATUS.md` est mis à jour par cette tâche documentaire ; l'ancien contenu reste accessible dans l'historique Git.

### “Authentification facultative” et écran de connexion initial

Le cloud reste facultatif techniquement, mais l'écran d'entrée est obligatoire : l'utilisateur choisit soit la connexion, soit le mode local explicite. Il n'accède plus silencieusement au tableau de bord.

### PWA en ligne ne signifie pas backend entièrement recetté

HTTP 200 prouve que la page est servie. Cela ne prouve ni la réception actuelle d'un lien magique, ni la présence correcte des variables GitHub, ni le fonctionnement de chaque Edge Function.

### Réussite CI de juillet ne vaut pas exécution locale actuelle

Les workflows GitHub ont réussi sur le commit courant. Le poste local n'a pas terminé `npm ci` le 13 novembre ; la chaîne complète n'a donc pas été rejouée aujourd'hui.

## Ce que cette tâche n'a pas fait

- aucun code produit modifié ;
- aucune migration ou Edge Function déployée ;
- aucun compte social connecté ;
- aucune publication externe ;
- aucun secret, mot de passe, jeton, code de vérification ou contenu `.env` recopié ;
- aucun commit ni push ;
- aucune modification d'AWEMA Social Hub, Social Pilot, CineLight Studio ou de l'ancien dépôt AWEMA.

## Critères avant de déclarer l'outil “bouclé”

1. Modèle multi-clients validé et isolé par tests RLS.
2. Brouillon, calendrier, validation et médiathèque utilisables de bout en bout.
3. Au moins un connecteur réel audité avec programmation durable et absence de doublons.
4. Métriques et rapports fondés sur des données réelles.
5. Tests E2E des parcours critiques, couverture renforcée et bundle maîtrisé.
6. Recette manuelle sur ordinateur, mobile, installation PWA et hors connexion.
7. Export, suppression, conservation des données et procédure d'incident documentés.
