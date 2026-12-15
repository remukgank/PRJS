#!/bin/bash
# Backup mingguan: dump Neon (utama) lalu restore ke Postgres lokal Mesin D
# sebagai cadangan failover. URL dibaca dari ~/.config/prjs/db-failover.env
# (chmod 600, di luar repo). Jangan jalankan saat failover aktif: data lokal
# yang lebih baru dari Neon akan tertimpa.
set -euo pipefail
cd "$(dirname "$0")/.."
# shellcheck disable=SC1091
source "$HOME/.config/prjs/db-failover.env"
if [ -f "$HOME/.config/prjs/failover-active" ]; then
  echo "[backup] failover aktif, backup dilewati agar data lokal tidak tertimpa"
  exit 0
fi
mkdir -p backups logs
DUMP="backups/neon-prjs-$(date +%Y%m%d-%H%M%S).sql"
/usr/lib/postgresql/18/bin/pg_dump "$PRJS_NEON_URL" \
  --no-owner --no-privileges --clean --if-exists -f "$DUMP"
chmod 600 "$DUMP"
/usr/lib/postgresql/18/bin/psql "$PRJS_LOCAL_URL" \
  -v ON_ERROR_STOP=1 -q -f "$DUMP" >/dev/null
# Simpan 4 dump terakhir.
ls -t backups/neon-prjs-*.sql | tail -n +5 | xargs -r rm -f
echo "[backup] $(date -Is) selesai: $DUMP ($(du -h "$DUMP" | cut -f1))"
