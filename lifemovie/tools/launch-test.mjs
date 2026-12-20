// The launch discount (C.launch in js/catalog.js): 10% off the order for a payment page opened in the window, by the server's clock;
// before and after the window the full price, a coupon never adds to it, the deal document shows it as a line. Setup as cardcom-test.mjs.
import { DatabaseSync } from 'node:sqlite';
import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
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

await go('GET', '/api/hello');
const A = await login('0501111111', (await anon()).token); const tA = A.token;
const order = async (oid, extra = {}) => {
  const P = `clients/${A.uid}/orders/${oid}`;
  await put(tA, P, { status: 'draft', pkg: 'classic', extras: [], code: 'LM-' + oid.toUpperCase(), ...extra });
  sql.prepare('UPDATE docs SET data=json_set(data,\'$.contact\',json(?)) WHERE path=?').run(JSON.stringify({ name: 'דנה כהן', phone: '0501111111', email: 'dana@example.com', verified: { to: '0501111111', via: 'sms', at: 'x' } }), P);
  sql.prepare('UPDATE docs SET data=json_set(data,\'$.consents\',json(?)) WHERE path=?').run(JSON.stringify({ terms_age: { v: true }, third_parties: { v: true }, sensitive: { v: true } }), P);
  return P;
};
const real = Date.now; let at = Date.parse('2026-12-20T17:59:59Z'); Date.now = () => at;
env.CARDCOM_TERMINAL = '123456'; env.CARDCOM_API_NAME = 'api-name';
const open = async (oid) => { const x = await go('POST', '/api/pay', { tok: tA, body: { order: oid, patch: {} } }); assert.equal(x.status, 200, JSON.stringify(x.j)); return lpOf(x.j.url); };

// the server's clock goes to the page (the strip counts down by it)
let x = await go('GET', '/api/hello'); assert.equal(x.j.now, at);
// 1. one second before 20:00 Israel time: the full price
await order('l1'); let lp = await open('l1'); assert.equal(pages[lp].req.Amount, 1390);
// 2. from 20:00: 10% off, the lines on Cardcom's receipt add up to it, the deal document shows the discount as a line
at = Date.parse('2026-12-20T18:00:00Z');
const P2 = await order('l2', { extras: ['song'] }); lp = await open('l2'); let rq = pages[lp].req;
assert.equal(rq.Amount, 1341); // (1390 + 100) - 149
assert.equal(rq.Document.Products.reduce((a, p) => a + p.TotalLineCost, 0), 1341); assert.equal(rq.Document.Products.length, 2);
assert.ok(rq.Document.Products[0].Description.includes('הנחת השקה 10%'));
// paid after the window closed: the page keeps the price it opened with
at = Date.parse('2026-12-27T18:00:05Z');
payPage(lp); calls.length = 0; await hook(lp);
let d = doc(P2); assert.equal(d.payment.status, 'paid'); assert.equal(d.payment.amount, 1341);
assert.equal(d.pricing.total, 1341); assert.equal(d.pricing.listTotal, 1490); assert.equal(d.pricing.launch.off, 149);
const items = d.txDoc.items; assert.equal(items[items.length - 1].price, -149); assert.ok(items[items.length - 1].label.includes('הנחת השקה'));
assert.equal(d.txDoc.base + items.reduce((a, e) => a + e.price, 0), 1341); assert.equal(d.txDoc.total, 1341);
const mails = calls.filter((c) => c.url === 'https://api.resend.com/emails'); assert.equal(mails.length, 1); assert.ok(mails[0].body.html.includes('הנחת השקה'));
// 3. at 20:00 on Dec 27 it is over and stays over
await order('l3'); lp = await open('l3'); assert.equal(pages[lp].req.Amount, 1390);
at = Date.parse('2027-03-01T10:00:00Z'); await order('l3b'); lp = await open('l3b'); assert.equal(pages[lp].req.Amount, 1390);
// 4. in the window with a coupon: the lower price wins, never both
at = Date.parse('2026-12-23T12:00:00Z');
sql.prepare('INSERT INTO meta(k,v) VALUES(?,?)').run('coupon:LOW5', JSON.stringify({ price: 5 }));
sql.prepare('INSERT INTO meta(k,v) VALUES(?,?)').run('coupon:HIGH', JSON.stringify({ price: 1300 }));
await order('l4');
x = await go('POST', '/api/coupon', { tok: tA, body: { order: 'l4', code: 'HIGH' } }); assert.equal(x.j.valid, false); assert.equal(x.j.launch, true);
x = await go('POST', '/api/coupon', { tok: tA, body: { order: 'l4', code: 'LOW5' } }); assert.equal(x.j.valid, true); assert.equal(x.j.total, 5);
x = await go('POST', '/api/pay', { tok: tA, body: { order: 'l4', patch: {}, coupon: 'HIGH' } }); lp = lpOf(x.j.url); assert.equal(pages[lp].req.Amount, 1251);
payPage(lp); await hook(lp); assert.equal(JSON.parse(metaV('coupon:HIGH')).usedAt, undefined); // not used: it did not lower the price
const P5 = await order('l5');
x = await go('POST', '/api/pay', { tok: tA, body: { order: 'l5', patch: {}, coupon: 'LOW5' } }); lp = lpOf(x.j.url); assert.equal(pages[lp].req.Amount, 5);
payPage(lp); await hook(lp); d = doc(P5); assert.equal(d.pricing.coupon, 'LOW5'); assert.equal(d.pricing.launch, undefined);
assert.equal(d.txDoc.items.filter((e) => e.label.includes('השקה')).length, 0); assert.ok(JSON.parse(metaV('coupon:LOW5')).usedAt);
// 5. coupons off (as on the site now): a coupon is refused, the launch price stays
globalThis.LM.C.couponsOn = false; at = Date.parse('2026-12-23T12:00:00Z'); Date.now = () => at;
sql.prepare('INSERT INTO meta(k,v) VALUES(?,?)').run('coupon:LOW6', JSON.stringify({ price: 5 }));
await order('l6');
x = await go('POST', '/api/coupon', { tok: tA, body: { order: 'l6', code: 'LOW6' } }); assert.equal(x.j.valid, false);
x = await go('POST', '/api/pay', { tok: tA, body: { order: 'l6', patch: {}, coupon: 'LOW6' } }); assert.equal(x.status, 409); assert.equal(x.j.error, 'coupon');
lp = await open('l6'); assert.equal(pages[lp].req.Amount, 1251);
Date.now = real;
console.log('launch-test: all passed');
