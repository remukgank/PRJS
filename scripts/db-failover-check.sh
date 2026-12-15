#!/bin/bash
# Cek Neon tiap 5 menit (cron). Gagal 3x beruntun -> alihkan DATABASE_URL
# bot ke Postgres lokal (hasil backup mingguan terakhir), restart bot,
# kirim alert ke admin. Saat Neon pulih hanya alert, TIDAK balik otomatis:
# tulisan selama failover ada di lokal, balik ke Neon harus manual agar
# tidak split-brain.
set -uo pipefail
export PATH="/opt/npm/bin:$PATH"
cd "$(dirname "$0")/.."
# shellcheck disable=SC1091
source "$HOME/.config/prjs/db-failover.env"
STATE_DIR="$HOME/.config/prjs"
FAIL_FILE="$STATE_DIR/neon-fail-count"
ACTIVE_FILE="$STATE_DIR/failover-active"
mkdir -p logs

alert() {
  local token admin
  token=$(grep -E '^TELEGRAM_BOT_TOKEN=' .env | cut -d= -f2- | tr -d "\"'")
  admin=$(grep -E '^ADMIN_USER_IDS=' .env | cut -d= -f2- | tr -d "\"' " | cut -d, -f1)
  [ -n "$token" ] && [ -n "$admin" ] || return 0
  curl -fsS --max-time 15 "https://api.telegram.org/bot${token}/sendMessage" \
    --data-urlencode "chat_id=${admin}" \
    --data-urlencode "text=$1" >/dev/null 2>&1 || true
}

neon_ok() {
  PGCONNECT_TIMEOUT=10 /usr/lib/postgresql/18/bin/psql "$PRJS_NEON_URL" \
    -tAc 'SELECT 1' >/dev/null 2>&1
}

set_database_url() {
  python3 - "$1" <<'PY'
import sys
from pathlib import Path
p = Path(".env")
lines = p.read_text().splitlines()
out = [("DATABASE_URL=" + sys.argv[1]) if l.startswith("DATABASE_URL=") else l
       for l in lines]
p.write_text("\n".join(out) + "\n")
PY
  chmod 600 .env
}

if [ -f "$ACTIVE_FILE" ]; then
  if neon_ok; then
    if [ ! -f "$STATE_DIR/neon-recovered-alerted" ]; then
      touch "$STATE_DIR/neon-recovered-alerted"
      alert "PRJS: Neon sudah pulih, tapi bot masih jalan di Postgres lokal Mesin D. Balik ke Neon perlu manual agar data selama failover tidak hilang."
      echo "[failover] $(date -Is) Neon pulih, alert terkirim, tetap di lokal"
    fi
  fi
  exit 0
fi

if neon_ok; then
  echo 0 > "$FAIL_FILE"
  exit 0
fi

count=$(( $(cat "$FAIL_FILE" 2>/dev/null || echo 0) + 1 ))
echo "$count" > "$FAIL_FILE"
echo "[failover] $(date -Is) Neon gagal dicek (${count}/3)"
[ "$count" -lt 3 ] && exit 0

echo "[failover] $(date -Is) mengalihkan bot ke Postgres lokal"
set_database_url "$PRJS_LOCAL_URL"
touch "$ACTIVE_FILE"
rm -f "$STATE_DIR/neon-recovered-alerted"
pm2 restart prjs-bot >/dev/null
alert "PRJS: Neon tidak terjangkau 3x beruntun (limit/down). Bot dialihkan ke Postgres lokal Mesin D (data per backup mingguan terakhir)."
echo "[failover] $(date -Is) bot sekarang di Postgres lokal"
