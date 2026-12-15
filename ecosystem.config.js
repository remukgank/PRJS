// PM2 ecosystem untuk VPS/VM (Debian/Ubuntu) — pengganti workflow Replit.
// Pemakaian:
//   pm2 start ecosystem.config.js --only prjs-flaresolverr
//   pm2 start ecosystem.config.js --only prjs-bot
// JANGAN start prjs-bot sebelum yakin tidak ada instance bot lain yang
// polling token yang sama (409 Conflict). Secret dibaca dari .env di root
// repo oleh masing-masing proses, bukan dari file ini.
const path = require('path');

const ROOT = __dirname;
const log = (name) => ({
  out_file: path.join(ROOT, 'logs', `${name}.log`),
  error_file: path.join(ROOT, 'logs', `${name}.log`),
  merge_logs: true,
  time: true,
});

module.exports = {
  apps: [
    {
      name: 'prjs-flaresolverr',
      script: 'bash',
      args: 'scraper/start-flaresolverr.sh',
      cwd: ROOT,
      autorestart: true,
      max_memory_restart: '1G',
      env: { HEADLESS: 'true', FLARESOLVERR_PORT: '8191' },
      ...log('flaresolverr'),
    },
    {
      name: 'prjs-bagibagi-worker',
      script: 'bash',
      args: 'scripts/start-bagibagi-worker.sh',
      cwd: ROOT,
      autorestart: true,
      max_memory_restart: '1G',
      env: { HEADLESS: 'false', BAGIBAGI_WORKER_PORT: '8192' },
      ...log('bagibagi-worker'),
    },
    {
      name: 'prjs-local-api',
      script: 'bash',
      args: 'scraper/start-local-api.sh',
      cwd: ROOT,
      autorestart: true,
      env: { TELEGRAM_API_PORT: '9091' },
      ...log('local-api'),
    },
    {
      name: 'prjs-bot',
      script: 'scraper/bot.js',
      cwd: ROOT,
      autorestart: true,
      max_memory_restart: '1500M',
      env: { NODE_ENV: 'production' },
      ...log('telegram-bot'),
    },
    {
      name: 'prjs-9router',
      script: 'bash',
      args: 'start.sh',
      cwd: ROOT,
      autorestart: true,
      ...log('9router'),
    },
    {
      name: 'prjs-hokidrama',
      script: 'npm',
      args: 'start',
      cwd: path.join(ROOT, 'hokidrama'),
      autorestart: true,
      env: { NODE_ENV: 'production', PORT: '3000' },
      ...log('hokidrama'),
    },
  ],
};
