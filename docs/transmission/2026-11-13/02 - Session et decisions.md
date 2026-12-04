---
type: journal-decisions
projet: SocialBrand Studio
date: 2026-11-13
---

# Session, demandes et décisions

[Retour à la mémoire](README.md)

## Évolution du besoin

### Identité et studio visuel

Le brief initial a fixé une identité jaune et noire et une mascotte abeille digitale. L'application devait importer une image produit, appliquer un Brand Kit et exporter un visuel pour les réseaux sociaux.

Les retours utilisateur ont ensuite imposé quatre exigences importantes :

1. le Brand Kit doit être configurable par interface, importable/exportable en JSON et sauvegardé par marque ;
2. l'aperçu doit adopter le ratio sélectionné et offrir zoom et déplacement ;
3. logo, textes et bandeau doivent être positionnables et dimensionnables ;
4. l'export doit utiliser exactement les mêmes paramètres de rendu que l'aperçu.

Le modèle de base conserve un logo et le contact en bas de l'image. Les formats Instagram, Facebook, LinkedIn et personnalisés ont été intégrés. Le traitement par lot réutilise le même moteur de rendu et produit une archive ZIP accompagnée d'un rapport.

### Persistance et distribution

Les Brand Kits, projets, exports, historiques et réglages ont été déplacés vers une persistance IndexedDB/Dexie. Une sauvegarde ZIP permet le transfert ou la restauration.

Le projet était d'abord une application Desktop. La question du certificat de signature Windows et son coût a conduit au pivot vers une PWA : installation depuis le navigateur, déploiement GitHub Pages et fonctionnement hors connexion après le premier chargement. La version Desktop 0.1.0 a été conservée sur `codex/archive-desktop-v0.1.0` au lieu d'être détruite.

### Comptes sociaux et backend

Le lot 5A a ajouté des fiches sociales publiques par Brand Kit, les structures de métriques et de publications et un tableau qui n'invente pas de statistiques. Les valeurs manquantes s'affichent comme indisponibles.

Le lot 5B a introduit Supabase :

- connexion par lien magique ;
- espace business et membres `owner`, `admin`, `editor`, `viewer` ;
- liaison entre espace et Brand Kit local ;
- tables préparatoires pour OAuth, credentials chiffrés, synchronisations et audit ;
- Edge Function `business-workspaces` ;
- politiques RLS sur les neuf tables publiques.

À la demande de l'utilisateur, un nouvel utilisateur n'entre plus directement dans le tableau de bord. Il voit la connexion, puis doit créer son espace et son premier Brand Kit. Un mode local explicite reste possible pour la session en cours.

### Fusion finale du lot 5B

La PR #6, intitulée « feat: ajouter le backend sécurisé et les espaces business », a été fusionnée le 18 juillet 2026. Le commit de fusion est `e98e46c`. Les workflows Validation et Deploy PWA ont réussi sur ce commit.

## Décisions motivées

### Un moteur de rendu commun

L'aperçu et l'export doivent partager leurs calculs. La cause du défaut initial était une différence d'échelle et de mise en page entre la zone visible et le Canvas exporté. Les réglages sont exprimés de façon proportionnelle au format de sortie plutôt qu'en pixels propres à l'écran.

### Local-first, cloud facultatif

Les images, exports et projets restent dans le navigateur afin de préserver la confidentialité et le mode hors connexion. Le cloud sert d'abord à l'identité, aux espaces business et aux futures connexions sociales. Cette décision réduit les transferts de médias, mais empêche aujourd'hui la reprise automatique sur un autre appareil.

### Une identité, des rôles par espace

Le rôle n'est pas stocké comme un “type de compte” global. Un utilisateur peut être propriétaire d'un espace et lecteur d'un autre. Les autorisations sont attachées à `business_memberships` et appliquées par RLS.

### Aucune fausse intégration sociale

Les connecteurs non réalisés échouent explicitement. Le tableau n'affiche pas de fausses métriques et l'application ne demande aucun mot de passe social. Cette honnêteté fonctionnelle doit être conservée jusqu'aux intégrations réelles.

## Essais ratés et enseignements

| Situation                                      | Résultat                                                                            | Cause ou diagnostic                                                      | Décision                                                                                                       |
| ---------------------------------------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| Première exportation de l'image LightShop      | Texte disproportionné et export différent de l'aperçu                               | Deux contextes de taille mal alignés                                     | Unifier les calculs du rendu et donner les contrôles à l'utilisateur                                           |
| Navigation initiale                            | Certaines entrées ne changeaient pas d'écran                                        | États et écrans encore incomplets                                        | Raccorder la navigation et retirer les fonctions fictives                                                      |
| Lancement local attaché à une session Codex    | L'application disparaissait quand le serveur de développement s'arrêtait            | Vite n'est pas un service permanent                                      | Ne pas confondre serveur de développement et application installée ; privilégier PWA publiée/preview           |
| Script Windows persistant ajouté à SocialBrand | Changement réalisé dans le mauvais contexte                                         | La demande concernait un autre projet                                    | Commit `a4e7a2d` annulé par `50d0d54` ; scripts supprimés                                                      |
| Commandes Supabase avec `--profile`            | Erreur `Unsupported Config Type ""`                                                 | Profil CLI incompatible/mal interprété dans ce contexte                  | Utiliser le profil réellement créé ou les variables standard, et vérifier chaque commande avec `--help`        |
| Conversion PowerShell du mot de passe          | `SecureStringToBSTR` a reçu une valeur nulle                                        | `$securePassword` n'avait pas été initialisé                             | Toujours créer la `SecureString` avant conversion et nettoyer les variables après usage                        |
| `supabase db push`                             | Migration appliquée puis avertissement pg-delta sur un certificat temporaire absent | Échec du cache de catalogue après application                            | Distinguer l'avertissement post-application du résultat de migration ; vérifier la liste distante et le schéma |
| Installation `npm ci` du 13 novembre           | Aucun achèvement après plus de cinq minutes                                         | Cause exacte non déterminée ; processus actif mais plus d'écriture utile | Interruption documentée ; ne pas annoncer une validation complète actuelle                                     |

## Détours explicitement annulés

- L'analyse des rôles acteurs/producteurs concernait CineLight Studio, pas SocialBrand Studio. Elle a été annulée et n'a produit aucune modification.
- L'ancien dépôt `AwemA---Agence-Web-Marketing-Africaine` a été analysé comme source d'idées, mais il n'a pas été fusionné dans ce dépôt. Seul son workflow planifié défaillant a été désactivé à la demande de l'utilisateur ; cela reste une action sur un projet séparé.
- AWEMA Social Hub et AWEMA Social Pilot sont des produits séparés. Aucune donnée, clé ni logique confidentielle ne doit être copiée automatiquement entre eux.
