// Tes statis: fallback remote upload ada dan upload langsung tetap jalur utama.
const fs = require('fs');
const s = fs.readFileSync('scraper/vidara-uploader.js', 'utf8');
for (const needle of ['uploadFileRemote', 'instabox-port', '/upload/url', 'VIDARA_FORCE_REMOTE', 'uploadFileRefDirect']) {
  if (!s.includes(needle)) { console.error('hilang:', needle); process.exit(1); }
}
console.log('vidara-remote-fallback: OK');
