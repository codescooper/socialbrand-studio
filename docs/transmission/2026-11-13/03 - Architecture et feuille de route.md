---
type: connaissance-technique
projet: SocialBrand Studio
date: 2026-11-13
preuve-principale: code-lu-ce-jour
---

# Architecture et feuille de route

[Retour à la mémoire](<README.md>)

## Fonctionnement actuel

```mermaid
flowchart LR
    U[Utilisateur] --> P[PWA React / TypeScript]
    P --> D[(IndexedDB via Dexie)]
    P --> C[Canvas : aperçu et export]
    C --> Z[PNG/JPG ou ZIP]
    P -. compte facultatif .-> A[Supabase Auth]
    P -. espace business .-> E[Edge Function]
    E --> B[(PostgreSQL + RLS)]
    B -. préparé, non branché .-> S[Connexions sociales futures]
```

### Frontend

- React 19, TypeScript 5 et Vite 8.
- PWA installable grâce au manifeste et au service worker.
- Canvas pour produire l'image finale.
- JSZip pour les lots et les sauvegardes.
- Lucide pour les icônes.

### Données locales

Dexie conserve Brand Kits, projets, exports, lots, réglages, ressources, comptes sociaux publics, snapshots de métriques et publications. Le stockage appartient au navigateur, au profil et au domaine utilisés. Une suppression des données du site peut donc supprimer le travail si aucune sauvegarde n'a été exportée.

### Données cloud

La migration `20260715052530_secure_backend_foundation.sql` crée neuf tables : profils, espaces, adhésions, liens de Brand Kits, connexions sociales, credentials, états OAuth, tâches de synchronisation et événements de sécurité.

Toutes ont RLS. Les credentials, états OAuth et événements d'audit refusent tout accès direct aux rôles navigateur. Les opérations de création d'espace et de liaison passent par des fonctions contrôlant `auth.uid()` et le rôle dans l'espace.

### Accès initial

`AppAccessGate` applique trois parcours :

1. sans session : connexion par e-mail ou mode local pour la session ;
2. session sans espace/Brand Kit : configuration obligatoire ;
3. espace configuré : ouverture de l'application.

Le mode local ne doit pas être présenté comme une synchronisation ou un compte permanent.

## Ce qui manque pour un community manager

### Lot 6 — Portefeuille multi-clients

À faire en premier :

- entité **Client** distincte de la marque et de l'espace de travail ;
- plusieurs marques par client et plusieurs Brand Kits par marque ;
- sélecteur de client/marque actif visible partout ;
- invitations par e-mail et gestion des membres ;
- permissions séparées : administration, création, validation, lecture ;
- synchronisation cloud des Brand Kits et métadonnées essentielles ;
- journal des actions importantes.

Exemple : l'agence AWEMA gère Client A et Client B. Un éditeur peut créer pour A sans voir B ; le client A peut valider sans modifier les accès sociaux.

### Lot 7 — Studio éditorial

- campagnes, piliers de contenu et objectifs ;
- brouillons persistants, variantes par réseau, légendes, hashtags et appels à l'action ;
- médiathèque par client avec droits et provenance ;
- calendrier semaine/mois ;
- statuts `draft → review → approved → scheduled → published` ;
- duplication et adaptation d'un contenu à plusieurs formats.

Les types `ContentDraftRecord` et `PublicationTarget` constituent une ébauche, mais aucune table Dexie/Supabase ni interface ne les exploite encore.

### Lot 8 — Validation client

- portail simplifié par client ;
- commentaire contextualisé sur un visuel ou une légende ;
- approbation, refus motivé et demande de correction ;
- historique horodaté et identité de l'auteur ;
- verrouillage de la version approuvée avant programmation.

### Lot 9 — Connexion et publication

- OAuth côté serveur pour Meta, TikTok et LinkedIn ;
- stockage chiffré et rotation des jetons ;
- sélection explicite de la bonne Page ou du bon compte ;
- programmation serveur durable, reprise après erreur et protection contre les doublons ;
- statut précis par plateforme ;
- validation humaine juste avant la première publication réelle.

L'interface `SocialConnector` existe, mais `UnavailableSocialConnector` refuse aujourd'hui autorisation, synchronisation et déconnexion. Il faut remplacer progressivement cette classe par des connecteurs réels audités, sans exposer de secret dans le frontend.

### Lot 10 — Mesure, rapports et IA

- synchronisation des métriques réellement disponibles ;
- comparaison par période sans transformer une valeur absente en zéro ;
- meilleurs contenus et rapports PDF/CSV par client ;
- alertes d'expiration, échecs de publication et validations en attente ;
- aide IA pour idées, légendes et adaptations, toujours soumise à validation humaine ;
- tests de bout en bout, observabilité, politiques de conservation et suppression des données.

## Risques structurants

1. **Identité métier ambiguë** : un Brand Kit n'est pas à lui seul un client. Le Lot 6 doit résoudre ce point avant le calendrier.
2. **Deux sources de vérité** : les données visuelles sont locales et les espaces sont cloud. Une stratégie de synchronisation et de conflit sera nécessaire.
3. **Accès fournisseurs** : les APIs sociales exigent examens, permissions et parfois audits. Une interface prête ne garantit pas l'autorisation réelle.
4. **Publication irréversible** : la programmation doit être idempotente et auditable ; un simple minuteur navigateur ne suffit pas.
5. **Couverture faible de l'interface** : le dernier rapport historique donnait environ 39 % de couverture globale, avec peu de scénarios sur `App.tsx` et les grandes pages.
6. **Bundle principal volumineux** : le build historique signalait un chunk supérieur à 500 kB ; poursuivre le découpage dynamique avant d'ajouter le studio éditorial.

## Vocabulaire de reprise

- **Brand Kit** : règles visuelles d'une marque, pas l'identité complète du client.
- **Espace business** : périmètre d'autorisation Supabase regroupant des membres.
- **RLS** : règles PostgreSQL appliquées à chaque ligne selon l'utilisateur.
- **OAuth** : consentement donné à l'application pour accéder à une plateforme sans demander le mot de passe social.
- **Idempotence** : répétition d'une demande sans créer deux publications.
- **Local-first** : le travail principal reste utilisable et stocké sur l'appareil ; le cloud est complémentaire.
