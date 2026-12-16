#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const axios = require('axios');
const { getVideoUrl, getAllEpisodes } = require('./index');
const { createSession, destroySession } = require('./providers/dramafren');

let DOWNLOADS = path.join(__dirname, 'downloads');
let GLOBAL_TRACK = path.join(DOWNLOADS, 'track.json');
function setDownloadsDir(dir) {
  DOWNLOADS = dir;
  GLOBAL_TRACK = path.join(dir, 'track.json');
}
function readEnv(name) {
  if (process.env[name]) return process.env[name];
  const sources = [
    path.join(__dirname, '..', '.env'),
    path.join(__dirname, '.env'),
  ];
  for (const src of sources) {
    try {
      const content = fs.readFileSync(src, 'utf8');
      const m = content.match(new RegExp(name + '=(\\S+)'));
      if (m) return m[1];
    } catch {}
  }
  return '';
}
// ─── Multi-akun (11 Okt 2026) ───────────────────────────────────────────────
// VIDARA_USERNAME boleh multi (dipisah koma) dan VIDARA_API/VIDARA_API_KEY
// juga daftar koma urut sejajar; VIDARA_PASSWORD tunggal untuk semua akun.
// Akun aktif = index 0-based, disimpan di bot_settings (vidara_active_account)
// lalu dicerminkan ke state module lewat setActiveAccount(). TIDAK ada rotasi
// otomatis: semua operasi memakai akun aktif, ganti hanya via menu admin
// "👤 Akun Vidara" — supaya 1 judul (full episode) tidak terpecah antar akun.
function splitAccountList(v) {
  return String(v || '').split(',').map((s) => s.trim()).filter(Boolean);
}
const VIDARA_USERNAMES = splitAccountList(readEnv('VIDARA_USERNAME'));
const VIDARA_PASSWORD = readEnv('VIDARA_PASSWORD') || '';
const VIDARA_KEY_LIST = (() => {
  const raw = readEnv('VIDARA_API') || readEnv('VIDARA_API_KEY');
  const list = splitAccountList(raw);
  return list.length ? list : raw ? [raw] : [];
})();
// Back-compat: guard "config ada?" (`!!VIDARA_KEY`) tetap memakai key pertama.
const VIDARA_KEY = VIDARA_KEY_LIST[0] || '';
let ACTIVE_ACCOUNT = 0;

function accountCount() {
  return Math.max(1, VIDARA_KEY_LIST.length, VIDARA_USERNAMES.length);
}
function getActiveAccount() {
  return ACTIVE_ACCOUNT;
}
function setActiveAccount(i) {
  const n = Number(i);
  ACTIVE_ACCOUNT = Number.isFinite(n) ? Math.max(0, Math.min(Math.trunc(n), accountCount() - 1)) : 0;
}
function apiKeyFor(i) {
  const idx = Number(i);
  if (Number.isFinite(idx) && VIDARA_KEY_LIST[idx]) return VIDARA_KEY_LIST[idx];
  return VIDARA_KEY_LIST[0] || '';
}
function activeApiKey() {
  return apiKeyFor(ACTIVE_ACCOUNT);
}
function usernameFor(i) {
  const idx = Number(i);
  if (Number.isFinite(idx) && VIDARA_USERNAMES[idx]) return VIDARA_USERNAMES[idx];
  return VIDARA_USERNAMES[0] || '';
}
function activeUsername() {
  return usernameFor(ACTIVE_ACCOUNT) || '';
}
function accountLabel(i) {
  return usernameFor(i) || `Akun ${Number(i) + 1}`;
}
const VIDARA_DOMAIN = readEnv('VIDARA_DOMAIN') || 'vidara.so';
const VIDARA_API_BASE = readEnv('VIDARA_API_BASE') || `https://api.${VIDARA_DOMAIN}/v1`;
const VIDARA_UPLOAD_TIMEOUT_MS = Number(readEnv('VIDARA_UPLOAD_TIMEOUT_MS') || 0) || 600000;

// ─── Vidara API ─────────────────────────────────────────────────────────────

async function vidaraCall(endpoint, params = {}, opts = {}) {
  const key = opts.apiKey || activeApiKey();
  const url = `${VIDARA_API_BASE}${endpoint}?api_key=${key}&${new URLSearchParams(params)}`;
  const res = await axios.get(url, { timeout: 600000 });
  return res.data;
}

async function getFolderList() {
  const data = await vidaraCall('/folder/list');
  return data?.result?.folders || [];
}

async function createFolder(name) {
  const data = await vidaraCall('/folder/create', { name });
  return data?.result?.folder_id || data?.result?.fld_id;
}

async function moveToFolder(filecode, fldId) {
  if (!fldId) return;
  await vidaraCall('/video/move', { filecode, fld_id: fldId }).catch(() => {});
}

async function renameVideo(filecode, title) {
  await vidaraCall('/video/rename', { filecode, title }).catch(() => {});
}

async function uploadUrlToVidara(directUrl) {
  const data = await vidaraCall('/upload/url', { url: directUrl });
  return data?.data?.filecode || data?.filecode;
}

// ─── Upload file via curl (metode VDL, dipakai upload batch) ─────────────────

const { execFile } = require('child_process');

async function getUploadServer() {
  const data = await vidaraCall('/upload/server');
  return data?.upload_server || data?.result?.upload_server;
}

function extractFilecode(raw) {
  return extractUploadRef(raw).code;
}

// Respons upload server Vidara mengembalikan filecode DALAM BENTUK URL LENGKAP
// (terverifikasi 1 Okt 2026: {"filecode":"https://vidara.to/e/0ijmPKLZqPCMr"}),
// sedangkan /video/info mengembalikan link tanpa "/e" (https://vidara.to/<code>).
// Karena itu host TIDAK boleh dipatok di kode: ia diambil dari respons API.
// Hardcode 'vidara.so' menghasilkan link mati begitu Vidara ganti domain —
// aturan domain di AGENTS.md ("jangan pernah mempatok domain di teks link").
function extractUploadRef(raw) {
  let parsed = raw;
  if (typeof raw === 'string') {
    try { parsed = JSON.parse(raw); } catch { parsed = { filecode: raw }; }
  }
  const root = (parsed && (parsed.result || parsed.data)) || parsed || {};
  const fc = root.filecode || parsed.filecode;
  if (!fc) return { code: '', url: '', host: '' };
  const s = String(fc).trim();
  if (/^https?:\/\//i.test(s)) {
    let host = '';
    let pathPart = s;
    try {
      const u = new URL(s);
      host = u.hostname;
      pathPart = u.pathname;
    } catch { /* bukan URL valid → pakai potongan terakhir */ }
    const code = String(pathPart).replace(/\/+$/, '').split('/').filter(Boolean).pop() || '';
    return { code, url: s.replace(/\/+$/, ''), host };
  }
  return { code: s, url: '', host: '' };
}

// Link publik kanonik. Urutan: link dari /video/info (dipakai server sendiri)
// → bentuk host+code → URL respons upload. Bentuk host+code dipilih lebih dulu
// daripada URL upload (/e/<code>) supaya link yang baruupload sama persis dengan
// link yang direkonstruksi dari record DB (vidaraLinkFromRecord) — dua bentuk
// link berbeda untuk file yang sama bikin caption dan tabel DB tidak sinkron.
//
// SEMUA jalur kini bentuk /e/ (B+ · proposal fomo-drama 2 Okt 2026):
// /{code} ditolak validator fomo-drama → source_path kosong. /e/ teruji
// hidup di semua domain Vidara (vidara.to, iosbgaigo.com, sgoabjgio.com —
// HTTP 200, 2 Okt 2026). /video/info membalas link TANPA /e/
// (live-tested: "https://vidara.to/<code>") → diseragamkan di sini.
function toEmbedUrl(url) {
  try {
    const u = new URL(String(url));
    const seg = u.pathname.split('/').filter(Boolean);
    if (seg.length === 1 && seg[0] !== 'e') u.pathname = `/e/${seg[0]}`;
    return u.toString();
  } catch {
    return String(url);
  }
}

function buildVideoLink(ref, apiLink) {
  if (apiLink && /^https?:\/\//i.test(String(apiLink))) return toEmbedUrl(apiLink);
  if (ref && ref.code && ref.host) return `https://${ref.host}/e/${ref.code}`;
  if (ref && ref.url) return toEmbedUrl(ref.url);
  return '';
}

async function videoInfo(filecode) {
  const data = await vidaraCall('/video/info', { filecode });
  return data?.result?.[0] || null;
}

// Hapus file di server. WAJIB sukses dulu baru record DB dihapus (lihat
// deleteVidaraUpload di db.js) — kalau dibalik, file yatim tak terlacak.
// Multi-akun (11 Okt 2026): `accountIdx` = index akun PEMILIK record (kolom
// vidara_uploads.account). File lama milik akun 1 tidak bisa dihapus dengan
// API key akun 2 → delete harus memakai key akun pemilik, bukan akun aktif.
async function deleteVideo(filecode, accountIdx = null) {
  if (!filecode) return false;
  const ownerKey = (accountIdx === null || accountIdx === undefined)
    ? activeApiKey()
    : apiKeyFor(accountIdx);
  const data = await vidaraCall('/video/delete', { filecode }, { apiKey: ownerKey });
  return data?.result?.deleted === true || data?.status === 200;
}

// POST {upload_server} multipart(api_key, file) via curl subprocess.
// Alasan curl (bukan node http): server upload Vidara tidak menutup koneksi
// secara reliable ke http.request node (hang) — divergen dengan metode VDL.
// Mengembalikan { code, url, host } supaya pemanggil bisa menyimpan host ASLI
// dari respons API (lihat extractUploadRef).

// ─── Fallback remote upload (15 Des 2026) ────────────────────────────────────
// Upload multipart langsung bisa gagal/timeout di server Vidara (OFES-022
// 1,3 GB kepotong ~180 dtk). Fallback: sajikan file sementara lewat URL
// publik acak (instabox-port), Vidara menarik sendiri via /upload/url, lalu
// server+publish langsung ditutup. Token acak 32 hex, timeout keras 15 menit.
const http = require('http');
const crypto = require('crypto');
const { spawn } = require('child_process');

function cloudflaredBin() {
  const candidates = [
    readEnv('CLOUDFLARED_BIN'),
    path.join(process.env.HOME || '', '.local/bin/cloudflared'),
    'cloudflared',
  ].filter(Boolean);
  for (const c of candidates) if (c === 'cloudflared' || fs.existsSync(c)) return c;
  return null;
}

async function openPublicTunnel(port) {
  try {
    const out = await new Promise((resolve, reject) => {
      execFile('instabox-port', ['publish', String(port), '--name', 'vidara-remote', '--public', '--json'],
        { timeout: 30000, maxBuffer: 1024 * 1024 },
        (err, stdout, stderr) => err ? reject(new Error(String(stderr || err.message).slice(0, 200))) : resolve(stdout));
    });
    const info = JSON.parse(out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1));
    if (!info.url) throw new Error('instabox-port: url kosong');
    return {
      base: String(info.url).replace(/\/+$/, ''),
      close: () => { execFile('instabox-port', ['unpublish', String(port)], () => {}); },
    };
  } catch (e) { /* lanjut provider lain */ }
  try {
    const localtunnel = require('localtunnel');
    const t = await localtunnel({ port });
    return { base: t.url, close: () => { try { t.close(); } catch {} } };
  } catch (e) { /* lanjut cloudflared */ }
  const bin = cloudflaredBin();
  if (!bin) throw new Error('tidak ada provider tunnel');
  const tunnel = spawn(bin, ['tunnel', '--no-autoupdate', '--url', 'http://127.0.0.1:' + port],
    { stdio: ['ignore', 'pipe', 'pipe'] });
  const base = await new Promise((resolve, reject) => {
    let buf = '';
    const timer = setTimeout(() => reject(new Error('cloudflared tunnel timeout 60 dtk')), 60000);
    const onData = (d) => {
      buf += d.toString();
      const m = buf.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
      if (m) { clearTimeout(timer); resolve(m[0]); }
    };
    tunnel.stdout.on('data', onData);
    tunnel.stderr.on('data', onData);
    tunnel.once('exit', (code) => { clearTimeout(timer); reject(new Error('cloudflared exit ' + code)); });
  });
  return { base, close: () => { try { tunnel.kill('SIGTERM'); } catch {} } };
}

async function uploadFileRemote(filePath) {
  const stat = fs.statSync(filePath);
  const token = crypto.randomBytes(16).toString('hex');
  const ext = path.extname(filePath) || '.mp4';
  const server = http.createServer((req, res) => {
    if (!req.url || !req.url.startsWith('/' + token)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, {
      'Content-Type': 'video/mp4',
      'Content-Length': stat.size,
      'Content-Disposition': 'attachment; filename="video' + ext + '"',
    });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(filePath).pipe(res);
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const port = server.address().port;
  let tunnel;
  const cleanup = () => { try { tunnel && tunnel.close(); } catch {} try { server.closeAllConnections(); } catch {} try { server.close(); } catch {} };
  try {
    tunnel = await openPublicTunnel(port);
    const publicBase = tunnel.base;
    let reachable = false;
    for (let i = 0; i < 20 && !reachable; i++) {
      try {
        const probe = await fetch(publicBase + '/' + token + '/video' + ext, { method: 'HEAD' });
        reachable = probe.ok;
      } catch {}
      if (!reachable) await new Promise(r => setTimeout(r, 3000));
    }
    if (!reachable) throw new Error('tunnel belum bisa diakses publik');
    const fileUrl = publicBase + '/' + token + '/video' + ext;
    const data = await Promise.race([
      vidaraCall('/upload/url', { url: fileUrl }),
      new Promise((_, reject) => setTimeout(() => reject(new Error('remote upload timeout 15 menit')), 900000)),
    ]);
    const code = data?.data?.filecode || data?.filecode || data?.result?.filecode;
    if (!code) throw new Error('remote upload: filecode kosong — ' + JSON.stringify(data).slice(0, 200));
    // /upload/url hanya mendaftarkan file; Vidara menariknya async.
    // Menutup tunnel di sini -> status error -> link 404. Tahan sampai aktif.
    const deadline = Date.now() + 30 * 60 * 1000;
    let status = '';
    while (Date.now() < deadline) {
      await new Promise(r => setTimeout(r, 15000));
      try {
        const info = await vidaraCall('/video/info', { filecode: code });
        status = String(info?.result?.[0]?.status || '');
      } catch {}
      if (status === 'active') break;
      if (status === 'error') throw new Error('remote upload status error (' + code + ')');
    }
    if (status !== 'active') throw new Error('remote upload belum aktif 30 menit (' + code + ', status=' + (status || '?') + ')');
    return { code, url: 'https://vidara.to/e/' + code, host: 'vidara.to', remote: true };
  } finally {
    cleanup();
  }
}

async function uploadFileRefDirect(filePath, onProgress = null) {
  if (!VIDARA_KEY) throw new Error('VIDARA_API kosong');
  const server = await getUploadServer();
  if (!server) throw new Error('upload_server tidak didapat');
  return new Promise((resolve, reject) => {
    const args = ['-sS', '-L', '-F', `api_key=${activeApiKey()}`, '-F', `file=@"${filePath}"`, server];
    const child = execFile('curl', args, { maxBuffer: 32 * 1024 * 1024, timeout: VIDARA_UPLOAD_TIMEOUT_MS }, (err, stdout) => {
      if (err && !stdout) return reject(new Error(`Vidara curl error: ${err.message}`));
      const ref = extractUploadRef(stdout);
      if (!ref.code) return reject(new Error(`Vidara upload: filecode kosong — ${String(stdout).slice(0, 200)}`));
      resolve(ref);
    });
    if (onProgress && child.stderr) {
      let lastPct = -1;
      child.stderr.on('data', (chunk) => {
        const m = chunk.toString().match(/(\d+(?:\.\d+)?)%/);
        if (m) {
          const pct = Math.floor(parseFloat(m[1]));
          if (pct !== lastPct) { lastPct = pct; onProgress(pct); }
        }
      });
    }
  });
}

// Upload langsung dulu; gagal/timeout → fallback remote upload.
// VIDARA_FORCE_REMOTE=1 memaksa jalur fallback (untuk tes).
async function uploadFileRemoteRetry(filePath) {
  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try { return await uploadFileRemote(filePath); }
    catch (err) {
      lastErr = err;
      if (attempt < 3) await new Promise(r => setTimeout(r, attempt * 15000));
    }
  }
  throw lastErr;
}

async function uploadFileRef(filePath, onProgress = null) {
  if (readEnv('VIDARA_FORCE_REMOTE') === '1') return uploadFileRemoteRetry(filePath);
  try {
    return await uploadFileRefDirect(filePath, onProgress);
  } catch (err) {
    if (/daily\s+upload\s+limit/i.test(String(err.message))) throw err;
    return uploadFileRemoteRetry(filePath);
  }
}

// Versi lama: pemanggil drama hanya butuh kode.
async function uploadFileViaCurl(filePath, onProgress = null) {
  const ref = await uploadFileRef(filePath, onProgress);
  return ref.code;
}

async function waitForEncoding(filecode, maxMs = 300000) {
  const start = Date.now();
  while (Date.now() - start < maxMs) {
    const data = await vidaraCall('/video/info', { filecode });
    const status = data?.result?.[0]?.status;
    if (status === 'active') return true;
    if (status === 'error') throw new Error('Encoding error');
    await new Promise(r => setTimeout(r, 5000));
  }
  throw new Error('Encoding timeout');
}

async function ensureFolder(name) {
  const folders = await getFolderList();
  const existing = folders.find(f => f.name === name);
  if (existing) return existing.fld_id;
  return await createFolder(name);
}

// ─── Track ──────────────────────────────────────────────────────────────────

function loadGlobal() {
  try { return JSON.parse(fs.readFileSync(GLOBAL_TRACK, 'utf-8')); } catch { return {}; }
}

function saveGlobal(t) {
  fs.writeFileSync(GLOBAL_TRACK, JSON.stringify(t, null, 2));
}

function loadPerDrama(subDir) {
  const p = path.join(subDir, 'track.json');
  try { return JSON.parse(fs.readFileSync(p, 'utf-8')); } catch { return { uploaded: [], vidara: {} }; }
}

function savePerDrama(subDir, t) {
  fs.mkdirSync(subDir, { recursive: true });
  fs.writeFileSync(path.join(subDir, 'track.json'), JSON.stringify(t, null, 2));
}

function sanitizeDir(name) {
  return name.replace(/[<>:"/\\|?*]/g, '_').replace(/\s+/g, '_').slice(0, 100);
}

function vidaraFolderName(title, providerLabel) {
  const prov = String(providerLabel || 'Misc').replace(/^reelfren_/, '');
  return `${prov} — ${title}`.slice(0, 100);
}

// ─── Main ───────────────────────────────────────────────────────────────────

async function processDrama(dramaKey, info, session) {
  const { subdomain, id, slug, title } = info;
  const safeTitle = sanitizeDir(title || subdomain);
  const subDir = path.join(DOWNLOADS, subdomain, safeTitle);
  fs.mkdirSync(subDir, { recursive: true });

  const track = loadPerDrama(subDir);
  if (!track.vidara) track.vidara = {};
  const hasUploaded = track.uploaded && track.uploaded.length > 0;

  if (!hasUploaded) {
    console.log(`  ⏭️  ${title}: no Telegram uploads, skip`);
    return { done: 0, fail: 0 };
  }

  const pending = track.uploaded.filter(ep => !track.vidara[ep]);
  if (!pending.length) {
    console.log(`  ✅ ${title}: ${Object.keys(track.vidara).length} eps done`);
    const gt = loadGlobal();
    if (gt[dramaKey]) { gt[dramaKey].hasVidara = true; saveGlobal(gt); }
    return { done: 0, fail: 0 };
  }

  // Buat folder di Vidara — rapi per provider + judul
  const folderName = vidaraFolderName(title, subdomain);
  let fldId;
  try {
    fldId = await ensureFolder(folderName);
    console.log(`  📁 Folder: "${folderName}" (ID: ${fldId})`);
  } catch {
    console.log(`  ⚠️  Gagal bikin folder, upload ke root`);
  }

  console.log(`  🎬 ${title}: ${pending.length}/${track.uploaded.length} eps ke Vidara`);

  let episodes;
  try {
    const result = await getAllEpisodes(subdomain, id, slug || '', 'id', session)
      .catch(() => getAllEpisodes(subdomain, id, slug || '', 'in', session));
    episodes = result.episodes;
  } catch (e) {
    console.log(`  ❌ ${title}: scrape gagal - ${e.message.slice(0, 60)}`);
    return { done: 0, fail: 1 };
  }

  if (!episodes || !episodes.length) {
    console.log(`  ❌ ${title}: 0 episode`);
    return { done: 0, fail: 1 };
  }

  let done = 0, fail = 0;
  for (const ep of episodes) {
    const epStr = String(ep.ep).padStart(2, '0');
    if (!pending.includes(epStr)) continue;

    try {
      process.stdout.write(`    Ep ${epStr}...`);
      const result = await getVideoUrl(subdomain, id, slug || '', ep.urlEp, 1, 'id', session);
      if (!result?.videoUrl) { process.stdout.write(' ❌ no URL\n'); fail++; continue; }

      const fc = await uploadUrlToVidara(result.videoUrl);
      if (!fc) { process.stdout.write(' ❌ upload gagal\n'); fail++; continue; }

      await renameVideo(fc, `${title} — Ep ${epStr}`);
      if (fldId) await moveToFolder(fc, fldId);
      await waitForEncoding(fc).catch(() => {});

      track.vidara[epStr] = fc;
      savePerDrama(subDir, track);

      process.stdout.write(` ✅ ${fc}\n`);
      done++;
    } catch (e) {
      process.stdout.write(` ❌ ${e.message.slice(0, 60)}\n`);
      fail++;
    }
  }

  console.log(`  📊 ${title}: +${done} vidara, ❌${fail} gagal`);
  return { done, fail };
}

async function ensureFlareSolverr() {
  const http = require('http');
  try {
    await new Promise((resolve, reject) => {
      const req = http.get('http://127.0.0.1:8191/', res => { res.resume(); resolve(); });
      req.on('error', reject);
      req.setTimeout(5000, () => { req.destroy(); reject(new Error('timeout')); });
    });
  } catch {
    console.log('  ⚠️  FlareSolverr mati, restart...');
    const { execSync } = require('child_process');
    try {
      execSync('bash scraper/start-flaresolverr.sh &', { stdio: 'ignore', cwd: __dirname });
    } catch {
      try { execSync('docker restart flaresolverr', { stdio: 'ignore' }); } catch {}
    }
    await new Promise(r => setTimeout(r, 8000));
    console.log('  ✅ FlareSolverr di-restart');
  }
}

async function main() {
  if (!VIDARA_KEY) {
    console.error('❌ VIDARA_API key tidak ditemukan. Set di Replit Secrets atau .env');
    process.exit(1);
  }
  console.log(`🔑 VIDARA_API: ${VIDARA_KEY.slice(0, 8)}...`);
  await ensureFlareSolverr();
  const session = await createSession();
  console.log(`🔑 FlareSolverr session: ${session?.slice(0, 8) || 'none (tanpa session)'}`);

  const gtrack = loadGlobal();
  const all = Object.entries(gtrack).filter(([k, v]) => v.uploadedEpisodes > 0);
  console.log(`📋 ${all.length} dramas dengan upload Telegram`);

  let totalDone = 0, totalFail = 0;
  for (let i = 0; i < all.length; i++) {
    const [key, info] = all[i];
    if (info.hasVidara) {
      if (i < 5 || all.length - i <= 3) console.log(`  ⏭️  ${info.title}: sudah`);
      continue;
    }
    process.stdout.write(`\n[${i + 1}/${all.length}] `);
    const r = await processDrama(key, info, session);
    if (r) { totalDone += r.done; totalFail += r.fail; }
  }

  console.log(`\n✅ Selesai! +${totalDone} Vidara, ❌${totalFail} gagal`);
  await destroySession(session);
}

module.exports = {
  readEnv, vidaraCall, getFolderList, createFolder, moveToFolder, renameVideo,
  uploadUrlToVidara, getUploadServer, uploadFileViaCurl, extractFilecode,
  uploadFileRef, extractUploadRef, buildVideoLink, toEmbedUrl, videoInfo, deleteVideo,
  waitForEncoding, ensureFolder, vidaraFolderName, setDownloadsDir,
  loadGlobal, saveGlobal, loadPerDrama, savePerDrama, sanitizeDir,
  VIDARA_KEY, VIDARA_DOMAIN, VIDARA_API_BASE,
  VIDARA_UPLOAD_TIMEOUT_MS,
  // Multi-akun (11 Okt 2026)
  VIDARA_USERNAMES, VIDARA_PASSWORD, VIDARA_KEY_LIST,
  accountCount, getActiveAccount, setActiveAccount,
  apiKeyFor, activeApiKey, usernameFor, activeUsername, accountLabel,
};
Object.defineProperty(module.exports, 'DOWNLOADS', { get: () => DOWNLOADS, enumerable: true });
Object.defineProperty(module.exports, 'GLOBAL_TRACK', { get: () => GLOBAL_TRACK, enumerable: true });

if (require.main === module) {
  main().catch(e => { console.error('\nFATAL:', e.message); process.exit(1); });
}
