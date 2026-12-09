// Writes worker/media-sizes.json: the byte size of every .mp4 under media/, so the worker can answer Range requests
// (Cloudflare's asset fetch gives no Content-Length). Run after adding or changing a video: node tools/media-sizes.js [--check]
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), out = path.join(root, 'worker', 'media-sizes.json');
const sizes = {};
(function walk(d) { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) walk(p); else if (f.name.endsWith('.mp4')) sizes['/' + path.relative(root, p).split(path.sep).join('/')] = fs.statSync(p).size; } })(path.join(root, 'media'));
const json = JSON.stringify(sizes, Object.keys(sizes).sort(), 1) + '\n';
if (process.argv.includes('--check')) { const ok = fs.existsSync(out) && fs.readFileSync(out, 'utf8') === json; console.log(ok ? 'media sizes up to date' : 'media sizes OUT OF DATE: run node tools/media-sizes.js'); process.exit(ok ? 0 : 1); }
fs.writeFileSync(out, json); console.log(Object.keys(sizes).length, 'videos');
