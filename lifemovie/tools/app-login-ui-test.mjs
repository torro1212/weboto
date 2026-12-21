// The login page for a studio phone with its authenticator app set up: the server answers channel 'app', the page asks for
// the app's code (no SMS text, no "send again"), and "an SMS instead" asks the server for an SMS. In node vm.
// Run: node tools/app-login-ui-test.mjs <lifemovie dir>
import fs from 'node:fs'; import vm from 'node:vm';
const dir = process.argv[2];
const handlers = {}; const els = {};
const el = (sel) => els[sel] || (els[sel] = { sel, value: '', dataset: {}, focus() {}, addEventListener(t, f) { handlers[sel + ':' + t] = f; } });
const appEl = { innerHTML: '', querySelector: (s) => (s === '#lgTo' || appEl.innerHTML.includes(s.replace(/^\[|\]$/g, '').replace(/^#/, 'id="') ) ? el(s) : null), querySelectorAll: (s) => s === '[data-otp]' ? [...appEl.innerHTML.matchAll(/data-otp="(\w+)"/g)].map((m) => { const e = el('otp-' + m[1]); e.dataset.otp = m[1]; return e; }) : [], addEventListener() {} };
const loc = { hash: '#login', search: '', host: 'lifemovie.co.il', origin: 'https://lifemovie.co.il', pathname: '/', href: '' };
const sent = []; const store = { 'lm-token': 'ANON' };
const ctx = { console, setTimeout, clearTimeout, URL, URLSearchParams, Intl, Date, Math, JSON, encodeURIComponent, crypto: globalThis.crypto,
  fetch: async (u, init) => { if (u === '/api/otp/send') { const b = JSON.parse(init.body); sent.push(b); return { ok: true, json: async () => ({ ok: true, channel: b.sms ? 'sms' : 'app' }) }; } return { ok: false, json: async () => ({}) }; },
  localStorage: { getItem: (k) => store[k] ?? null, setItem(k, v) { store[k] = v; }, removeItem(k) { delete store[k]; } },
  location: loc, history: { replaceState() {} }, navigator: { userAgent: 'node' }, addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }) };
ctx.MutationObserver = class { observe() {} }; ctx.window = ctx; ctx.self = ctx;
ctx.document = { addEventListener() {}, getElementById: (id) => id === 'app' ? appEl : null, querySelector: () => null, querySelectorAll: () => [], createElement: () => ({ style: {}, setAttribute() {}, append() {}, appendChild() {} }), documentElement: { dataset: {}, style: {} }, body: { append() {}, appendChild() {} }, head: { appendChild() {} } };
vm.createContext(ctx);
for (const f of ['catalog', 'ui', 'services', 'flow', 'client']) vm.runInContext(fs.readFileSync(`${dir}/js/${f}.js`, 'utf8'), ctx, { filename: f });
const { LM } = ctx; const assert = (c, m) => { if (!c) { console.error('FAIL', m); process.exit(1); } };
LM.data.backend = 'cf'; LM.data.server = { ok: true }; LM.auth.provider = 'server'; LM.auth.endpoint = '/api'; LM.auth.listenSms = () => { ctx.listened = true; };
LM.client.login('studio');
el('#lgTo').value = '0506666666';
await handlers['[data-lsend]:click']();
assert(sent.length === 1 && !sent[0].sms, 'first send asks without sms');
assert(appEl.innerHTML.includes('מאפליקציית האימות') && !appEl.innerHTML.includes('ב־SMS ל־'), 'asks for the app code');
assert(appEl.innerHTML.includes('data-otp="sms"') && !appEl.innerHTML.includes('data-otp="resend"'), 'offers an SMS instead, no resend');
assert(!ctx.listened, 'does not wait for an SMS');
await handlers['otp-sms:click']();
await new Promise((r) => setTimeout(r, 10));
assert(sent.length === 2 && sent[1].sms === true, 'SMS instead asks the server for an SMS');
assert(appEl.innerHTML.includes('ב־SMS ל־'), 'now shows the SMS text');
console.log('ui app login passed');
