#!/bin/sh
# Première installation du backend SocialBrand sur le kvm4 (idempotent : ne régénère jamais un .env existant).
# Usage : sudo sh install.sh <dossier-du-depot-copie-sur-le-serveur>
set -eu
umask 077
SRC=${1:?dossier source}
BASE=/opt/awema-socialbrand
UPSTREAM=/opt/awema-cuniworld/supabase-upstream/docker
B=$BASE/backend

# Fichiers officiels Supabase (scripts d'initialisation de la base, routeur des fonctions) : copie du dépôt
# supabase/supabase déjà présente sur le kvm4 pour Cuniworld. Sur une autre machine, cloner ce dépôt et
# passer son dossier docker en second argument.
UPSTREAM=${2:-$UPSTREAM}
for required in "$UPSTREAM/volumes/db/roles.sql" "$UPSTREAM/volumes/functions/main/index.ts"; do
  [ -f "$required" ] || { echo "Fichier Supabase officiel introuvable : $required (voir l'en-tête du script)" >&2; exit 1; }
done

# Même verrou que apply-migrations.sh : une installation ne chevauche jamais une migration.
exec 9>/run/lock/awema-socialbrand.lock
flock 9

mkdir -p "$B/volumes/db" "$B/volumes/storage" "$B/volumes/functions" "$BASE/web" "$BASE/migrations"
for f in realtime.sql webhooks.sql roles.sql jwt.sql _supabase.sql logs.sql pooler.sql; do
  [ -f "$B/volumes/db/$f" ] || cp "$UPSTREAM/volumes/db/$f" "$B/volumes/db/$f"
done
chmod 644 "$B"/volumes/db/*.sql
# Fonctions : copie complète dans un dossier de préparation, puis remplacement dossier par dossier
# (le dossier monté dans le conteneur reste le même ; une copie interrompue ne touche pas la version en service).
F=$B/volumes/functions
STAGE=$(mktemp -d "$F/.staging-XXXXXX")
cp -r "$UPSTREAM/volumes/functions/main" "$STAGE/main"
cp "$UPSTREAM/volumes/functions/deno.jsonc" "$STAGE/deno.jsonc"
cp -r "$SRC/supabase/functions/business-workspaces" "$SRC/supabase/functions/_shared" "$STAGE/"
rm -f "$STAGE/_shared/"*.test.ts
chmod -R a+rX "$STAGE"
for item in main business-workspaces _shared deno.jsonc; do
  [ -e "$F/$item" ] && mv "$F/$item" "$STAGE/$item.old"
  mv "$STAGE/$item" "$F/$item"
done
rm -rf "$STAGE"

cp "$SRC/deploy/kvm4/compose.yaml" "$SRC/deploy/kvm4/nginx.conf" "$SRC/deploy/kvm4/security-headers.conf" "$B/"
chmod 644 "$B/compose.yaml" "$B/nginx.conf" "$B/security-headers.conf"

# Migrations : chaque fichier est écrit sous un nom temporaire puis renommé (jamais lu à moitié copié).
for file in "$SRC"/supabase/migrations/*.sql; do
  name=$(basename "$file")
  cp "$file" "$BASE/migrations/.$name.tmp"
  mv "$BASE/migrations/.$name.tmp" "$BASE/migrations/$name"
done

if [ ! -f "$B/.env" ]; then
  python3 - "$B/.env" <<'PY'
import base64, hashlib, hmac, json, secrets, sys, time
def b64(data): return base64.urlsafe_b64encode(data).rstrip(b"=").decode()
jwt_secret = secrets.token_urlsafe(48)
def token(role):
    header = b64(json.dumps({"alg": "HS256", "typ": "JWT"}).encode())
    now = int(time.time())
    payload = b64(json.dumps({"role": role, "iss": "supabase", "iat": now, "exp": now + 10 * 365 * 86400}).encode())
    sig = b64(hmac.new(jwt_secret.encode(), f"{header}.{payload}".encode(), hashlib.sha256).digest())
    return f"{header}.{payload}.{sig}"
site = "https://socialbrand.awema.cloud"
values = {
    "POSTGRES_PASSWORD": secrets.token_hex(24),
    "POSTGRES_HOST": "db",
    "POSTGRES_DB": "postgres",
    "POSTGRES_PORT": "5432",
    "JWT_SECRET": jwt_secret,
    "JWT_EXPIRY": "3600",
    "ANON_KEY": token("anon"),
    "SERVICE_ROLE_KEY": token("service_role"),
    "SITE_URL": site + "/",
    "API_EXTERNAL_URL": site + "/backend/auth/v1",
    "SUPABASE_PUBLIC_URL": site + "/backend",
    "ADDITIONAL_REDIRECT_URLS": site + "/**,http://127.0.0.1:1420/**,https://codescooper.github.io/socialbrand-studio/**",
    "ALLOWED_ORIGINS": site + ",http://127.0.0.1:1420,https://codescooper.github.io",
    "DISABLE_SIGNUP": "false",
    # E-mails : Resend (domaine awema.cloud vérifié). Mettre dans SMTP_PASS une clé Resend « sending access » limitée à awema.cloud.
    "SMTP_ADMIN_EMAIL": "no-reply@awema.cloud",
    "SMTP_HOST": "smtp.resend.com",
    "SMTP_PORT": "587",
    "SMTP_USER": "resend",
    "SMTP_PASS": "a-configurer",
    "SMTP_SENDER_NAME": "SocialBrand Studio",
}
with open(sys.argv[1], "w") as f:
    for key, value in values.items():
        f.write(f"{key}={value}\n")
PY
  chmod 600 "$B/.env"
fi
echo "installé dans $B"
