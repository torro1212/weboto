// The launch strip and prices on the page (C.launch): the strip with its countdown only inside the window, struck list prices,
// the pay step's discount line and total; before and after the window nothing changes. Run: node tools/launch-ui-test.mjs <lifemovie dir>
import fs from 'node:fs'; import vm from 'node:vm';
const dir = process.argv[2];
const el = () => ({ innerHTML: '', textContent: '', style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, setAttribute() {}, getAttribute: () => null, removeAttribute() {}, hasAttribute: () => false, querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, appendChild() {}, append() {}, focus() {}, scrollIntoView() {}, closest: () => null, getBoundingClientRect: () => ({ top: 0, left: 0, width: 0, height: 0 }) });
const appEl = el();
const loc = { hash: '#home', search: '', host: 'lifemovie.co.il', origin: 'https://lifemovie.co.il', pathname: '/', href: '', replace(h) { loc.hash = h; } };
let at = 0; const RD = Date; class FD extends RD { constructor(...a) { super(...(a.length ? a : [at])); } static now() { return at; } }
const ctx = { console, setTimeout, clearTimeout, URL, URLSearchParams, Intl, Date: FD, Math, JSON, encodeURIComponent, crypto: globalThis.crypto, fetch: async () => ({ ok: false, json: async () => ({}) }),
  localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
  location: loc, history: { replaceState() {} }, navigator: { userAgent: 'node' }, addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }), innerHeight: 800, innerWidth: 390, screen: { width: 390, height: 844 }, requestAnimationFrame: (f) => setTimeout(f, 0), scrollTo() {}, scrollY: 0 };
ctx.MutationObserver = class { observe() {} }; ctx.IntersectionObserver = class { observe() {} disconnect() {} }; ctx.window = ctx; ctx.self = ctx;
ctx.document = { addEventListener() {}, getElementById: (id) => id === 'app' ? appEl : el(), querySelector: () => el(), querySelectorAll: () => [], createElement: () => el(), documentElement: { dataset: {}, style: {} }, body: { ...el(), contains: () => true }, head: el(), activeElement: null };
vm.createContext(ctx);
for (const f of ['catalog', 'ui', 'services', 'flow', 'client']) vm.runInContext(fs.readFileSync(`${dir}/js/${f}.js`, 'utf8'), ctx, { filename: f });
const { LM } = ctx; const assert = (c, m) => { if (!c) { console.error('FAIL', m); process.exit(1); } };
LM.state.cfg = {}; LM.state.mine = []; LM.state.mineLoaded = true;
const home = () => { try { LM.client.home(); } catch (e) { if (!/video|play|trailer|querySelector|\$\$/.test(e.message)) console.log('home', e.message); } return appEl.innerHTML; };
// the server's clock wins over the device's: the device is a day behind, the server is in the window
at = Date.parse('2026-12-20T17:00:00Z'); LM.data.clockOff = Date.parse('2026-12-21T09:00:00Z') - at;
let h = home();
assert(h.includes('launch-bar') && h.includes('lb-pct">10%') && h.includes('סעיף 2.6'), 'strip in the window');
assert(h.includes('6 ימים ו־') && h.includes('09:00:00'), 'countdown 6 days 09:00:00: ' + (h.match(/data-lbc>[^<]*/) || [''])[0]);
assert(h.includes('<s class="was"><span class="sr-only">במקום </span>₪1,390</s> ₪1,251') && h.includes('מחיר השקה'), 'struck list price on the cards');
// the pay step: discount line and total
const W = LM.wz; W.o = { id: 'o1', status: 'draft', pkg: 'classic', extras: ['song'], extraMinutes: 0, extraQty: {}, event: { type: 'birthday' }, hero: { name: 'א', gender: 'm', traits: [], aware: 'knows' }, story: { stations: {} }, photos: {}, style: { narration: '', elements: [] }, contact: { name: 'דנה', phone: '050-1234567', email: 'd@example.com', verified: { to: '0501234567', via: 'sms', at: 'x' } }, consents: {}, requests: {}, outbox: {}, timeline: {}, revisions: [], step: 1, createdAt: 'x', updatedAt: 'x' };
LM.state.mine = [JSON.parse(JSON.stringify(W.o))]; const saved = W.o; W.o = null; loc.hash = '#draft-o1';
try { LM.client.wizard('o1'); } catch (e) { console.log('wz', e.message); }
h = appEl.innerHTML;
assert(h.includes('הנחת השקה 10%') && h.includes('-₪149') && h.includes('pay-total">₪1,341'), 'pay step: discount line and total 1,341');
assert(!h.includes('יש לי קוד קופון'), 'no coupon box while coupons are off');
assert(LM.flow.pay(saved, {}, { status: 'paid' }).payment.amount === 1341, 'flow pay amount');
// before 20:00 and from Dec 27 20:00: no strip, list prices
for (const t of ['2026-12-20T17:59:59Z', '2026-12-27T18:00:00Z', '2027-01-15T12:00:00Z']) {
  LM.data.clockOff = Date.parse(t) - at; W.o = null; h = home();
  assert(!h.includes('launch-bar') && !h.includes('class="was"') && h.includes('₪1,390 <small>מחיר סופי'), 'no strip at ' + t);
}
console.log('launch-ui-test passed');
