# SocialBrand Studio sur le kvm4

Application et API Supabase auto-hébergées sur **https://socialbrand.awema.cloud** (VPS kvm4, `ssh kvm4`).
Installé le 5 décembre 2026 ; remplace le projet Supabase.com `awema-social-brand-studio` (en pause, non repris : base neuve).

## Architecture

| Chemin public            | Service (conteneur)                      |
| ------------------------ | ---------------------------------------- |
| `/`                      | PWA statique — `socialbrand-web` (nginx) |
| `/backend/auth/v1/`      | GoTrue — `socialbrand-auth`              |
| `/backend/rest/v1/`      | PostgREST — `socialbrand-rest`           |
| `/backend/storage/v1/`   | Storage API — `socialbrand-storage`      |
| `/backend/functions/v1/` | Edge runtime — `socialbrand-functions`   |
| (interne)                | Postgres 17 — `socialbrand-db`           |

Traefik (conteneur `coolify-proxy`) route `socialbrand.awema.cloud` vers `socialbrand-web:8080`
via `/data/coolify/proxy/dynamic/socialbrand.yaml` (copie de `traefik-socialbrand.yaml`).

Côté application : `VITE_SUPABASE_URL=https://socialbrand.awema.cloud/backend` et
`VITE_SUPABASE_PUBLISHABLE_KEY=<ANON_KEY du .env serveur>` (clé publique).

## Fichiers sur le serveur

- `/opt/awema-socialbrand/backend/` : `compose.yaml`, `nginx.conf`, `.env` (secrets, root 600, **jamais versionné**), `volumes/`.
- `/opt/awema-socialbrand/migrations/` : copie des migrations du dépôt ; suivi dans `supabase_migrations.schema_migrations`.
- `/opt/awema-socialbrand/web/current/` : build servi ; `web/releases/<horodatage>/` : builds précédents.
- `/var/backups/socialbrand/` : sauvegardes faites avant chaque migration.

## Opérations

```sh
# Depuis le poste, dans le dépôt
tar czf sbs.tgz deploy/kvm4 supabase/migrations supabase/functions && scp sbs.tgz kvm4:/tmp/
ssh kvm4 'rm -rf /tmp/sbs-src && mkdir /tmp/sbs-src && tar xzf /tmp/sbs.tgz -C /tmp/sbs-src'

# Installation / mise à jour des fichiers (ne régénère jamais le .env existant)
ssh kvm4 'sudo sh /tmp/sbs-src/deploy/kvm4/install.sh /tmp/sbs-src'
# Démarrage
ssh kvm4 'sudo docker compose --project-directory /opt/awema-socialbrand/backend -f /opt/awema-socialbrand/backend/compose.yaml up -d'
# Migrations (sauvegarde automatique avant)
ssh kvm4 'sudo sh /tmp/sbs-src/deploy/kvm4/apply-migrations.sh'
```

Publication de l'application : construire avec les deux variables ci-dessus, copier `dist/` dans
`web/releases/<horodatage>/`, puis :

```sh
R=/opt/awema-socialbrand/web/releases/<horodatage>
# 1. Nouveaux fichiers versionnés d'abord, sans supprimer les anciens (une page déjà ouverte peut encore les demander)
rsync -a "$R/assets/" /opt/awema-socialbrand/web/current/assets/
# 2. Puis le reste (index.html, sw.js, manifeste), en gardant le dossier assets
rsync -a --delete --exclude /assets/ "$R/" /opt/awema-socialbrand/web/current/
# 3. Plus tard (après quelques jours), purger les fichiers de assets/ absents des deux dernières versions.
```

## E-mails

Liens de connexion envoyés par Resend depuis `no-reply@awema.cloud` (domaine vérifié le 14 décembre 2026,
enregistrements `resend._domainkey`, `send`, `rsend`). Clé dédiée `socialbrand-studio-smtp`, limitée à l'envoi
depuis awema.cloud, rangée dans `SMTP_PASS` du `.env` serveur.

## Restant à faire

- Sauvegarde nocturne de la base et du stockage (modèle : `/opt/awema-cuniworld/backend/backup.sh`).
- Décider du sort de GitHub Pages (pointe encore sur l'ancien Supabase.com en pause).
