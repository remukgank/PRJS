#!/usr/bin/env bash
# Start FlareSolverr di VPS/VM (Debian/Ubuntu), tanpa Docker/nix/Replit.
#
# Foreground + exec: supervisor (PM2/systemd) yang mengurus restart dan log.
# Setup sekali: bash scripts/setup-flaresolverr.sh
set -u

PRJS_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
export PRJS_ROOT
# shellcheck disable=SC1091
source "$PRJS_ROOT/scripts/lib/runtime-env.sh"
prjs_load_dotenv

SOLVER_DIR="$PRJS_ROOT/.solver"
PORT="${FLARESOLVERR_PORT:-8191}"

if curl -fsS --max-time 2 "http://127.0.0.1:${PORT}/" >/dev/null 2>&1; then
  echo "[flaresolverr] ERROR: sudah ada yang menjawab di http://127.0.0.1:${PORT} — tidak start instance kedua." >&2
  exit 1
fi

if [ ! -d "$SOLVER_DIR/src" ] || [ ! -d "$SOLVER_DIR/pkg" ]; then
  echo "[flaresolverr] ERROR: solver belum di-setup. Jalankan: bash scripts/setup-flaresolverr.sh" >&2
  exit 1
fi

# paths.env hasil setup (boleh tidak ada kalau env sudah disuplai supervisor).
if [ -f "$SOLVER_DIR/paths.env" ]; then
  # shellcheck disable=SC1091
  source "$SOLVER_DIR/paths.env"
fi

# CHROMIUM_BIN boleh direktori bin atau file executable; normalkan + validasi.
prjs_require_chromium || exit 1
prjs_require_cmd python3 || exit 1
prjs_require_cmd Xvfb || exit 1

export PYTHONPATH="$SOLVER_DIR/pkg:$SOLVER_DIR/src"
export HEADLESS="${HEADLESS:-true}"
export PORT

echo "[flaresolverr] Starting FlareSolverr (port ${PORT}, chromium ${CHROME_BIN})..."
cd "$SOLVER_DIR/src"
exec python3 -m flaresolverr
