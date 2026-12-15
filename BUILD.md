# Build Telegram Bot API (lokal, VPS/VM)

## Prerequisites (Debian/Ubuntu)

```bash
sudo apt install -y build-essential cmake git libssl-dev zlib1g-dev gperf
```

## Clone & build

Build di dalam repo ini (folder `telegram-bot-api/` gitignored), supaya
`scraper/start-local-api.sh` menemukannya tanpa path absolut mesin lain:

```bash
git clone --recursive https://github.com/tdlib/telegram-bot-api.git telegram-bot-api
cmake -S telegram-bot-api -B telegram-bot-api/build -DCMAKE_BUILD_TYPE=Release
cmake --build telegram-bot-api/build --target telegram-bot-api -j2
./telegram-bot-api/build/telegram-bot-api --version
```

RAM kecil: pakai `-j1` (build mati di tengah = OOM).

## Start

Isi `TELEGRAM_API_ID`/`TELEGRAM_API_HASH` di `.env`, lalu:

```bash
pm2 start ecosystem.config.js --only prjs-local-api
# atau manual foreground:
bash scraper/start-local-api.sh
```

Data persisten di `data/telegram-bot-api/` (bukan `/tmp`, supaya tidak hilang
saat restart). Port default 9091 (`TELEGRAM_API_PORT`).
