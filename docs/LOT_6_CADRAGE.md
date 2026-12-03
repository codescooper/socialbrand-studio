# Lot 6 — Portefeuille multi-clients : proposition de cadrage

**Statut : validé le 3 décembre 2026** (voir « Décisions » en fin de document). Rédigé à partir du code de `master` (`e98e46c`).

## Objectif

Permettre à un community manager ou à une agence de gérer plusieurs clients de façon cloisonnée : choisir le client et la marque sur lesquels on travaille, inviter des collaborateurs avec des droits précis et retrouver ses Brand Kits sur tous ses appareils.

Exemple de référence : l'agence AWEMA gère Client A et Client B. Un éditeur affecté à A crée pour A sans rien voir de B.

## Point de départ (existant)

- Supabase : `business_workspaces`, `business_memberships` (rôles `owner`, `admin`, `editor`, `viewer`), `brand_kit_links` (simple lien vers un identifiant de Brand Kit **local**), RLS sur les 9 tables.
- Local (Dexie) : Brand Kits, projets, exports, lots, profils sociaux, sans notion de client.
- Le Brand Kit sert aujourd'hui d'identité de marque **et** de client : c'est l'ambiguïté à lever.

## Modèle proposé

```text
Espace (agence, existant)
 └─ Client            (nouveau)
     └─ Marque        (nouveau)
         └─ Brand Kit (synchronisé dans le cloud)
```

| Élément         | Changement                                                                                        |
| --------------- | ------------------------------------------------------------------------------------------------- |
| `clients`       | nouvelle table : nom, statut (actif/archivé), espace parent                                       |
| `brands`        | nouvelle table : nom, client parent                                                               |
| `brand_kits`    | nouvelle table : contenu JSON du Brand Kit + version ; remplace progressivement `brand_kit_links` |
| Logos           | bucket Storage privé, chemin `espace/client/…`, mêmes règles d'accès                              |
| `client_access` | nouvelle table : quel membre accède à quel client                                                 |
| `invitations`   | nouvelle table : e-mail, rôle, client(s) visés, expiration, jeton haché                           |
| `activity_log`  | journal des actions importantes (invitation, changement de droits, suppression, synchronisation)  |

## Droits proposés

| Rôle                 | Voit                 | Peut                                            |
| -------------------- | -------------------- | ----------------------------------------------- |
| Propriétaire / Admin | tous les clients     | gérer membres, invitations, clients, tout créer |
| Éditeur              | ses clients affectés | créer et modifier marques, Brand Kits, visuels  |
| Lecteur              | ses clients affectés | consulter et exporter                           |

Le rôle « validateur client » (personne côté client qui approuve) est préparé dans le modèle mais livré au Lot 8.

## Interface

- Sélecteur **Client › Marque** toujours visible dans l'en-tête ; le choix filtre Brand Kits, projets, exports et historique.
- Page **Clients** : liste, création, archivage.
- Page **Membres** : invitations par e-mail (lien magique), changement de rôle, retrait, affectation aux clients.
- Mode local conservé : un client par défaut « Mon entreprise » est créé sur l'appareil, sans compte.

## Données et synchronisation

- Synchronisés : clients, marques, Brand Kits (dont logos), membres et droits.
- Restent locaux : photos produits, projets, exports et lots (principe local-first inchangé).
- Conflits : version par Brand Kit ; en cas de modification concurrente, l'utilisateur choisit la version à garder (pas d'écrasement silencieux).
- Migration Dexie : chaque projet/export reçoit `clientId` et `brandId` ; les données existantes sont rattachées au client par défaut.

## Découpage en 3 PR

1. **6A — Socle cloud** : tables, RLS, fonctions sécurisées, tests SQL d'isolation (A ne voit pas B). La migration Supabase ne sera appliquée qu'avec ton feu vert.
2. **6B — Sélecteur et rattachement local** : sélecteur Client › Marque, migration Dexie, filtres.
3. **6C — Membres, invitations, synchronisation des Brand Kits, journal.**

## Critères d'acceptation

- Un éditeur affecté au Client A ne peut ni lire ni modifier les données du Client B (test RLS automatisé).
- Une invitation expirée ou déjà utilisée est refusée.
- Un Brand Kit modifié sur un appareil apparaît sur un autre après synchronisation, sans perte en cas de conflit.
- Le mode local fonctionne toujours sans compte.
- lint, typecheck, tests et build verts ; aucun secret dans le frontend.

## Hors périmètre

Calendrier, brouillons et studio éditorial (Lot 7), portail de validation client (Lot 8), OAuth et publication (Lot 9), métriques et IA (Lot 10).

## Questions à trancher

1. Garder deux niveaux **Client** et **Marque**, ou un seul niveau au départ (un client = une marque) ?
2. Accepter que les logos et Brand Kits des clients soient stockés sur Supabase (bucket privé) ?
3. Les invitations doivent-elles inclure dès maintenant des personnes côté client (lecture seule), ou seulement l'équipe interne ?
4. Ordre des PR : commencer par 6A (socle cloud) ou par 6B (sélecteur local, visible plus vite) ?

## Décisions (3 décembre 2026)

1. **Deux niveaux** Client › Marque en base ; l'interface reste simple quand un client n'a qu'une marque.
2. **Stockage cloud accepté** : Brand Kits et logos sur Supabase, bucket privé, accès limité par les droits.
3. **Invitations réservées à l'équipe interne** dans ce lot ; les personnes côté client arrivent au Lot 8.
4. **On commence par 6A** (socle cloud). La migration ne sera appliquée sur Supabase qu'avec un feu vert explicite.
