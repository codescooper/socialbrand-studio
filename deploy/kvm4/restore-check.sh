#!/bin/sh
# Vérifie qu'une sauvegarde SocialBrand se restaure, sans toucher à la production.
#
#   sudo sh restore-check.sh            # dernière copie hors site (R2) : téléchargée puis déchiffrée
#   sudo sh restore-check.sh --local    # dernière sauvegarde de /var/backups/socialbrand
#
# Contrôle les empreintes, liste le stockage, restaure les rôles puis la base dans un conteneur
# jetable (même image que socialbrand-db, sans réseau), et compare le nombre de lignes de chaque
# table des schémas public, auth, storage et supabase_migrations avec la base en service.
# Le conteneur et les fichiers déchiffrés sont supprimés à la fin.
set -eu
umask 077

BASE=${SOCIALBRAND_BACKUP_DIR:-/var/backups/socialbrand}
DB=${SOCIALBRAND_DB_CONTAINER:-socialbrand-db}
OPS=/opt/awema-ops
C=socialbrand-restore-check
MODE=${1:-r2}

[ "$(id -u)" -eq 0 ] || { echo "à lancer en root" >&2; exit 1; }
W=$(mktemp -d "$BASE/.restore-check-XXXXXX")
trap 'docker rm -f $C >/dev/null 2>&1 || true; rm -rf "$W"' EXIT
trap 'exit 1' INT TERM HUP

if [ "$MODE" = --local ]; then
  L=$(cat "$BASE/latest-success")
  cp -a "$BASE/$L" "$W/$L"
  echo "sauvegarde locale : $BASE/$L"
else
  L=$(cat "$BASE/latest-offsite")
  python3 -I - "$OPS" "$L" "$W" <<'PY'
import hashlib, pathlib, sys
ops, stamp, work = sys.argv[1:4]
sys.path.insert(0, ops)
import awema_s3
cfg = awema_s3.load_config(ops + "/keys/awema-r2.env")
key = awema_s3.object_key(cfg, "socialbrand", "daily", "socialbrand-%s.tgz.age" % stamp)
body = awema_s3.get(cfg, key)
if hashlib.sha256(body).hexdigest() != awema_s3.head(cfg, key).get("x-amz-meta-sha256"):
    sys.exit("empreinte R2 différente")
pathlib.Path(work, "bundle.tgz.age").write_bytes(body)
print("téléchargé depuis R2 :", key, len(body), "octets, empreinte OK")
PY
  /usr/local/bin/age -d -i "$OPS/keys/awema-backup-pq.agekey" "$W/bundle.tgz.age" | tar -xz -C "$W"
  echo "déchiffré"
fi

cd "$W/$L"
sha256sum -c --quiet SHA256SUMS && echo "empreintes OK"
echo "stockage : $(tar -tzf storage.tar.gz | grep -vc '/$') fichier(s)"

IMG=$(docker inspect "$DB" --format '{{.Config.Image}}')
docker run -d --name $C --network none \
  -e POSTGRES_PASSWORD="jetable-$(head -c 12 /dev/urandom | od -An -tx1 | tr -d ' \n')" "$IMG" > /dev/null
ready=0
for _ in $(seq 1 60); do
  if docker exec $C pg_isready -U postgres -h localhost > /dev/null 2>&1; then ready=1; break; fi
  sleep 2
done
[ $ready = 1 ] || { echo "le conteneur jetable ne démarre pas" >&2; exit 1; }
sleep 5   # laisser finir les scripts d'initialisation de l'image

docker cp roles.sql $C:/tmp/roles.sql
docker cp database.dump $C:/tmp/database.dump
# Les rôles standard existent déjà dans l'image ; seuls les autres sont créés.
docker exec $C psql -U supabase_admin -d postgres -q -f /tmp/roles.sql > roles.log 2>&1 || true
if grep ERROR roles.log | grep -qv 'already exists'; then grep ERROR roles.log | grep -v 'already exists' >&2; exit 1; fi
docker exec $C psql -U supabase_admin -d postgres -qc 'create database restored'
docker exec $C pg_restore -U supabase_admin -d restored --exit-on-error /tmp/database.dump
echo "pg_restore : OK, sans erreur"

COUNTS="select format('%s.%s=%s', schemaname, relname,
  (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from %I.%I', schemaname, relname), false, true, '')))[1]::text)
  from pg_stat_user_tables where schemaname in ('public','auth','storage','supabase_migrations') order by 1"
docker exec "$DB" psql -U supabase_admin -d postgres -Atc "$COUNTS" > live.txt
docker exec $C psql -U supabase_admin -d restored -Atc "$COUNTS" > restored.txt
echo "tables comparées : $(wc -l < live.txt)"
if diff live.txt restored.txt; then
  echo "RESTAURATION OK : mêmes tables, mêmes nombres de lignes que la production"
else
  echo "ÉCARTS (lignes < production, > restauré). Normal seulement si la base a changé depuis la sauvegarde." >&2
  exit 1
fi
