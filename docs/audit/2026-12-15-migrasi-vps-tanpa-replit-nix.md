# Migrasi runtime PRJS ke VPS/VM tanpa Replit/nix

Tanggal: 15 Des 2026
Keputusan user: PRJS tidak lagi memakai versi Replit; buat versi yang cocok
untuk VPS/VM, tanpa nix.

## Root cause

Clone PRJS di mesin VPS (Debian) masih membawa runtime Replit: setup/start
FlareSolverr dan BagiBagi worker membangun Chromium/libs lewat `nix build`,
path hardcoded `/home/runner`, `/run/replit/env`, dan `/nix/store/...chromium`,
workflow di `.replit`/`replit.nix`, serta loop/`tail -f /dev/null` di script
start yang menyamarkan crash dari supervisor.

Fix FlareSolverr dari commit lokal Replit `6980ce24` (normalisasi
`CHROMIUM_BIN` direktori → executable, validasi `-f`/`-x`, log terlihat)
diadaptasi ke Chromium sistem, bukan diterapkan mentah beserta symlink
`result` ke `/nix/store`.

## Perubahan

- `scripts/lib/runtime-env.sh` (baru): muat `.env`, resolver Chromium
  (file/direktori/PATH sistem), cek perintah wajib.
- `scripts/setup-flaresolverr.sh`: paket sistem apt (chromium, xvfb,
  python3-pip), `paths.env` berisi executable sistem, patch upstream
  `CHROME_BIN` + `version_main` integer dipertahankan dengan assert.
- `scraper/start-flaresolverr.sh`, `scripts/start-bagibagi-worker.sh`,
  `scraper/start-local-api.sh`, `start.sh` (9router): foreground + `exec`,
  tanpa self-heal nix, tanpa loop/tail; restart/log urusan PM2/systemd.
  9router tidak auto-update saat restart kecuali `PRJS_9ROUTER_UPDATE=1`.
- `scripts/bagibagi-worker.py`: Chromium dari env/`paths.env`/PATH sistem,
  tanpa `LD_LIBRARY_PATH` nix.
- Path hardcoded dibersihkan: `scraper/bot.js` (cek disk root repo),
  `scraper/vidara.js` + `scraper/vidara-uploader.js` (`.env` repo),
  `scraper/providers/ucdrive.js` + `scraper/tools/check-vidoy-links.js`
  (Chromium env/sistem), `discovery/append.sh` + `discovery/crosscheck.sh`
  (relatif root repo), `scripts/hermes-postbuild.sh` (relatif root repo).
- Baru: `ecosystem.config.js` (PM2), `.env.example`, `.tests/vps-runtime.js`.
- Dihapus: `.replit`, `replit.nix`. `README.md`, `BUILD.md`, `AGENTS.md` §3,
  skill audit-workflow, dan catatan FlareSolverr diperbarui ke mode VPS/PM2.
- `.gitignore`: `.env` dan `/result` tidak ikut commit.

## Verifikasi

- `node --check` semua JS berubah, `bash -n` semua script, `py_compile`
  worker: lolos.
- `node .tests/vps-runtime.js`: lolos (file platform lama hilang, app PM2
  inti ada, runtime bersih dari path lama, resolver Chromium direktori →
  executable terbukti).
- Smoke test FlareSolverr di mesin VPS target dicatat di laporan deploy
  sesi yang sama; bot tidak di-start tanpa perintah owner dan tanpa `.env`.
