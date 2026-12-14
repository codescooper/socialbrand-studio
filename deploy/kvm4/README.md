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
- `/opt/awema-socialbrand/bin/` : `backup.sh` et `restore-check.sh` (copies de ce dossier, root 700).
- `/var/backups/socialbrand/` : sauvegardes nocturnes (`<horodatage>/`) et sauvegardes faites avant chaque migration (`<horodatage>-XXXX/`).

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

## Sauvegardes

Chaque nuit vers **02:45 UTC** (heure d'Abidjan), `socialbrand-backup.timer` lance `backup.sh`, qui écrit
`/var/backups/socialbrand/<horodatage UTC>/` (dossier 700, fichiers 600, root) :

| Fichier          | Contenu                                                    |
| ---------------- | ---------------------------------------------------------- |
| `database.dump`  | `pg_dump -Fc` de la base (relu par `pg_restore --list`)    |
| `roles.sql`      | rôles Postgres, sans mots de passe                         |
| `storage.tar.gz` | fichiers du stockage (logos) : `backend/volumes/storage`   |
| `backend.env`    | `.env` du serveur — **contient les secrets**               |
| `compose.yaml`   | compose du serveur                                         |
| `SHA256SUMS`     | empreintes des fichiers ci-dessus                          |

**Copie hors site** : le dossier est ensuite archivé, chiffré avec `age` pour les clés Awema communes
(`/opt/awema-ops/keys/awema-backup-pq.recipients` : clé du serveur **et** clé hors ligne du propriétaire),
déchiffré pour contrôle, puis envoyé sur Cloudflare R2 avec l'accès commun (`/opt/awema-ops/keys/awema-r2.env`,
client `awema_s3.py`) sous `awema/socialbrand/daily/socialbrand-<horodatage>.tgz.age`. Le script ne fait que
lire dans `/opt/awema-ops` : la sauvegarde générale `awema-backup` (`backup.py`) n'est pas modifiée.

**Rétention** : 14 jours en local, 30 jours sur R2 ; les 3 sauvegardes les plus récentes restent toujours.
Seuls les dossiers créés par `backup.sh` sont supprimés : les sauvegardes `-XXXX` d'`apply-migrations.sh` restent.
Réglages facultatifs dans `/opt/awema-socialbrand/backup.env` (non versionné) : `SOCIALBRAND_BACKUP_KEEP_DAYS`,
`SOCIALBRAND_BACKUP_OFFSITE_KEEP_DAYS`, `SOCIALBRAND_BACKUP_OFFSITE=off`.

`latest-success` et `latest-offsite` donnent l'horodatage de la dernière sauvegarde locale et hors site.
Le service échoue (visible dans `systemctl --failed`) si la sauvegarde locale ou la copie R2 échoue ;
la sauvegarde locale reste en place dans le second cas.

```sh
# Installation / mise à jour (après avoir copié le dépôt dans /tmp/sbs-src, voir « Opérations »)
ssh kvm4 'cd /tmp/sbs-src/deploy/kvm4 \
  && sudo install -d -m 700 /opt/awema-socialbrand/bin \
  && sudo install -m 700 backup.sh restore-check.sh /opt/awema-socialbrand/bin/ \
  && sudo install -m 644 socialbrand-backup.service socialbrand-backup.timer /etc/systemd/system/ \
  && sudo systemctl daemon-reload && sudo systemctl enable --now socialbrand-backup.timer'

# Sauvegarde à la main, puis journal
ssh kvm4 'sudo systemctl start socialbrand-backup.service && sudo journalctl -u socialbrand-backup -n 20 -o cat'
# Prochain passage
ssh kvm4 'systemctl list-timers socialbrand-backup.timer'

# Vérifier qu'une sauvegarde se restaure (conteneur jetable, sans réseau ; la production n'est pas touchée)
ssh kvm4 'sudo /opt/awema-socialbrand/bin/restore-check.sh'          # dernière copie R2
ssh kvm4 'sudo /opt/awema-socialbrand/bin/restore-check.sh --local'  # dernière sauvegarde locale
```

### Restaurer pour de vrai

Procédure non encore jouée sur la production (seul `restore-check.sh` l'a été). À faire avec précaution, après une sauvegarde de l'état actuel (`systemctl start socialbrand-backup`).
Depuis R2 (kvm4 perdu) : télécharger l'objet et le déchiffrer avec la clé hors ligne du propriétaire
(`age -d -i <clé> socialbrand-<horodatage>.tgz.age | tar xz`) ; sur le kvm4, la clé serveur suffit.

```sh
cd /var/backups/socialbrand/<horodatage> && sha256sum -c SHA256SUMS
cd /opt/awema-socialbrand/backend
docker compose stop auth rest storage functions
# Base : recréer les objets à l'identique (les rôles standard existent déjà dans l'image)
docker exec -i socialbrand-db psql -U supabase_admin -d postgres < roles.sql    # erreurs « already exists » normales
docker exec -i socialbrand-db pg_restore -U supabase_admin -d postgres --clean --if-exists < database.dump
# Stockage
mv volumes/storage volumes/storage.avant-restauration && tar xzf .../storage.tar.gz -C volumes
docker compose up -d
```

Vérification du 14 décembre 2026 : sauvegarde lancée à la main, copie R2 téléchargée, déchiffrée et restaurée
dans un conteneur jetable `supabase/postgres:17.6.1.136` : `pg_restore` sans erreur, 55 tables identiques
à la production (nombre de lignes), 2 migrations restaurées.

## Restant à faire

- **E-mails de connexion** : le `.env` contient un SMTP factice (`smtp.invalid`) ; les liens magiques ne partent pas
  tant qu'un vrai SMTP (Resend avec un domaine vérifié) n'est pas renseigné (`SMTP_*`), puis `up -d auth`.
