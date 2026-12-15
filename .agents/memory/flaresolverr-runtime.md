---
name: FlareSolverr runtime
description: Batasan runtime FlareSolverr di VPS/VM Debian/Ubuntu (tanpa nix/Replit).
---

FlareSolverr memakai Chromium sistem (`/usr/bin/chromium` dari paket apt) + Xvfb sistem. `CHROME_BIN` harus menunjuk ke file executable Chromium, bukan direktori `bin`; startup menormalkan direktori ke executable di dalamnya dan memvalidasi `-f`/`-x` sebelum start. `undetected-chromedriver` mengharapkan `version_main` bertipe integer.

**Why:** Path direktori membuat FlareSolverr crash-loop pada tes instalasi browser, sementara log yang hanya disimpan ke file menyamarkan penyebab dan bot akhirnya berjalan tanpa solver.

**How to apply:** Setup sekali dengan `bash scripts/setup-flaresolverr.sh` (menulis `.solver/paths.env` dari paket sistem). Start foreground lewat `scraper/start-flaresolverr.sh` di bawah PM2/systemd — supervisor yang restart dan menampung log, bukan loop/tail di dalam script. Konversi major version ke integer hanya saat memanggil `uc.Chrome`.
