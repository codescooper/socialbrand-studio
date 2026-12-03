# Backend sécurisé — Lot 5B

## Choix d’architecture

Le backend retenu est Supabase : Auth pour les sessions, PostgreSQL pour les données cloud, Row Level Security pour l’isolation multi-business et Edge Functions pour les opérations serveur. La PWA reste utilisable sans configuration cloud.

Versions validées le 15 juillet 2026 :

- `@supabase/supabase-js` 2.110.5 ;
- Supabase CLI 2.109.1 ;
- PostgreSQL local 17 selon `supabase/config.toml`.

## Données cloud

- `profiles` : profil minimal lié à `auth.users` ;
- `business_workspaces` : espaces business ;
- `business_memberships` : rôles `owner`, `admin`, `editor`, `viewer` ;
- `brand_kit_links` : relation entre un Brand Kit local et un espace ;
- `social_connections` : métadonnées non sensibles des futures connexions ;
- `social_credentials` : ciphertext AES-GCM, IV et version de clé, jamais lisibles par le frontend ;
- `oauth_states` : hash des futurs états OAuth, expiration et consommation ;
- `social_sync_jobs` : état des futures synchronisations ;
- `security_audit_events` : événements techniques sans secret.

Toutes les tables du schéma public ont RLS activée. Les colonnes utilisées par les politiques et clés étrangères sont indexées. `social_credentials`, `oauth_states` et `security_audit_events` n’accordent aucun accès aux rôles `anon` ou `authenticated`.

## Authentification

Le premier parcours utilise un lien magique envoyé par Supabase Auth. Aucun mot de passe n’est collecté par SocialBrand Studio. La session Supabase est distincte des futurs credentials sociaux.

## Variables

Frontend public :

- `VITE_SUPABASE_URL` ;
- `VITE_SUPABASE_PUBLISHABLE_KEY`.

Edge Functions uniquement :

- `SOCIAL_TOKEN_ENCRYPTION_KEY` : clé AES de 32 octets encodée en base64 ;
- `SOCIAL_TOKEN_KEY_VERSION` ;
- `ALLOWED_ORIGINS` : origines HTTP exactes séparées par des virgules, sans chemin ; par exemple `https://codescooper.github.io`.

Ne jamais placer une clé `service_role`, un secret de fournisseur ou la clé de chiffrement dans une variable `VITE_*`.

## Environnements

Créer trois projets Supabase séparés : développement, préproduction et production. Ne jamais réutiliser les clés de chiffrement ou les credentials fournisseurs entre environnements. Les URL GitHub Pages doivent être ajoutées explicitement aux URL Auth ; leur origine, sans chemin, doit être ajoutée à `ALLOWED_ORIGINS`.

## Installation locale

1. Copier `.env.example` vers `.env.local` et renseigner uniquement les valeurs publiques locales.
2. Lancer `npx supabase start`.
3. Appliquer les migrations avec `npx supabase db reset`.
4. Lancer la fonction avec `npx supabase functions serve business-workspaces --env-file .env.local`.
5. Exécuter `npm run dev`.

## Déploiement

1. Créer ou sélectionner le projet Supabase de l’environnement.
2. Exécuter `npx supabase link --project-ref <ref>`.
3. Contrôler les migrations avec `npx supabase db push --dry-run`, puis les appliquer.
4. Définir les secrets Edge Functions avec `npx supabase secrets set --env-file <fichier-non-versionné>` ; `ALLOWED_ORIGINS` doit contenir les origines réelles du navigateur, sans chemin.
5. Déployer `business-workspaces`.
6. Configurer les deux variables publiques dans le build PWA.

## Validation du déploiement

- `npm run cloud:check` contrôle les quinze tables, leur RLS, le caractère privé du bucket `brand-assets` et l’absence de secrets serveur dans le frontend.
- Une requête CORS `OPTIONS` depuis une origine autorisée doit répondre en 204 sans corps ; une origine inconnue doit être refusée en 403.
- Les RPC `create_business_workspace` et `link_brand_kit` sont volontairement exécutables par `authenticated`. Elles valident `auth.uid()` et les rôles, utilisent un `search_path` vide et ne sont pas accordées à `anon` ou `public`.
- Le test d’acceptation final utilise une adresse e-mail réelle : lien magique, création d’un espace, puis liaison d’un Brand Kit.

## Lot 6A — Portefeuille multi-clients

Migration `20261203120000_multi_client_portfolio.sql` (non appliquée sur un projet distant tant qu'elle n'a pas été validée).

### Modèle

`Espace (business_workspaces) › Client (clients) › Marque (brands) › Brand Kit (brand_kits)`. Chaque table enfant porte `workspace_id` et `client_id` ; des clés étrangères composites empêchent de rattacher une marque ou un Brand Kit à un client d'un autre espace. Un déclencheur interdit ensuite de déplacer une ligne vers un autre espace, client ou marque.

- `brand_kits.content` : JSON du Brand Kit (256 Ko maximum), `version` incrémentée à chaque modification. Le frontend met à jour avec `where id = … and version = …` : zéro ligne modifiée signale un conflit à présenter à l'utilisateur.
- `brand_kits.logo_path` : chemin dans le bucket privé `brand-assets`, au format `<workspace_id>/<client_id>/<fichier>` (PNG, JPEG ou WebP, 2 Mo maximum).
- `client_access` : affectation d'un membre éditeur ou lecteur à un client. Supprimée automatiquement quand le membre quitte l'espace.
- `workspace_invitations` : invitations internes. Seule l'empreinte SHA-256 du jeton est stockée et elle n'est lisible par aucun rôle navigateur.
- `activity_log` : journal des invitations, changements de rôle, accès et suppressions, lisible par les propriétaires et administrateurs uniquement.

### Droits

| Rôle              | Clients visibles | Clients                    | Marques et Brand Kits                             | Membres et invitations               |
| ----------------- | ---------------- | -------------------------- | ------------------------------------------------- | ------------------------------------ |
| `owner` / `admin` | tous             | créer, modifier, supprimer | tout                                              | inviter, changer les rôles, affecter |
| `editor`          | affectés         | lecture                    | créer, modifier (suppression réservée aux admins) | —                                    |
| `viewer`          | affectés         | lecture                    | lecture                                           | —                                    |

Seul le propriétaire peut nommer ou retirer un administrateur ; le rôle `owner` n'est jamais modifiable par ces fonctions.

### RPC

`create_workspace_invitation` (retourne le jeton une seule fois, valable 7 jours), `accept_workspace_invitation` (l'e-mail du compte doit correspondre), `revoke_workspace_invitation`, `grant_client_access`, `revoke_client_access`, `set_workspace_member_role`, `remove_workspace_member`. Toutes vérifient `auth.uid()` et le rôle, utilisent un `search_path` vide et ne sont pas accordées à `anon`.

L'envoi de l'e-mail d'invitation, l'interface et la synchronisation des Brand Kits locaux arrivent dans les lots 6B et 6C. `brand_kit_links` est conservée pour compatibilité.

### Tests SQL

`supabase/tests/multi_clients.sql` vérifie notamment qu'un éditeur affecté au client A1 ne voit ni ne modifie rien du client A2, qu'un autre espace ne voit rien, que le lecteur ne peut rien écrire, que les invitations sont à usage unique et liées à l'e-mail, et que les logos respectent le même cloisonnement. Exécution locale :

```bash
npx supabase start
npx supabase db reset
psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/rls.sql -f supabase/tests/multi_clients.sql
```

Le script se termine par `multi_clients: OK` et annule toutes ses écritures.

## Limites du Lot 5B

Le Lot 5B ne connecte encore aucun réseau social. Les contrats OAuth et le chiffrement sont préparés, mais aucun jeton Meta, TikTok ou LinkedIn n’est accepté tant qu’un connecteur serveur audité n’est pas ajouté.
