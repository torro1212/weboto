// LifeMovie: Meta Conversions API test
import { DatabaseSync } from 'node:sqlite';
import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
// the clock runs from a day before the launch discount (Dec 20-27 2026), so prices here are the list prices (tools/launch-test.mjs covers the discount)
{ const shift = Date.parse('2026-12-15T10:00:00Z') - Date.now(); const real = Date.now; Date.now = () => real() + shift; }
const W = (await import('./worker.mjs')).default;
globalThis.LM.C.couponsOn = true; // coupons are off on the site for now; these tests check them as they work when turned back on
const sql = new DatabaseSync(':memory:');
const stmt = (q, args = []) => ({ q, args, bind(...a) { return stmt(q, a); },
  async first() { return sql.prepare(q).get(...args) ?? null; }, async all() { return { results: sql.prepare(q).all(...args) }; },
  async run() { const r = sql.prepare(q).run(...args); return { meta: { changes: r.changes } }; } });
const DB = { prepare: (q) => stmt(q), async batch(list) { for (const s of list) await s.run(); } };
const env = { DB, ASSETS: { fetch: async () => new Response('a') }, PAY_MODE: 'cardcom', OTP_DEV: '0', OTP_DAILY_CAP: '25', ACTIVETRAIL_API_KEY: 'k', RESEND_API_KEY: 're_test' };
const go = async (method, path, { tok, body, ip = '1.1.1.1', raw, ct } = {}) => {
  const h = { 'cf-connecting-ip': ip }; if (tok) h.authorization = 'Bearer ' + tok; let b;
  if (raw != null) { b = raw; h['content-type'] = ct || 'application/x-www-form-urlencoded'; } else if (body) { b = JSON.stringify(body); h['content-type'] = 'application/json'; }
  const r = await W.fetch(new Request('https://lifemovie.co.il' + path, { method, headers: h, body: b, redirect: 'manual' }), env);
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) {} return { status: r.status, j, loc: r.headers.get('location') };
};
let lastKey; const otpH = (to, code) => { const k = (lastKey = (sql.prepare("SELECT v FROM meta WHERE k='sign_key'").get() || {}).v || lastKey); return 'h1.' + createHmac('sha256', k).update('otp:' + to + ':' + code).digest('base64url'); };
const anon = async () => (await go('POST', '/api/anon')).j;
const login = async (to, tok) => { await go('GET', '/api/hello'); sql.prepare('INSERT OR REPLACE INTO otp(dest,hash,exp,tries,sent) VALUES(?,?,?,0,?)').run(to, otpH(to, '111111'), Date.now() + 600000, Date.now() - 60000); return (await go('POST', '/api/otp/verify', { tok, body: { to, code: '111111' } })).j; };
const doc = (p) => JSON.parse(sql.prepare('SELECT data FROM docs WHERE path=?').get(p).data);
const metaV = (k) => (sql.prepare('SELECT v FROM meta WHERE k=?').get(k) || {}).v;
const put = (tok, p, data, m = 'PUT') => go(m, '/api/doc?path=' + encodeURIComponent(p), { tok, body: { data } });

// a fake Cardcom: pages it opened, and which were paid (amount, approval)
const pages = {}; const calls = [];
let cardcomDown = false;
globalThis.fetch = async (u, init = {}) => {
  const url = String(u); const body = init.body ? JSON.parse(init.body) : null; calls.push({ url, body });
  if (url === 'https://api.resend.com/emails') return new Response('{"id":"x"}', { status: 200 });
  if (url.startsWith('https://secure.cardcom.solutions/api/v11/')) {
    if (cardcomDown) return new Response('err', { status: 500 });
    const m = url.slice(41);
    if (m === 'LowProfile/Create') {
      if (body.ApiName !== 'api-name' && body.ApiName !== 'test2025') return new Response(JSON.stringify({ ResponseCode: 5, Description: 'bad' }));
      const id = randomUUID(); pages[id] = { req: body, paid: null };
      return new Response(JSON.stringify({ ResponseCode: 0, Description: 'OK', LowProfileId: id, Url: 'https://secure.cardcom.solutions/External/LowProfile.aspx?LowProfileCode=' + id }));
    }
    if (m === 'LowProfile/GetLpResult') {
      const p = pages[body.LowProfileId];
      if (!p) return new Response(JSON.stringify({ ResponseCode: 700, Description: 'no such page' }));
      if (!p.paid) return new Response(JSON.stringify({ ResponseCode: 5100, Description: 'not completed', LowProfileId: body.LowProfileId, ReturnValue: p.req.ReturnValue }));
      return new Response(JSON.stringify({ ResponseCode: 0, Description: '', TerminalNumber: p.req.TerminalNumber, LowProfileId: body.LowProfileId, TranzactionId: p.paid.tid, ReturnValue: p.paid.rv || p.req.ReturnValue, Operation: 'ChargeOnly',
        TranzactionInfo: { ResponseCode: 0, TranzactionId: p.paid.tid, Amount: p.paid.amount, Last4CardDigitsString: '0000', Brand: 'Visa', ApprovalNumber: '0012345' },
        DocumentInfo: { ResponseCode: 0, DocumentType: 'Receipt', DocumentNumber: 5001, DocumentUrl: 'https://secure.cardcom.solutions/DocumentView?id=1' } }));
    }
  }
  return new Response('{}', { status: 200 });
};
const lpOf = (url) => new URL(url).searchParams.get('LowProfileCode');
let tid = 900000;
const payPage = (id, amount, extra = {}) => { pages[id].paid = { tid: ++tid, amount: amount != null ? amount : pages[id].req.Amount, ...extra }; };
const hook = (id, how = 'json') => how === 'json' ? go('POST', '/api/cardcom/hook', { body: { LowProfileId: id, ResponseCode: 0 } }) : go('POST', '/api/cardcom/hook', { raw: 'lowprofilecode=' + id + '&Operation=1' });

// Meta Conversions API (worker/index.js capiRoute / capiSend): only with the page's "מאשר/ת" mark, only the pixel's details,
// off without META_CAPI_TOKEN, the Purchase once from Cardcom's approval with the pixel's event id, and the kept details dropped.
// Setup: as tools/cardcom-test.mjs (bun build the worker next to this file), node capi-test.mjs
const metaCalls = () => calls.filter((c) => c.url.startsWith('https://graph.facebook.com/'));
const FBP = 'fb.1.1766300000000.1234567890'; const FBC = 'fb.1.1766300000000.IwAR0abcdefghijklmnop';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 [FBAN/FBIOS;FBAV/500.0]';
const m = (body, ua = UA, ip = '5.6.7.8') => W.fetch(new Request('https://lifemovie.co.il/api/m', { method: 'POST', headers: { 'cf-connecting-ip': ip, 'user-agent': ua, 'content-type': 'text/plain' }, body: JSON.stringify(body) }), env);
const pv = { c: 1, n: 'PageView', id: 'pv-abcdefghijklmnop', url: 'https://lifemovie.co.il/?fbclid=IwAR0abc#start', fbp: FBP, fbc: FBC };

await go('GET', '/api/hello');
// 1. no token: nothing goes to Meta
let r = await m(pv); assert.equal(r.status, 204); assert.equal(metaCalls().length, 0);
env.META_CAPI_TOKEN = 'tok-secret';
// 2. without the consent mark, a bot, a page off the site, an order page path, junk names or ids: nothing
for (const b of [{ ...pv, c: 0 }, { ...pv, c: undefined }, { ...pv, n: 'Purchase' }, { ...pv, n: 'Lead' }, { ...pv, id: 'x' }, { ...pv, url: 'https://evil.example/' }, { ...pv, url: 'https://lifemovie.co.il/api/x' }]) { r = await m(b); assert.equal(r.status, 204); }
r = await m(pv, 'facebookexternalhit/1.1'); assert.equal(r.status, 204);
assert.equal(metaCalls().length, 0);
// 3. consented page view: one event, the pixel's id, no # in the page, IP + browser + Meta cookies only, test code when set
env.META_CAPI_TEST = 'TEST12345';
r = await m(pv); assert.equal(r.status, 204);
let c = metaCalls(); assert.equal(c.length, 1);
assert.equal(c[0].url, 'https://graph.facebook.com/v26.0/1909761373603371/events');
let ev = c[0].body.data[0];
assert.equal(c[0].body.test_event_code, 'TEST12345'); assert.equal(c[0].body.access_token, 'tok-secret');
assert.equal(ev.event_name, 'PageView'); assert.equal(ev.event_id, 'pv-abcdefghijklmnop'); assert.equal(ev.action_source, 'website');
assert.equal(ev.event_source_url, 'https://lifemovie.co.il/?fbclid=IwAR0abc');
assert.deepEqual(ev.user_data, { client_user_agent: UA, client_ip_address: '5.6.7.8', fbp: FBP, fbc: FBC });
assert.ok(Math.abs(ev.event_time - Date.now() / 1000) < 5);
// a forged cookie value is dropped, the event still goes
calls.length = 0; r = await m({ ...pv, fbp: 'x"; drop', fbc: '../../' }); ev = metaCalls()[0].body.data[0]; assert.equal(ev.user_data.fbp, undefined); assert.equal(ev.user_data.fbc, undefined);
delete env.META_CAPI_TEST; calls.length = 0;
r = await m({ ...pv, n: 'InitiateCheckout', id: 'ic-abcdefghijklmnop' }); assert.equal(metaCalls()[0].body.test_event_code, undefined); assert.equal(metaCalls()[0].body.data[0].event_name, 'InitiateCheckout');
// 4. at most 60 an hour from one address
calls.length = 0; for (let i = 0; i < 70; i++) await m(pv, UA, '9.9.9.9'); assert.equal(metaCalls().length, 60);

// 5. payment: with the mark the Purchase goes once, from Cardcom's approval, with the pixel's id; without it, nothing
env.CARDCOM_TERMINAL = '123456'; env.CARDCOM_API_NAME = 'api-name';
const A = await login('0501111111', (await anon()).token); const tA = A.token;
const order = async (oid) => {
  const P = `clients/${A.uid}/orders/${oid}`;
  await put(tA, P, { status: 'draft', pkg: 'classic', extras: [], code: 'LM-' + oid.toUpperCase() });
  sql.prepare('UPDATE docs SET data=json_set(data,\'$.contact\',json(?)) WHERE path=?').run(JSON.stringify({ name: 'דנה כהן', phone: '0501111111', email: 'dana@example.com', verified: { to: '0501111111', via: 'sms', at: 'x' } }), P);
  sql.prepare('UPDATE docs SET data=json_set(data,\'$.consents\',json(?)) WHERE path=?').run(JSON.stringify({ terms_age: { v: true }, third_parties: { v: true }, sensitive: { v: true } }), P);
  return P;
};
const payGo = (oid, mm) => W.fetch(new Request('https://lifemovie.co.il/api/pay', { method: 'POST', headers: { 'cf-connecting-ip': '5.6.7.8', 'user-agent': UA, authorization: 'Bearer ' + tA, 'content-type': 'application/json' }, body: JSON.stringify({ order: oid, patch: {}, ...(mm ? { m: mm } : {}) }) }), env).then((x) => x.json());
await order('m1');
let x = await payGo('m1', { c: 1, url: 'https://lifemovie.co.il/#draft-m1', fbp: FBP, fbc: FBC });
const lp1 = lpOf(x.url); let rec = JSON.parse(metaV('cc:' + lp1));
assert.deepEqual(rec.mc, { ip: '5.6.7.8', ua: UA, url: 'https://lifemovie.co.il/', fbp: FBP, fbc: FBC }); // the # (order id) never kept
calls.length = 0; payPage(lp1); await hook(lp1, 'form');
c = metaCalls(); assert.equal(c.length, 1); ev = c[0].body.data[0];
assert.equal(ev.event_name, 'Purchase'); assert.equal(ev.event_id, 'order-LM-M1'); assert.deepEqual(ev.custom_data, { value: 1390, currency: 'ILS', content_type: 'product', content_ids: ['classic'] });
assert.equal(ev.user_data.client_ip_address, '5.6.7.8'); assert.equal(ev.user_data.fbc, FBC);
assert.ok(!JSON.stringify(c[0].body).includes('dana') && !JSON.stringify(c[0].body).includes('0501111111') && !JSON.stringify(c[0].body).includes('m1'));
assert.equal(JSON.parse(metaV('cc:' + lp1)).mc, null); // dropped once used
calls.length = 0; await hook(lp1); await go('POST', '/api/pay/check', { tok: tA, body: { order: 'm1' } }); assert.equal(metaCalls().length, 0); // once
await order('m2'); x = await payGo('m2', { c: 0, fbp: FBP }); const lp2 = lpOf(x.url); assert.equal(JSON.parse(metaV('cc:' + lp2)).mc, undefined);
calls.length = 0; payPage(lp2); await hook(lp2); assert.equal(metaCalls().length, 0);
await order('m3'); x = await payGo('m3'); const lp3 = lpOf(x.url); calls.length = 0; payPage(lp3); await hook(lp3); assert.equal(metaCalls().length, 0);
// 6. a page never paid: its Meta details go after 7 days
await order('m4'); x = await payGo('m4', { c: 1, fbp: FBP }); const lp4 = lpOf(x.url); assert.ok(JSON.parse(metaV('cc:' + lp4)).mc);
const run = async (t) => { const ps = []; await W.scheduled({ scheduledTime: t }, env, { waitUntil: (p) => ps.push(p) }); await Promise.all(ps); };
const at4 = Date.parse(JSON.parse(metaV('cc:' + lp4)).at); // the record's own time (iso() reads the real clock)
await run(at4 + 2 * 86400000); assert.ok(JSON.parse(metaV('cc:' + lp4)).mc); // still within 7 days
await run(at4 + 8 * 86400000); assert.equal(JSON.parse(metaV('cc:' + lp4)).mc, null);
console.log('capi tests ok');
