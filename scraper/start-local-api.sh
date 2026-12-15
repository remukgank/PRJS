#!/usr/bin/env bash
# Start Telegram Local Bot API Server di VPS/VM.
# Wajib di .env / environment: TELEGRAM_API_ID, TELEGRAM_API_HASH
# Opsional: TELEGRAM_API_PORT (default 9091), TELEGRAM_API_BIN (path binary),
#           TELEGRAM_API_DATA_DIR, TELEGRAM_API_TEMP_DIR, LOG_DIR
set -eu

PRJS_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
export PRJS_ROOT
# shellcheck disable=SC1091
source "$PRJS_ROOT/scripts/lib/runtime-env.sh"
prjs_load_dotenv

TELEGRAM_API_PORT="${TELEGRAM_API_PORT:-9091}"
if [ -z "${TELEGRAM_API_ID:-}" ] || [ -z "${TELEGRAM_API_HASH:-}" ]; then
  echo "ERROR: TELEGRAM_API_ID dan TELEGRAM_API_HASH harus di-set (lihat .env.example)!" >&2
  exit 1
fi

# Cari binary: env eksplisit → build lokal di repo → PATH sistem.
if [ -n "${TELEGRAM_API_BIN:-}" ] && [ -x "$TELEGRAM_API_BIN" ]; then
  BIN="$TELEGRAM_API_BIN"
elif [ -x "$PRJS_ROOT/telegram-bot-api/build/telegram-bot-api" ]; then
  BIN="$PRJS_ROOT/telegram-bot-api/build/telegram-bot-api"
elif command -v telegram-bot-api >/dev/null 2>&1; then
  BIN="$(command -v telegram-bot-api)"
else
  echo "ERROR: telegram-bot-api binary tidak ditemukan!" >&2
  echo "Build dulu (lihat BUILD.md) atau set TELEGRAM_API_BIN=/path/to/telegram-bot-api" >&2
  exit 1
fi

DATA_DIR="${TELEGRAM_API_DATA_DIR:-$PRJS_ROOT/data/telegram-bot-api}"
TEMP_DIR="${TELEGRAM_API_TEMP_DIR:-$PRJS_ROOT/data/telegram-bot-api-temp}"
mkdir -p "$DATA_DIR" "$TEMP_DIR"

echo "[local-api] Binary: $BIN ($("$BIN" --version 2>&1 | head -1 || echo 'versi tidak terbaca'))"
echo "[local-api] Starting on port $TELEGRAM_API_PORT (--local mode, data $DATA_DIR)..."

# Foreground: log ke stdout supervisor (PM2/systemd), bukan file sendiri.
exec "$BIN" \
  --api-id="$TELEGRAM_API_ID" \
  --api-hash="$TELEGRAM_API_HASH" \
  --http-port="$TELEGRAM_API_PORT" \
  --dir="$DATA_DIR" \
  --temp-dir="$TEMP_DIR" \
  --local \
  --verbosity=2
