#!/bin/sh
# Applique dans l'ordre les migrations de /opt/awema-socialbrand/migrations non encore appliquées.
# Chaque migration tourne dans une transaction ; une sauvegarde de la base est faite avant.
set -eu
umask 077
BASE=/opt/awema-socialbrand
DB=socialbrand-db
# Verrou exclusif partagé avec install.sh : une seule installation ou migration à la fois.
exec 9>/run/lock/awema-socialbrand.lock
flock 9
psql() { docker exec -i "$DB" psql -v ON_ERROR_STOP=1 -U postgres -d postgres "$@"; }

psql -q -c "create schema if not exists supabase_migrations; create table if not exists supabase_migrations.schema_migrations (version text primary key, name text, applied_at timestamptz not null default now());"
mkdir -p /var/backups/socialbrand
backup=$(mktemp -d "/var/backups/socialbrand/$(date -u +%Y%m%dT%H%M%SZ)-XXXX")
docker exec "$DB" pg_dump -U supabase_admin -d postgres -Fc > "$backup/before-migrations.dump"

for file in $(ls "$BASE"/migrations/[0-9]*.sql | sort); do
  name=$(basename "$file" .sql)
  version=${name%%_*}
  done=$(psql -tA -c "select 1 from supabase_migrations.schema_migrations where version = '$version'")
  if [ "$done" = "1" ]; then echo "déjà appliquée : $name"; continue; fi
  echo "application : $name"
  { echo "begin;"; cat "$file"; echo "insert into supabase_migrations.schema_migrations (version, name) values ('$version', '$name');"; echo "commit;"; } | psql -q
done
echo "migrations à jour (sauvegarde : $backup)"
