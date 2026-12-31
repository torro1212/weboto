// A package card picked on the home page while an order is open: the site asks, then switches or keeps the package.
// Run: node tools/pkg-pick-test.mjs <lifemovie dir>
import fs from 'node:fs'; import vm from 'node:vm';
const dir = process.argv[2];
const el = () => ({ innerHTML: '', textContent: '', style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, setAttribute() {}, getAttribute: () => null, removeAttribute() {}, hasAttribute: () => false, querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, appendChild() {}, append() {}, focus() {}, scrollIntoView() {}, closest: () => null, insertAdjacentHTML() {}, getBoundingClientRect: () => ({ top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 }), scrollBy() {}, scrollTo() {}, offsetLeft: 0, offsetWidth: 0, clientWidth: 0, scrollLeft: 0, parentElement: null });
const appEl = el();
const loc = { hash: '#start', search: '', host: 'lifemovie.co.il', origin: 'https://lifemovie.co.il', pathname: '/', href: '', replace(h) { loc.hash = h; } };
const ss = {}; const store = {};
const ctx = { console, setTimeout, clearTimeout, URL, URLSearchParams, Intl, Date, Math, JSON, encodeURIComponent, crypto: globalThis.crypto, fetch: async () => ({ ok: false, json: async () => ({}) }),
  localStorage: { getItem: (k) => store[k] ?? null, setItem(k, v) { store[k] = v; }, removeItem(k) { delete store[k]; } },
  sessionStorage: { getItem: (k) => ss[k] ?? null, setItem(k, v) { ss[k] = String(v); }, removeItem(k) { delete ss[k]; } },
  location: loc, history: { replaceState() {} }, navigator: { userAgent: 'node' }, addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }), innerHeight: 800, innerWidth: 390, screen: { width: 390, height: 844 }, requestAnimationFrame: (f) => setTimeout(f, 0), scrollTo() {}, scrollY: 0 };
ctx.MutationObserver = class { observe() {} }; ctx.window = ctx; ctx.self = ctx;
ctx.document = { addEventListener() {}, getElementById: (id) => id === 'app' ? appEl : el(), querySelector: () => el(), querySelectorAll: () => [], createElement: () => el(), documentElement: { dataset: {}, style: {} }, body: el(), head: el(), activeElement: null };
vm.createContext(ctx);
for (const f of ['catalog', 'ui', 'services', 'flow', 'client']) vm.runInContext(fs.readFileSync(`${dir}/js/${f}.js`, 'utf8'), ctx, { filename: f });
const { LM } = ctx; const assert = (c, m) => { if (!c) { console.error('FAIL', m); process.exit(1); } };
LM.state.cfg = LM.state.cfg || {}; LM.state.mine = []; LM.state.mineLoaded = true;
const patches = []; LM.data.patch = async (u, id, p) => { patches.push(p); }; LM.data.createOrder = async () => {};
let asked = null, answer = true; LM.ui.confirm = async (t, x, ok, d, cancel) => { asked = { t, x, ok, cancel }; return answer; };
const toasts = []; LM.ui.toast = (m) => toasts.push(m); LM.ui.centerTab = () => {};
const W = LM.wz; const draft = (pkg, extras) => { W.o = { id: 'ord-1', status: 'draft', pkg, extras, extraMinutes: 0, extraQty: {}, event: { type: 'birthday' }, hero: { name: 'א', gender: 'm', traits: [] }, story: { stations: {} }, photos: {}, style: { narration: '', elements: [] }, contact: { name: 'דנה', phone: '', email: '' }, consents: {}, requests: {}, outbox: {}, timeline: {}, revisions: {} }; W.created = true; W.edit = false; W.step = 0; };
const go = async (pk) => { if (pk) ss['lm-pkg'] = pk; loc.hash = '#start'; try { LM.client.wizard(null); } catch (e) {} assert(loc.hash === '#draft-ord-1', 'goes to the open order, got ' + loc.hash); try { LM.client.wizard("ord-1"); } catch (e) { console.log("ERR", e.message, e.stack.split("\n")[1]); } await new Promise((r) => setTimeout(r, 20)); };
const pk = LM.C.packages.map((p) => p.id); console.log('packages', pk.join(','));
// 1. picked another package, says yes -> switched
draft('classic', []); asked = null; answer = true; await go('story');
assert(asked && asked.t.includes('סיפור') && asked.cancel.includes('קלאסי'), 'asked: ' + JSON.stringify(asked)); assert(W.o.pkg === 'story', 'switched to story, got ' + W.o.pkg); assert(!ss['lm-pkg'], 'pick read once');
// 2. says no -> kept
draft('classic', []); asked = null; answer = false; await go('premiere'); assert(asked && W.o.pkg === 'classic', 'kept classic');
// 3. same package -> no question
draft('classic', []); asked = null; await go('classic'); assert(!asked && W.o.pkg === 'classic', 'no question for the same package');
// 4. plain start button (no card) -> no question
draft('classic', []); asked = null; await go(null); assert(!asked, 'no question without a card');
// 5. a junk value -> ignored
draft('classic', []); asked = null; await go('free'); assert(!asked && W.o.pkg === 'classic', 'unknown package ignored');
// 6. pay step right after the code: the story is not needed, the hero-aware question is asked there
draft('classic', []); W.o.event = { type: '' }; W.o.contact = { name: 'דנה', phone: '050-1234567', email: 'dana@example.com', verified: { to: '0501234567', via: 'sms', at: 'x' } };
try { LM.client.wizard('ord-1', 3); } catch (e) { console.log('ERR', e.message); }
assert(appEl.innerHTML.includes('name="heroAware" value="knows"') && appEl.innerHTML.includes('value="tribute"'), 'aware question on the pay step');
assert(appEl.innerHTML.includes('data-paybar'), 'pay button on the pay step');
W.o.hero.aware = 'surprise'; try { LM.client.wizard('ord-1', 3); } catch (e) {}
assert(/value="surprise" checked/.test(appEl.innerHTML), 'the answer stays on the pay step, checked');
// 7. email is required on step 1
W.step = 0; try { LM.client.wizard('ord-1', 0); } catch (e) {}
assert(/id="cMail"[^>]*required aria-required="true"/.test(appEl.innerHTML) && !appEl.innerHTML.includes('לא חובה · לקבלה'), 'email required');
// 8. the question compares totals on the same basis: classic + extras now, story + the same extras after (ChatGPT retest LM-01)
draft('classic', ['minute', 'song', 'dream']); W.o.extraQty = { minute: 1, dream: 1 }; asked = null; answer = true; await go('story');
assert(asked && asked.x.includes('1,690') && asked.x.includes('790') && asked.x.includes('300') && asked.x.includes('1,090') && asked.ok.includes('1,090'), 'same-basis totals: ' + JSON.stringify(asked));
assert(LM.pricing(W.o, LM.state.cfg).total === 1090, 'total after the switch is 1,090');
// 9. no extras: no extras sentence
draft('classic', []); asked = null; answer = false; await go('premiere'); assert(asked && !asked.x.includes('התוספות') && asked.x.includes('2,290'), 'no extras: ' + asked.x);
// 10. the cards link to their own package
LM.state.mine = []; try { LM.client.home(); } catch (e) {}
assert(appEl.innerHTML.includes('href="#start-classic"') && appEl.innerHTML.includes('href="#start-premiere"'), 'each card has its own link');
// 11. the login page asks for a phone only (codes go by SMS; email codes are off)
try { LM.client.login('my'); } catch (e) {}
assert(appEl.innerHTML.includes('for="lgTo">טלפון נייד</label>') && appEl.innerHTML.includes('inputmode="tel"'), 'login asks for a phone');
// 12. before payment the order has three steps, the event, package and details, then payment; a saved draft left on the story opens on payment
draft('classic', []); W.o.contact = { name: 'דנה', phone: '050-1234567', email: 'dana@example.com', verified: { to: '0501234567', via: 'sms', at: 'x' } }; W.o.step = 1; W.o.hero.aware = 'knows'; W.o.createdAt = W.o.updatedAt = new Date().toISOString();
const saved = JSON.parse(JSON.stringify(W.o)); LM.state.mine = [saved]; W.o = null; loc.hash = '#draft-ord-1';
try { LM.client.wizard('ord-1'); } catch (e) { console.log('ERR', e.message); }
assert(W.step === 3 && appEl.innerHTML.includes('data-paybar'), 'draft opens on the pay step, got ' + W.step);
assert(appEl.innerHTML.includes('שלב 3 מתוך 3') && !appEl.innerHTML.includes('>2. הסיפור') && !appEl.innerHTML.includes('על מי הסרט'), 'three steps, no story rows on the pay step');
assert(appEl.innerHTML.includes('מיד אחרי התשלום ממלאים את הסיפור'), 'pay step says the story comes after payment');
W.step = 0; try { LM.client.wizard('ord-1', 0); } catch (e) {}
assert(appEl.innerHTML.includes('המשך לתשלום'), 'after the code the button goes to payment');
// 13. a new order opens on the event step: the kind of event and the date, no contact details and no consent boxes
LM.state.mine = []; W.o = null; W.created = false; W.edit = false; ss['lm-pkg'] = 'premiere'; loc.hash = '#start'; LM.client.wizard(null);
let h = appEl.innerHTML;
assert(W.step === 4 && W.o.pkg === 'premiere' && h.includes('שלב 1 מתוך 3') && h.includes('data-ev="birthday"') && h.includes('id="evDate"'), 'opens on the event step, the picked package waits');
assert(!h.includes('id="cPhone"') && !h.includes('data-consent') && !h.includes('data-pk='), 'nothing personal on the first step');
assert(/data-go="0"\s*class=""\s*>/.test(h) && /data-go="3"[^>]*disabled/.test(h), 'the package step is open, payment is locked');
// 14. a near event says to ask us before paying (terms 4.4); a far one, or a film in memory of someone, does not
const U = LM.U; W.o.event = { type: 'birthday', date: U.addBizDays(U.todayStr(), 3) }; W.created = true; LM.client.wizard(W.o.id); assert(appEl.innerHTML.includes('האירוע קרוב'), 'near event');
W.o.event.date = U.addBizDays(U.todayStr(), 30); LM.client.wizard(W.o.id); assert(!appEl.innerHTML.includes('האירוע קרוב'), 'far event');
W.o.event = { type: 'tribute', date: U.addBizDays(U.todayStr(), 3) }; LM.client.wizard(W.o.id); assert(!appEl.innerHTML.includes('האירוע קרוב'), 'not for a film in memory');
// 15. saved drafts: one left on the event step opens there; one from before the event step (step 0) opens on package and details
const at = new Date().toISOString(); const d0 = (step, ev) => ({ id: 'ord-9', code: 'LM-1', status: 'draft', step, pkg: 'classic', extras: [], event: { type: ev }, hero: { name: '', gender: 'm', traits: [] }, contact: { name: '', phone: '', email: '' }, photos: {}, createdAt: at, updatedAt: at });
LM.state.mine = [d0(4, 'birthday')]; W.o = null; LM.client.wizard('ord-9'); assert(W.step === 4, 'event draft, got ' + W.step);
LM.state.mine = [d0(0, '')]; W.o = null; LM.client.wizard('ord-9'); assert(W.step === 0 && appEl.innerHTML.includes('data-pk='), 'older draft opens on the package, got ' + W.step);
// 16. the first screen: the lowest price from the catalogue or the studio's settings, and the new film
W.o = null; LM.state.mine = []; LM.state.cfg = {}; try { LM.client.home(); } catch (e) {}
h = appEl.innerHTML; const low = Math.min(...LM.C.packages.map((p) => LM.pkg(p.id, {}).price));
assert(h.includes('סרטים החל מ־<b>' + U.money(low)) && h.indexOf('fh-price') < h.indexOf('vs-band'), 'the lowest price in the first screen');
assert(h.includes('media/demo/photo-film/loop.mp4') && !h.includes('yossi-trailer') && h.includes('data-film="yossi"'), 'the new film first, Yossi further down');
for (const f of ['loop.mp4', 'poster.jpg', 'photo-film-720.mp4', 'photo-film-1080.mp4']) assert(fs.existsSync(`${dir}/media/demo/photo-film/${f}`), f);
console.log('pick + pay-step test passed');
