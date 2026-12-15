#!/usr/bin/env bash
# Setup FlareSolverr untuk VPS/VM Debian/Ubuntu — tanpa Docker, tanpa nix.
#
# Prasyarat paket sistem (install sekali oleh admin):
#   sudo apt install -y chromium xvfb python3 python3-pip git curl
# Hasil: .solver/{src,pkg,paths.env} — semua gitignored.
set -eu

PRJS_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
export PRJS_ROOT
# shellcheck disable=SC1091
source "$PRJS_ROOT/scripts/lib/runtime-env.sh"
prjs_load_dotenv

SOLVER_DIR="$PRJS_ROOT/.solver"
mkdir -p "$SOLVER_DIR"

prjs_require_cmd python3
prjs_require_cmd git
prjs_require_cmd Xvfb
prjs_require_chromium
python3 -m pip --version >/dev/null

echo "[setup] Chromium sistem: $CHROME_BIN ($("$CHROME_BIN" --version 2>/dev/null || echo 'versi tidak terbaca'))"
echo "[setup] Menulis $SOLVER_DIR/paths.env"
cat > "$SOLVER_DIR/paths.env" <<EOF
CHROMIUM_BIN="$CHROME_BIN"
XVFB_BIN="$(dirname "$(command -v Xvfb)")"
PYTHON_BIN="$(command -v python3)"
EOF

echo "[setup] Clone FlareSolverr v3.5.0 (turnstile solver)..."
if [ ! -d "$SOLVER_DIR/src" ]; then
  git clone --depth 1 --branch v3.5.0 https://github.com/FlareSolverr/FlareSolverr "$SOLVER_DIR/repo"
  cp -r "$SOLVER_DIR/repo/src" "$SOLVER_DIR/src"
  cp "$SOLVER_DIR/repo/requirements.txt" "$SOLVER_DIR/requirements.txt"
  cp "$SOLVER_DIR/repo/package.json" "$SOLVER_DIR/package.json"
  rm -rf "$SOLVER_DIR/repo"
fi
# utils.py membaca versi dari ../package.json relatif ke src/.
if [ ! -f "$SOLVER_DIR/package.json" ]; then
  printf '{\n  "version": "3.5.0"\n}\n' > "$SOLVER_DIR/package.json"
fi

# Jaga runtime upstream agar tidak menemukan Chromium lain, dan kirim major
# version sebagai integer ke API undetected-chromedriver saat ini.
python3 - "$SOLVER_DIR/src/utils.py" <<'PY'
from pathlib import Path
import sys

p = Path(sys.argv[1])
s = p.read_text()
marker = "    # linux pyinstaller bundle\n"
override = """    configured_path = os.environ.get('CHROME_BIN') or os.environ.get('CHROMIUM_BIN')
    if configured_path:
        if not os.path.isfile(configured_path) or not os.access(configured_path, os.X_OK):
            raise Exception(f'Configured Chrome binary "{configured_path}" is not executable.')
        CHROME_EXE_PATH = configured_path
        return CHROME_EXE_PATH
"""
if "configured_path = os.environ.get('CHROME_BIN')" not in s:
    assert marker in s, "marker utils.py tidak ditemukan, patch CHROME_BIN gagal"
    s = s.replace(marker, override + marker, 1)
s = s.replace(
    "version_main = get_chrome_major_version()",
    "version_main = int(get_chrome_major_version())",
    1,
)
assert "version_main = int(get_chrome_major_version())" in s, "patch version_main gagal"
p.write_text(s)
PY

echo "[setup] Install dependensi python ke .solver/pkg (pypi.org)..."
# Satu resolusi pip: pin selenium di requirements harus menang atas dependensi
# undetected-chromedriver.
python3 -m pip install --upgrade --target="$SOLVER_DIR/pkg" --index-url https://pypi.org/simple \
  -r "$SOLVER_DIR/requirements.txt" "undetected-chromedriver==3.5.5"

# undetected-chromedriver 3.5.5 mengimpor distutils (dihapus di Python 3.12+).
# Ganti ke packaging.version (sudah ada di requirements FlareSolverr).
python3 - "$SOLVER_DIR/pkg/undetected_chromedriver/patcher.py" <<'PYEOF'
from pathlib import Path
import sys

p = Path(sys.argv[1])
s = p.read_text()
if "from distutils.version import LooseVersion" in s:
    s = s.replace(
        "from distutils.version import LooseVersion",
        "from packaging.version import Version as LooseVersion",
        1,
    )
    p.write_text(s)
assert "from packaging.version import Version as LooseVersion" in p.read_text(), \
    "patch distutils undetected-chromedriver gagal"
PYEOF

echo "[setup] Verifikasi import..."
PYTHONPATH="$SOLVER_DIR/pkg:$SOLVER_DIR/src" CHROME_BIN="$CHROME_BIN" python3 - <<'PY'
import undetected_chromedriver as uc
import utils

print(f"[setup] undetected-chromedriver {uc.__version__}")
print(f"[setup] Chromium terkonfigurasi: {utils.get_chrome_exe_path()}")
PY

echo "[setup] Selesai. Start dengan: bash scraper/start-flaresolverr.sh"
echo "[setup] Atau lewat PM2: pm2 start ecosystem.config.js --only prjs-flaresolverr"
