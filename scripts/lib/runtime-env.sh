# shellcheck shell=bash
# Helper runtime VPS/VM (Debian/Ubuntu) — tanpa Replit, tanpa nix.
# Di-source oleh script start/setup. Pemanggil wajib mengisi PRJS_ROOT.

# Muat .env di root repo kalau ada. Variabel yang sudah ada di environment
# proses (mis. dari PM2/systemd) tidak ditimpa.
prjs_load_dotenv() {
  local env_file="${PRJS_ROOT:?PRJS_ROOT belum diisi}/.env"
  [ -f "$env_file" ] || return 0
  local line key value
  while IFS= read -r line || [ -n "$line" ]; do
    case "$line" in
      ''|'#'*) continue ;;
      export\ *) line="${line#export }" ;;
    esac
    case "$line" in
      *=*) ;;
      *) continue ;;
    esac
    key="${line%%=*}"
    value="${line#*=}"
    # Buang kutip pembungkus sederhana.
    case "$value" in
      \"*\") value="${value#\"}"; value="${value%\"}" ;;
      \'*\') value="${value#\'}"; value="${value%\'}" ;;
    esac
    if [ -z "${!key:-}" ]; then
      export "$key=$value"
    fi
  done < "$env_file"
}

# Normalkan kandidat Chromium: boleh file executable atau direktori bin.
# Mencetak path executable ke stdout, gagal (return 1) kalau tidak ketemu.
prjs_resolve_chromium() {
  local candidate="${1:-}"
  local name found
  if [ -n "$candidate" ] && [ -d "$candidate" ]; then
    for name in chromium chromium-browser google-chrome google-chrome-stable; do
      if [ -f "$candidate/$name" ] && [ -x "$candidate/$name" ]; then
        printf '%s\n' "$candidate/$name"
        return 0
      fi
    done
  fi
  if [ -n "$candidate" ] && [ -f "$candidate" ] && [ -x "$candidate" ]; then
    printf '%s\n' "$candidate"
    return 0
  fi
  for name in chromium chromium-browser google-chrome google-chrome-stable; do
    found="$(command -v "$name" 2>/dev/null || true)"
    if [ -n "$found" ] && [ -x "$found" ]; then
      printf '%s\n' "$found"
      return 0
    fi
  done
  return 1
}

# Isi CHROME_BIN + CHROMIUM_BIN dari env/paths.env/PATH sistem.
prjs_require_chromium() {
  local resolved
  resolved="$(prjs_resolve_chromium "${CHROME_BIN:-${CHROMIUM_BIN:-}}")" || {
    echo "[prjs] ERROR: Chromium tidak ditemukan. Install paket sistem: sudo apt install -y chromium xvfb" >&2
    return 1
  }
  CHROME_BIN="$resolved"
  CHROMIUM_BIN="$resolved"
  export CHROME_BIN CHROMIUM_BIN
}

prjs_require_cmd() {
  command -v "$1" >/dev/null 2>&1 || {
    echo "[prjs] ERROR: perintah '$1' tidak ditemukan di PATH." >&2
    return 1
  }
}
