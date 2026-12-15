# PRJS

Telegram bot downloader (drama/anime/file hosting) + upload Telegram & Vidara.
Runtime produksi: **VPS/VM Debian/Ubuntu** dengan PM2 — bukan Replit, bukan nix.

| Path | Isi |
|------|-----|
| `scraper/` | Inti PRJS. Lihat `scraper/README.md`. |
| `gofile-worker.js` | Cloudflare Worker relay untuk GoFile API. |
| `hokidrama/` | Next.js app (project user). |
| `telegram-bot-api/` | Build lokal Telegram Bot API server (gitignored, lihat `BUILD.md`). |
| `discovery/` | Script eksplorasi/analisis. |
| `docs/` | Audit log semua batch (`docs/audit/YYYY-MM-DD-judul.md`). |
| `scripts/` | Setup/start FlareSolverr, BagiBagi worker, helper runtime. |
| `ecosystem.config.js` | Definisi proses PM2. |

## Setup VPS/VM

```bash
sudo apt install -y chromium xvfb python3 python3-pip git curl ffmpeg
# Node >= 18 dan PM2:
npm install -g pm2

cp .env.example .env   # isi secret, jangan commit .env
npm install
bash scripts/setup-flaresolverr.sh
```

## Start (PM2)

Start infrastruktur dulu, bot terakhir — dan hanya kalau tidak ada instance
bot lain yang polling token yang sama (409 Conflict):

```bash
pm2 start ecosystem.config.js --only prjs-flaresolverr
pm2 start ecosystem.config.js --only prjs-bagibagi-worker
pm2 start ecosystem.config.js --only prjs-local-api   # opsional
pm2 start ecosystem.config.js --only prjs-bot
pm2 save
```

Log ada di `logs/`. Cek solver: `curl http://127.0.0.1:8191/`.
