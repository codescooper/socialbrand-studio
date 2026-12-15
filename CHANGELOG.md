# Changelog

Format inspiré de Keep a Changelog. Le projet suit le versionnage sémantique.

## [Unreleased]

### Added

- Visuels adaptatifs : cinq modèles créatifs (Bandeau, Épuré, Signature, Cadre, Panneau) en plus du mode Libre, qui garde les positions manuelles des anciens Brand Kits.
- Placement automatique : la marque et le texte se posent dans la zone la plus calme de l’image ; une ombre ou un fond est ajouté quand le contraste est faible, et une couleur de texte illisible est remplacée.
- Zones de sécurité par format (story, TikTok, portrait, carré, bannière), avec un affichage optionnel des marges masquées par les réseaux dans l’aperçu.
- Accroche facultative et slogan sur le visuel ; les textes trop longs sont réduits, renvoyés à la ligne puis tronqués, sans jamais déborder.

### Changed

- L’aperçu est dessiné par le même moteur que l’export : l’image importée reste entière et se déplace librement, quel que soit le modèle ou le format (l’ancien aperçu rognait l’image avant de la déplacer).
- Nouveaux Brand Kits en « Image entière » par défaut ; quand l’image ne couvre pas la zone photo, le vide est rempli par une copie floue de la même image au lieu d’un aplat.
- Zoom de l’image étendu de 20 % à 500 % et déplacement jusqu’à quatre fois la taille du visuel.

- Lot 6A — socle cloud multi-clients : tables `clients`, `brands`, `brand_kits`, `client_access`, `workspace_invitations` et `activity_log`, toutes protégées par RLS.
- Accès par client : propriétaires et administrateurs voient tous les clients, éditeurs et lecteurs seulement ceux qui leur sont affectés.
- Brand Kits cloud versionnés (contrôle de version optimiste) et bucket privé `brand-assets` pour les logos.
- Invitations internes par jeton à usage unique (empreinte SHA-256 seule conservée, expiration à 7 jours, e-mail vérifié).
- RPC de gestion des membres et des accès, journal d'activité réservé aux administrateurs.
- Tests SQL d'isolation `supabase/tests/multi_clients.sql`.
- Lot 6B — portefeuille local : clients et marques dans IndexedDB (schéma v3), sélecteur Client › Marque dans l'en-tête et page **Clients** (création, renommage, archivage, ajout de marques).
- Brand Kits, projets, exports, lots et réseaux affichés uniquement pour la marque active ; les données existantes sont rattachées à « Mon entreprise › Ma marque ».
- Sauvegardes : clients, marques et rattachements des Brand Kits inclus ; les anciennes sauvegardes restent compatibles.

## [0.4.0] - 2026-07-15

### Added

- Authentification cloud facultative par lien magique.
- Espaces business et rôles `owner`, `admin`, `editor`, `viewer`.
- Liaison sécurisée des Brand Kits locaux aux espaces business.
- Schéma Supabase avec RLS, états OAuth, connexions sociales, synchronisations et audit.
- Coffre serveur AES-GCM versionné pour les futurs credentials sociaux.
- Edge Function sécurisée pour créer les espaces et lier les Brand Kits.
- Contrôle automatique de l’absence de secrets serveur dans le frontend.

### Security

- Aucun accès frontend aux tables de credentials et d’états OAuth.
- Origines Edge Functions en liste blanche.
- Rôles et isolation multi-business appliqués au niveau PostgreSQL.

### Fixed

- Réponse CORS `OPTIONS` conforme avec un statut 204 sans corps.
- Build GitHub Pages raccordé aux variables publiques Supabase du dépôt.

### Changed

- Les nouveaux visiteurs voient désormais un accueil de connexion avant le tableau de bord.
- Les comptes sans espace passent par une configuration obligatoire de la structure et du premier Brand Kit.
- Le mode local reste disponible uniquement après un choix explicite de l’utilisateur pour la session courante.

## [0.3.0] - 2026-07-15

### Added

- Onglet Réseaux associé au Brand Kit actif avec profils manuels Facebook, Instagram, TikTok et LinkedIn.
- Schéma IndexedDB v2 pour comptes, métriques, publications et métriques de publications sociales.
- Tableau de santé digitale fondé uniquement sur des snapshots locaux réels et états « Données indisponibles » explicites.
- Contrats des futurs connecteurs API, brouillons de contenu et cibles de publication, sans implémentation réseau.
- Validation stricte des profils, repositories transactionnels et calculs purs de comparaison et d’engagement.

### Changed

- Sauvegardes enrichies avec les tables sociales et restauration compatible avec les archives 0.2.0.
- Navigation et mise en page adaptées aux petits écrans et à l’installation PWA.

### Security

- Aucun mot de passe, jeton, secret, cookie ou clé API n’est demandé ou stocké.
- Aucune URL de profil n’est chargée automatiquement et aucune API sociale n’est appelée.

## [0.2.0] - 2026-07-14

### Added

- Manifeste PWA, identité d’installation jaune/noir et service worker hors connexion.
- Proposition d’installation et indicateur de perte de connexion dans l’interface.
- Déploiement statique automatisé vers GitHub Pages.

### Changed

- La branche principale cible désormais les navigateurs modernes et l’installation PWA.
- Les liens externes utilisent l’API Web native et le stockage reste dans IndexedDB.
- La version Desktop 0.1.0 est archivée dans `codex/archive-desktop-v0.1.0`.

## [0.1.0] - 2026-07-14

### Added

- Brand Kits, éditeur individuel, projets, historique, sauvegarde/restauration et traitements par lot.
- Onboarding, aide hors connexion, paramètres appliqués et checklist de démarrage réelle.
- CI, builds Windows et workflow de release avec checksums SHA-256.

### Changed

- Interface recentrée sur les fonctions disponibles ; éléments fictifs retirés.
- Dépendances frontend fixées à des versions exactes.

### Fixed

- Aperçu et export utilisent le même moteur de rendu.
- Persistance idempotente et restauration transactionnelle.

### Security

- CSP Tauri active et permission d’ouverture externe limitée au formulaire GitHub du projet.
- Imports d’images, JSON et sauvegardes validés avant traitement.

### Known issues

- Installateurs Windows non signés tant qu’AWEMA ne fournit pas de certificat de signature de code.
- SmartScreen peut demander une confirmation à l’installation.
