#!/bin/sh
# Sauvegarde nocturne de SocialBrand Studio sur le kvm4 (lancée par socialbrand-backup.timer).
#
# Contenu de /var/backups/socialbrand/<horodatage UTC>/ (dossier 700, fichiers 600, root) :
#   database.dump    pg_dump -Fc de la base « postgres » (vérifié par pg_restore --list)
#   roles.sql        rôles Postgres, sans mots de passe
#   storage.tar.gz   fichiers du stockage (logos) : backend/volumes/storage
#   backend.env      .env du serveur (SECRETS)
#   compose.yaml     compose du serveur
#   SHA256SUMS       empreintes des fichiers ci-dessus
#
# Hors site : si le mécanisme commun /opt/awema-ops est présent (clés age + accès R2),
# le dossier est archivé, chiffré pour les clés Awema (serveur + clé hors ligne du propriétaire),
# déchiffré pour contrôle, puis envoyé sous <S3_PREFIX>/socialbrand/daily/. Le script n'écrit rien
# dans /opt/awema-ops : il ne fait que lire ses clés et importer awema_s3.py.
#
# Rétention : sauvegardes locales de plus de KEEP_DAYS jours supprimées (les 3 plus récentes sont
# toujours gardées) ; copies hors site de plus de OFFSITE_KEEP_DAYS jours supprimées, seulement
# sous le préfixe socialbrand/daily/. Les sauvegardes « <horodatage>-XXXX » d'apply-migrations.sh
# ne sont jamais touchées.
#
# Code de sortie non nul si la sauvegarde locale OU la copie hors site échoue
# (la sauvegarde locale réussie reste en place dans ce dernier cas).
set -eu
umask 077

BACKEND=${SOCIALBRAND_BACKEND:-/opt/awema-socialbrand/backend}
BASE=${SOCIALBRAND_BACKUP_DIR:-/var/backups/socialbrand}
KEEP_DAYS=${SOCIALBRAND_BACKUP_KEEP_DAYS:-14}
OFFSITE=${SOCIALBRAND_BACKUP_OFFSITE:-auto}          # auto | off
OFFSITE_KEEP_DAYS=${SOCIALBRAND_BACKUP_OFFSITE_KEEP_DAYS:-30}
DB=${SOCIALBRAND_DB_CONTAINER:-socialbrand-db}
OPS=/opt/awema-ops
AGE=/usr/local/bin/age
RECIPIENTS=$OPS/keys/awema-backup-pq.recipients
IDENTITY=$OPS/keys/awema-backup-pq.agekey
R2_ENV=$OPS/keys/awema-r2.env

log() { printf '%s %s\n' "$(date -u +%FT%TZ)" "$*"; }
die() { log "ERREUR: $*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "à lancer en root"
case $KEEP_DAYS$OFFSITE_KEEP_DAYS in *[!0-9]*) die "durées de rétention invalides" ;; esac
[ "$KEEP_DAYS" -ge 1 ] && [ "$OFFSITE_KEEP_DAYS" -ge 1 ] || die "rétention minimale : 1 jour"

mkdir -p "$BASE"
chown root:root "$BASE"
chmod 700 "$BASE"

# Une seule sauvegarde à la fois.
exec 9>"$BASE/.lock"
flock -n 9 || die "une sauvegarde est déjà en cours"

stamp=$(date -u +%Y%m%dT%H%M%SZ)
dest=$BASE/$stamp
work=$BASE/.partial-$stamp
offsite_tmp=
cleanup() {
  rm -rf "$work"
  [ -z "$offsite_tmp" ] || rm -rf "$offsite_tmp"
}
trap cleanup EXIT
trap 'exit 1' INT TERM HUP
[ ! -e "$dest" ] || die "$dest existe déjà"
mkdir "$work"

# --- 1. Sauvegarde locale -------------------------------------------------------------
log "base : pg_dump de $DB"
docker exec "$DB" pg_dump -U supabase_admin -d postgres -Fc > "$work/database.dump"
docker exec "$DB" pg_dumpall -U supabase_admin --roles-only --no-role-passwords > "$work/roles.sql"
[ -s "$work/database.dump" ] || die "dump vide"
# Le dump doit être lisible de bout en bout.
docker exec -i "$DB" pg_restore --list < "$work/database.dump" > /dev/null

log "stockage : $BACKEND/volumes/storage"
[ -d "$BACKEND/volumes/storage" ] || die "dossier de stockage absent"
tar -czf "$work/storage.tar.gz" -C "$BACKEND/volumes" storage

cp "$BACKEND/.env" "$work/backend.env"
cp "$BACKEND/compose.yaml" "$work/compose.yaml"

(cd "$work" && sha256sum database.dump roles.sql storage.tar.gz backend.env compose.yaml > SHA256SUMS)
chown -R root:root "$work"
chmod 600 "$work"/*
chmod 700 "$work"
mv "$work" "$dest"
printf '%s\n' "$stamp" > "$BASE/latest-success"
chmod 600 "$BASE/latest-success"
log "sauvegarde locale : $dest ($(du -sh "$dest" | cut -f1))"

# --- 2. Rétention locale --------------------------------------------------------------
# Seuls les dossiers faits par ce script (nom AAAAMMJJTHHMMSSZ exact, avec SHA256SUMS et
# storage.tar.gz) sont concernés ; les 3 plus récents restent toujours.
find "$BASE" -mindepth 1 -maxdepth 1 -type d -name '[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]T[0-9][0-9][0-9][0-9][0-9][0-9]Z' \
  | sort -r | while read -r old; do
  if [ -f "$old/SHA256SUMS" ] && [ -f "$old/storage.tar.gz" ]; then printf '%s\n' "$old"; fi
done | tail -n +4 | while read -r old; do
  if [ -n "$(find "$old" -maxdepth 0 -mtime +"$KEEP_DAYS")" ]; then
    log "rétention : suppression de $old"
    rm -rf "$old"
  fi
done
# Restes d'une sauvegarde interrompue.
find "$BASE" -mindepth 1 -maxdepth 1 -type d \( -name '.partial-*' -o -name '.offsite-*' \) -mtime +1 -exec rm -rf {} +

# --- 3. Copie hors site (mécanisme commun Awema, en lecture seule) -------------------
if [ "$OFFSITE" = off ]; then
  log "hors site : désactivé (SOCIALBRAND_BACKUP_OFFSITE=off)"
  exit 0
fi
for f in "$AGE" "$RECIPIENTS" "$IDENTITY" "$R2_ENV" "$OPS/awema_s3.py"; do
  [ -e "$f" ] || die "hors site impossible : $f absent (SOCIALBRAND_BACKUP_OFFSITE=off pour s'en passer)"
done
# Exiger la clé hors ligne du propriétaire en plus de la clé serveur : sinon une copie R2
# deviendrait illisible si le kvm4 était perdu.
[ "$(grep -c '^age1' "$RECIPIENTS")" -ge 2 ] || die "hors site : il faut au moins 2 destinataires age"

offsite_tmp=$(mktemp -d "$BASE/.offsite-XXXXXX")
name=socialbrand-$stamp.tgz.age
tar -czf "$offsite_tmp/bundle.tgz" -C "$BASE" "$stamp"
"$AGE" -R "$RECIPIENTS" -o "$offsite_tmp/$name" "$offsite_tmp/bundle.tgz"
# Contrôle : le chiffré doit redonner exactement l'archive.
plain_sum=$(sha256sum < "$offsite_tmp/bundle.tgz" | cut -d' ' -f1)
check_sum=$("$AGE" -d -i "$IDENTITY" "$offsite_tmp/$name" | sha256sum | cut -d' ' -f1)
[ "$plain_sum" = "$check_sum" ] || die "hors site : le déchiffrement de contrôle ne correspond pas"
rm -f "$offsite_tmp/bundle.tgz"

log "hors site : envoi de $name"
python3 -I - "$OPS" "$R2_ENV" "$offsite_tmp/$name" "$OFFSITE_KEEP_DAYS" <<'PY'
import datetime, hashlib, pathlib, sys
ops, env, path, keep_days = sys.argv[1], sys.argv[2], pathlib.Path(sys.argv[3]), int(sys.argv[4])
sys.path.insert(0, ops)
import awema_s3

cfg = awema_s3.load_config(env)
if cfg is None:
    sys.exit("hors site : accès R2 non configuré")
folder = awema_s3.object_key(cfg, "socialbrand", "daily") + "/"
digest = hashlib.sha256(path.read_bytes()).hexdigest()
key = folder + path.name
awema_s3.put_file(cfg, key, path, digest)
meta = awema_s3.head(cfg, key)
if meta.get("x-amz-meta-sha256") != digest or int(meta.get("content-length", "-1")) != path.stat().st_size:
    sys.exit("hors site : vérification de l'objet R2 échouée")
print("hors site : envoyé et vérifié :", key, flush=True)

# Rétention distante, limitée à socialbrand/daily/ ; les 3 plus récentes restent toujours.
limit = datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(days=keep_days)
items = sorted(
    (k for k in awema_s3.list_keys(cfg, folder) if k[0].startswith(folder) and k[0].endswith(".tgz.age")),
    key=lambda k: k[0], reverse=True,
)
for obj_key, _size, modified in items[3:]:
    when = datetime.datetime.fromisoformat(modified.replace("Z", "+00:00"))
    if when < limit:
        try:
            awema_s3._request(cfg, "DELETE", obj_key)
            print("hors site : rétention, supprimé :", obj_key, flush=True)
        except awema_s3.S3Error as error:
            print("hors site : rétention impossible (non bloquant) :", error, flush=True)
PY
printf '%s\n' "$stamp" > "$BASE/latest-offsite"
chmod 600 "$BASE/latest-offsite"
log "terminé"
