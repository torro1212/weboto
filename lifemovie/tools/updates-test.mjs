// Client helpers for the updates area: bidi isolation, revision items, the updates list. Run: node tools/updates-test.mjs <lifemovie dir>
import fs from 'node:fs'; import vm from 'node:vm';
const dir = process.argv[2];
const ctx = { console, setTimeout, clearTimeout, URL, Intl, Date, Math, JSON, crypto: globalThis.crypto, fetch: async () => ({ ok: false, json: async () => ({}) }), localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, location: { hash: '', search: '', host: 'x', origin: 'https://x', pathname: '/' }, navigator: { userAgent: 'node' }, addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }) };
ctx.MutationObserver = class { observe() {} }; ctx.window = ctx; ctx.self = ctx; ctx.document = { addEventListener() {}, querySelector: () => null, querySelectorAll: () => [], createElement: () => ({ style: {}, setAttribute() {}, append() {}, appendChild() {} }), documentElement: { dataset: {}, style: {} }, body: { append() {}, appendChild() {} } };
vm.createContext(ctx);
for (const f of ['catalog', 'ui', 'services', 'flow']) vm.runInContext(fs.readFileSync(`${dir}/js/${f}.js`, 'utf8'), ctx, { filename: f });
const { LM } = ctx; const U = LM.U;
const assert = (c, m) => { if (!c) { console.error('FAIL', m); process.exit(1); } };
let h = U.bidi('היי shahar, כדי שהסרט של משה יהיה מושלם.');
console.log(h);
assert(h.includes('<bdi class="lt" dir="ltr">shahar</bdi>,'), 'name isolated, comma outside');
h = U.bidi('<script>alert("x")</script> and a@b.co.il.'); console.log(h);
assert(!h.includes('<script'), 'escaped'); assert(h.includes('a@b.co.il</bdi>.'), 'email isolated, period outside');
const back = (x) => x.replace(/<\/?bdi[^>]*>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
for (const t of ['&amp; test', 'a<b>c "d" \'e\'', 'ש shahar bar ע', '']) assert(back(U.bidi(t)) === t, 'round trip ' + t);
const o = { delivery: { current: 'v1' } };
let p = LM.flow.revise(o, [{ time: '0:12', text: 'שם הדוד' }, { time: '', text: '  ' }, { time: '1:05', text: 'Music louder' }]);
const r = Object.values(p.revisions)[0]; console.log(JSON.stringify(r), Object.values(p.timeline)[0].text);
assert(r.items.length === 2 && r.text === '1. 0:12 · שם הדוד\n2. 1:05 · Music louder' && r.time === '0:12', 'items');
p = LM.flow.revise(o, 'old style', '0:03'); const r2 = Object.values(p.revisions)[0]; assert(r2.items.length === 1 && r2.text === 'old style', 'string form');
const list = LM.updates.list([{ id: 'm2', at: '2026-12-14T10:00:00Z', kind: 'materials', text: 'היי shahar, חסרים לנו פרטים: {link}', sms: true }, { id: 'm1', at: '2026-12-13T10:00:00Z', kind: 'weird<x>', text: '<b>x</b>' }], { show: 1, seenAt: '2026-12-13T12:00:00Z' });
console.log(list);
assert(list.includes('upd t-warn new') && list.includes('עוד עדכון אחד קודם') && !list.includes('<b>x') && list.includes('&lt;<bdi'), 'list');
// versions: an upload waits for the studio's send; deleting a sent one takes it (and its update) away from the customer
{ const F = LM.flow; const cfg = { automation: { notify: true } };
  let ord = { id: 'o1', code: 'A1', status: 'production', contact: { name: 'x' }, delivery: {}, outbox: {} };
  const up1 = F.addVersion(ord, { url: '/f/1', name: 'v1' }); ord = U.merge(ord, up1); const v1 = Object.keys(up1.delivery.versions)[0];
  assert(ord.status === 'production' && !ord.delivery.current && F.sentVersions(ord).length === 0 && !up1.outbox, 'upload is not sent');
  const s1 = F.sendVersion(ord, cfg, v1); ord = U.merge(ord, s1);
  assert(ord.status === 'review' && ord.delivery.current === v1 && F.sentVersions(ord).length === 1 && ord.delivery.versions[v1].msg && ord.outbox[ord.delivery.versions[v1].msg], 'send');
  const up2 = F.addVersion(ord, { url: '/f/2' }); ord = U.merge(ord, up2); const v2 = Object.keys(up2.delivery.versions)[0];
  assert(ord.delivery.versions[v2].n === 2 && ord.delivery.current === v1 && F.sentVersions(ord).length === 1, 'second upload waits');
  ord = U.merge(ord, F.sendVersion(ord, cfg, v2)); assert(ord.delivery.current === v2, 'second send');
  let rm = F.removeVersion(ord, v2); ord = U.merge(ord, rm);
  assert(ord.delivery.current === v1 && ord.status === 'review' && ord.delivery.versions[v2] === null && F.sentVersions(ord).length === 1, 'delete falls back to v1');
  rm = F.removeVersion(ord, v1); const msg = ord.delivery.versions[v1].msg; ord = U.merge(ord, rm);
  assert(ord.delivery.current === null && ord.status === 'production' && ord.outbox[msg] === null && U.vals(ord.outbox).every((m) => m.id !== msg), 'delete last: back to production, update gone');
  const up3 = F.addVersion(ord, { url: '/f/3' }); assert(Object.values(up3.delivery.versions)[0].n === 3, 'numbering continues'); }
// the personal song is a paid extra: "in the style of a song we love" is background music, for a tribute film too
{ const F = LM.flow; const st = { music: 'special', song: 'שיר כלשהו' };
  assert(!F.hasSong({ extras: [], style: st }) && !F.hasSong({ style: st, event: { type: 'tribute' } }) && !F.hasSong(null), 'a style is not a song');
  assert(F.hasSong({ extras: ['song'], style: st }) && F.hasSong({ extras: ['song'] }), 'the extra is a song');
  assert(!JSON.stringify(F.songBrief({ extras: ['song'], style: st }).lines).includes('שיר כלשהו'), 'the background style stays out of the song brief'); }
console.log('client helpers passed');
