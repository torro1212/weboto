// The Google button on the login page and the return from Google (#google-<page>), in node vm.
import fs from 'node:fs'; import vm from 'node:vm';
// Run: node tools/google-login-ui-test.mjs <lifemovie dir>
const dir = process.argv[2];
const appEl = { innerHTML: '', querySelector: () => null, querySelectorAll: () => [], addEventListener() {} };
const hist = []; const loc = { hash: '#google-my', search: '', host: 'lifemovie.co.il', origin: 'https://lifemovie.co.il', pathname: '/', href: '' };
let claimBody = null; const store = { 'lm-token': 'ANON' };
const ctx = { console, setTimeout, clearTimeout, URL, URLSearchParams, Intl, Date, Math, JSON, encodeURIComponent, crypto: globalThis.crypto,
  fetch: async (u, init) => { if (u === '/api/auth/google/claim') { claimBody = { auth: init.headers.authorization, body: init.body }; return { ok: true, json: async () => ({ ok: true, token: 'T', uid: 'u-1', to: 'dana@gmail.com' }) }; } return { ok: false, json: async () => ({}) }; },
  localStorage: { getItem: (k) => store[k] ?? null, setItem(k, v) { store[k] = v; }, removeItem(k) { delete store[k]; } },
  location: loc, history: { replaceState(a, b, h) { hist.push(h); loc.hash = h; } }, navigator: { userAgent: 'node' }, addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }) };
ctx.MutationObserver = class { observe() {} }; ctx.window = ctx; ctx.self = ctx;
ctx.document = { addEventListener() {}, getElementById: (id) => id === 'app' ? appEl : null, querySelector: () => null, querySelectorAll: () => [], createElement: () => ({ style: {}, setAttribute() {}, append() {}, appendChild() {} }), documentElement: { dataset: {}, style: {} }, body: { append() {}, appendChild() {} }, head: { appendChild() {} } };
vm.createContext(ctx);
for (const f of ['catalog', 'ui', 'services', 'flow', 'client']) vm.runInContext(fs.readFileSync(`${dir}/js/${f}.js`, 'utf8'), ctx, { filename: f });
const { LM } = ctx; const assert = (c, m) => { if (!c) { console.error('FAIL', m); process.exit(1); } };
LM.data.backend = 'cf'; LM.data.server = { ok: true }; LM.client.route = () => { ctx.routed = loc.hash; };
LM.client.login('my'); assert(!appEl.innerHTML.includes('data-lgoogle'), 'no button when the server has no Google');
LM.data.server.google = true;
LM.client.login('my'); assert(appEl.innerHTML.includes('data-lgoogle') && appEl.innerHTML.includes('כניסה עם Google'), 'button shown');
LM.client.login('my', 'הכניסה עם Google לא הושלמה'); assert(appEl.innerHTML.includes('לא הושלמה'), 'error shown');
LM.auth.google.start('track-abc'); assert(loc.href === '/api/auth/google/start?to=track-abc', 'start address ' + loc.href);
await LM.client.googleDone('draft-d1');
assert(claimBody.auth === 'Bearer ANON' && JSON.parse(claimBody.body).order === 'd1', 'claim sends the anonymous token and order');
assert(LM.auth.session().to === 'dana@gmail.com' && LM.auth.session().via === 'google', 'session set');
assert(hist[0] === '#draft-d1' && ctx.routed === '#draft-d1' && !LM.client.gBusy, 'back to the page');
console.log('ui google passed');
