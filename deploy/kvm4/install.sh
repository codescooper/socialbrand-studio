#!/bin/sh
# Première installation du backend SocialBrand sur le kvm4 (idempotent : ne régénère jamais un .env existant).
# Usage : sudo sh install.sh <dossier-du-depot-copie-sur-le-serveur>
set -eu
umask 077
SRC=${1:?dossier source}
BASE=/opt/awema-socialbrand
UPSTREAM=/opt/awema-cuniworld/supabase-upstream/docker
B=$BASE/backend

mkdir -p "$B/volumes/db" "$B/volumes/storage" "$B/volumes/functions" "$BASE/web" "$BASE/migrations"
for f in realtime.sql webhooks.sql roles.sql jwt.sql _supabase.sql logs.sql pooler.sql; do
  [ -f "$B/volumes/db/$f" ] || cp "$UPSTREAM/volumes/db/$f" "$B/volumes/db/$f"
done
chmod 644 "$B"/volumes/db/*.sql
rm -rf "$B/volumes/functions/main"
cp -r "$UPSTREAM/volumes/functions/main" "$B/volumes/functions/main"
cp "$UPSTREAM/volumes/functions/deno.jsonc" "$B/volumes/functions/deno.jsonc"
rm -rf "$B/volumes/functions/business-workspaces" "$B/volumes/functions/_shared"
cp -r "$SRC/supabase/functions/business-workspaces" "$SRC/supabase/functions/_shared" "$B/volumes/functions/"
rm -f "$B/volumes/functions/_shared/"*.test.ts
chmod -R a+rX "$B/volumes/functions"
cp "$SRC/deploy/kvm4/compose.yaml" "$SRC/deploy/kvm4/nginx.conf" "$B/"
chmod 644 "$B/compose.yaml" "$B/nginx.conf"
cp "$SRC"/supabase/migrations/*.sql "$BASE/migrations/"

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
    "ALLOWED_ORIGINS": site + ",http://127.0.0.1:1420",
    "DISABLE_SIGNUP": "false",
    # E-mails : à remplacer par un vrai SMTP (Resend) ; tant que ce n'est pas fait, les liens de connexion ne partent pas.
    "SMTP_ADMIN_EMAIL": "no-reply@awema.cloud",
    "SMTP_HOST": "smtp.invalid",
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
