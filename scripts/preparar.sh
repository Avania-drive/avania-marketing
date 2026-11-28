#!/usr/bin/env bash
# Pone en marcha Avania Marketing en este servidor (una sola vez). Lo ejecuta Pascual:
#   bash /root/avania-marketing/scripts/preparar.sh
# Claude no lee ni escribe los .env: este script crea el de Marketing sin enseñar nada en pantalla.
# Pasos: contraseña de la base y .env → dependencias → tablas → 59 piezas de Notion → PM2 → comprobación → tu usuario.
set -euo pipefail
DIR=/root/avania-marketing; ENV_FILE="$DIR/.env"; PM2N=avania-marketing; PORT=3005; PG=avania-postgres

paso() { printf '\n\033[1;36m▶ %s\033[0m\n' "$*"; }
mal()  { printf '\n\033[1;31m✗ %s\033[0m\n' "$*"; exit 1; }
bien() { printf '\033[1;32m✓ %s\033[0m\n' "$*"; }
cd "$DIR"

paso "Comprobaciones"
[ "$(docker inspect -f '{{.State.Health.Status}}' $PG 2>/dev/null)" = healthy ] || mal "El Postgres local no está en marcha (cd /root/avania-db && docker compose up -d)"
docker exec $PG psql -X -tAc "select 1 from pg_database where datname='avania_marketing'" -U postgres | grep -q 1 || mal "No existe la base avania_marketing (ver /root/avania-db/init/01-bases.sql)"
bien "Postgres y la base avania_marketing, listos"

paso "Configuración (.env)"
if [ -f "$ENV_FILE" ]; then
  bien "Ya existe: no lo toco"
else
  CLAVE=$(openssl rand -hex 24)
  docker exec -i $PG psql -X -q -v ON_ERROR_STOP=1 -U postgres -c "alter role marketing_app login password '$CLAVE'" >/dev/null
  umask 077
  {
    echo "# Avania Marketing. No subir a git ni copiar. Creado por scripts/preparar.sh el $(date +%F)."
    echo "PORT=$PORT"
    echo "DATABASE_URL=postgres://marketing_app:$CLAVE@127.0.0.1:5432/avania_marketing"
    echo "# Cifra la clave de Notion guardada en la base. Si se pierde, hay que volver a pegar la clave en Ajustes."
    echo "SECRETS_KEY=$(openssl rand -hex 32)"
  } > "$ENV_FILE"
  unset CLAVE
  bien "Creado con contraseña nueva para marketing_app (no se muestra)"
fi

paso "Dependencias"
npm ci --omit=dev --no-audit --no-fund >/dev/null && bien "Instaladas"

paso "Tablas"
npm run -s migrate

paso "Piezas de Notion (copia del 28-nov)"
npm run -s importar

paso "Arrancando con PM2"
if pm2 describe $PM2N >/dev/null 2>&1; then pm2 restart $PM2N >/dev/null; else pm2 start src/index.js --name $PM2N --cwd "$DIR" >/dev/null; fi
pm2 save >/dev/null
for i in $(seq 1 15); do curl -fs "http://127.0.0.1:$PORT/api/health" >/dev/null && break; sleep 1; done
curl -fs "http://127.0.0.1:$PORT/api/health" >/dev/null || { pm2 logs $PM2N --err --lines 20 --nostream; mal "No responde en el puerto $PORT"; }
bien "En marcha en 127.0.0.1:$PORT (Traefik lo sirve en https://marketing.goavania.com)"

paso "Tu usuario (superadministrador)"
CORREO=""
while [ -z "$CORREO" ]; do read -r -p "Correo con el que vas a entrar: " CORREO; done
npm run -s superadmin -- "$CORREO" "Pascual Vila"
echo
bien "Listo. Entra en https://marketing.goavania.com con esa contraseña temporal; te pedirá cambiarla."
echo "  Para que los cambios vayan también a Notion: Ajustes → Notion (pasos en pantalla)."
