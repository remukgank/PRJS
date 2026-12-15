#!/usr/bin/env bash
# Start 9router di VPS/VM.
#
# Data persisten di <repo>/.9router, di-symlink ke $HOME/.9router supaya
# pindah mesin cukup bawa folder repo. Update TIDAK jalan otomatis saat
# restart supervisor; aktifkan sadar dengan PRJS_9ROUTER_UPDATE=1.
set -u

PRJS_ROOT="$(cd "$(dirname "$0")" && pwd)"
export PRJS_ROOT
# shellcheck disable=SC1091
source "$PRJS_ROOT/scripts/lib/runtime-env.sh"
prjs_load_dotenv

mkdir -p "$PRJS_ROOT/.9router"
if [ -L "$HOME/.9router" ] || [ ! -e "$HOME/.9router" ]; then
  ln -sfn "$PRJS_ROOT/.9router" "$HOME/.9router"
else
  echo "[start.sh] $HOME/.9router sudah ada dan bukan symlink — dibiarkan, data 9router pakai itu." >&2
fi

if ! command -v 9router >/dev/null 2>&1; then
  echo "[start.sh] ERROR: 9router tidak ditemukan. Install: npm install -g 9router" >&2
  exit 1
fi

if [ "${PRJS_9ROUTER_UPDATE:-0}" = "1" ]; then
  CURRENT="$(9router --version 2>/dev/null || echo "unknown")"
  LATEST="$(timeout 15 npm view 9router version --registry=https://registry.npmjs.org 2>/dev/null || echo "")"
  if [ -n "$LATEST" ] && [ "$CURRENT" != "$LATEST" ]; then
    echo "[start.sh] Update 9router $CURRENT -> $LATEST..."
    GLOBAL_ROOT="$(npm root -g)"
    rm -rf "$GLOBAL_ROOT/.9router-"* "$GLOBAL_ROOT/.better-sqlite3-"* 2>/dev/null || true
    if ! timeout 120 npm install -g "9router@$LATEST" --registry=https://registry.npmjs.org --no-audit --no-fund 2>&1 | tail -n 3; then
      echo "[start.sh] WARNING: update gagal, lanjut dengan versi $CURRENT" >&2
    fi
  else
    echo "[start.sh] 9router sudah terbaru ($CURRENT)"
  fi
fi

unset DISPLAY
exec 9router -n -l --skip-update
