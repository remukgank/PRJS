#!/usr/bin/env node
// Regresi migrasi VPS/VM: runtime tidak boleh bergantung Replit/nix lagi.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');

// 1. File platform lama sudah tidak ada, pengganti VPS ada.
assert(!fs.existsSync(path.join(ROOT, '.replit')), '.replit masih ada');
assert(!fs.existsSync(path.join(ROOT, 'replit.nix')), 'replit.nix masih ada');
assert(fs.existsSync(path.join(ROOT, 'ecosystem.config.js')), 'ecosystem.config.js hilang');
assert(fs.existsSync(path.join(ROOT, '.env.example')), '.env.example hilang');

// 2. Ecosystem bisa dimuat dan memuat proses inti.
const eco = require(path.join(ROOT, 'ecosystem.config.js'));
const names = eco.apps.map((a) => a.name);
for (const name of ['prjs-flaresolverr', 'prjs-bagibagi-worker', 'prjs-local-api', 'prjs-bot']) {
  assert(names.includes(name), `app PM2 ${name} hilang`);
}

// 3. Tidak ada path platform lama di file runtime (docs/audit historis dikecualikan).
const runtimeFiles = [
  'start.sh', 'ecosystem.config.js',
  'scripts/setup-flaresolverr.sh', 'scripts/start-bagibagi-worker.sh',
  'scripts/hermes-postbuild.sh', 'scripts/lib/runtime-env.sh',
  'scripts/bagibagi-worker.py',
  'scraper/start-flaresolverr.sh', 'scraper/start-local-api.sh',
  'scraper/bot.js', 'scraper/vidara.js', 'scraper/vidara-uploader.js',
  'scraper/providers/ucdrive.js', 'scraper/tools/check-vidoy-links.js',
  'discovery/append.sh', 'discovery/crosscheck.sh',
];
for (const rel of runtimeFiles) {
  const content = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  for (const needle of ['/home/runner', '/run/replit', '/nix/store', 'nix build']) {
    assert(!content.includes(needle), `${rel} masih mengandung ${needle}`);
  }
}

// 4. Resolver Chromium: direktori bin dinormalkan ke executable di dalamnya.
const os = require('os');
const fakeBin = fs.mkdtempSync(path.join(os.tmpdir(), 'prjs-fake-bin-'));
fs.writeFileSync(path.join(fakeBin, 'chromium'), '#!/bin/sh\n', { mode: 0o755 });
const out = execFileSync('bash', ['-c', `
  PRJS_ROOT="${ROOT}"
  source "$PRJS_ROOT/scripts/lib/runtime-env.sh"
  prjs_resolve_chromium "${fakeBin}"
`], { encoding: 'utf8' }).trim();
assert(fs.existsSync(out), `resolver Chromium gagal: ${out}`);
fs.rmSync(fakeBin, { recursive: true, force: true });
assert(path.basename(out).includes('chrom'), `resolver bukan chromium: ${out}`);

console.log('vps-runtime: OK', { chromium: out, apps: names });
