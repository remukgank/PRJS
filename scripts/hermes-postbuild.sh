#!/usr/bin/env bash
# Hermes launcher untuk VPS/VM — path relatif ke root repo, bukan workspace
# milik platform tertentu. Hermes sendiri opsional (folder .hermes gitignored).
set -eu

PRJS_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
HERMES_HOME="${HERMES_HOME:-$PRJS_ROOT/.hermes}"
HERMES_BIN="$HERMES_HOME/hermes-agent/venv/bin"

if [ ! -f "$HERMES_BIN/hermes" ]; then
    echo "Hermes belum terinstall di $HERMES_HOME. Jalankan installer Hermes dulu." >&2
    exit 1
fi

mkdir -p "$HOME/.local/bin"
cat > "$HOME/.local/bin/hermes" <<LAUNCHER
#!/usr/bin/env bash
export HERMES_HOME="$HERMES_HOME"
export PATH="$HERMES_BIN:\$PATH"
exec "$HERMES_BIN/python" "$HERMES_HOME/hermes-agent/hermes" "\$@"
LAUNCHER
chmod +x "$HOME/.local/bin/hermes"

echo "Hermes launcher siap: $("$HOME/.local/bin/hermes" --version)"
echo "Pastikan $HOME/.local/bin ada di PATH shell kamu."
