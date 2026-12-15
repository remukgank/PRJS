#!/usr/bin/env bash
# Start BagiBagi payment worker di VPS/VM, tanpa Docker/nix/Replit.
# Foreground + exec: supervisor (PM2/systemd) yang mengurus restart dan log.
set -u

PRJS_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
export PRJS_ROOT
# shellcheck disable=SC1091
source "$PRJS_ROOT/scripts/lib/runtime-env.sh"
prjs_load_dotenv

SOLVER_DIR="$PRJS_ROOT/.solver"
WORKER_PORT="${BAGIBAGI_WORKER_PORT:-8192}"

if curl -fsS --max-time 2 "http://127.0.0.1:${WORKER_PORT}/health" >/dev/null 2>&1; then
  echo "[bagibagi-worker] ERROR: sudah ada yang menjawab di http://127.0.0.1:${WORKER_PORT} — tidak start instance kedua." >&2
  exit 1
fi

if [ ! -d "$SOLVER_DIR/src" ] || [ ! -d "$SOLVER_DIR/pkg" ]; then
  echo "[bagibagi-worker] ERROR: solver belum di-setup. Jalankan: bash scripts/setup-flaresolverr.sh" >&2
  exit 1
fi

if [ -f "$SOLVER_DIR/paths.env" ]; then
  # shellcheck disable=SC1091
  source "$SOLVER_DIR/paths.env"
fi

prjs_require_chromium || exit 1
prjs_require_cmd python3 || exit 1
prjs_require_cmd Xvfb || exit 1

export PYTHONPATH="$SOLVER_DIR/pkg:$SOLVER_DIR/src"
export HEADLESS="${HEADLESS:-false}"
export BAGIBAGI_SOLVER_DIR="$SOLVER_DIR"
export BAGIBAGI_WORKER_PORT="$WORKER_PORT"

echo "[bagibagi-worker] Starting (port ${WORKER_PORT}, chromium ${CHROME_BIN})..."
cd "$PRJS_ROOT/scripts"
exec python3 bagibagi-worker.py
