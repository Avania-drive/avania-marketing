#!/usr/bin/env bash
# Activa el correo saliente de Avania Marketing con el mismo buzón SMTP que Avania Setex. Lo ejecuta Pascual:
#   bash /root/avania-marketing/scripts/correo.sh
# Copia SMTP_HOST, SMTP_PORT, SMTP_USER y SMTP_PASS del .env de Setex al de Marketing sin enseñarlos, y reinicia Marketing.
set -euo pipefail
ORIGEN=/root/avania-setex/.env; DESTINO=/root/avania-marketing/.env
bien() { printf '\033[1;32m✓ %s\033[0m\n' "$*"; }
mal()  { printf '\033[1;31m✗ %s\033[0m\n' "$*"; exit 1; }
[ -f "$ORIGEN" ] || mal "No encuentro la configuración de Setex"
[ -f "$DESTINO" ] || mal "Marketing aún no está preparado (bash scripts/preparar.sh)"
umask 077
TMP=$(mktemp)
grep -vE '^[[:space:]]*(SMTP_HOST|SMTP_PORT|SMTP_USER|SMTP_PASS)=' "$DESTINO" > "$TMP" || true
N=0
for K in SMTP_HOST SMTP_PORT SMTP_USER SMTP_PASS; do
  L=$(grep -E "^[[:space:]]*$K=" "$ORIGEN" | tail -1 || true)
  if [ -n "$L" ]; then echo "$L" >> "$TMP"; N=$((N + 1)); fi
done
[ "$N" -ge 3 ] || { rm -f "$TMP"; mal "Setex no tiene las claves SMTP completas: no cambio nada"; }
cat "$TMP" > "$DESTINO"; rm -f "$TMP"
bien "Correo configurado ($N valores copiados, no se muestran)"
pm2 restart avania-marketing >/dev/null && bien "Avania Marketing reiniciado (unos segundos sin servicio)"
echo "  Ahora, en Ajustes → Correo de cada mañana, pulsa «Enviarme una prueba»."
