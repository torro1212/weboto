// Cardcom payments (PAY_MODE "cardcom"): the server opens the page for its own price, and an order is marked paid only on
// Cardcom's own answer (GetLpResult) for a page this server opened, once; the receipt is Cardcom's, the deal email goes once.
// Setup: bun build worker/index.js --target=node --format=esm --external cloudflare:email --outfile=<dir>/worker.mjs, copy this file next to it, node cardcom-test.mjs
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

await go('GET', '/api/hello');
const A = await login('0501111111', (await anon()).token); const tA = A.token;
const order = async (oid, extra = {}) => {
  const P = `clients/${A.uid}/orders/${oid}`;
  await put(tA, P, { status: 'draft', pkg: 'classic', extras: [], code: 'LM-' + oid.toUpperCase(), ...extra });
  sql.prepare('UPDATE docs SET data=json_set(data,\'$.contact\',json(?)) WHERE path=?').run(JSON.stringify({ name: 'דנה כהן', phone: '0501111111', email: 'dana@example.com', verified: { to: '0501111111', via: 'sms', at: 'x' } }), P);
  sql.prepare('UPDATE docs SET data=json_set(data,\'$.consents\',json(?)) WHERE path=?').run(JSON.stringify({ terms_age: { v: true }, third_parties: { v: true }, sensitive: { v: true } }), P);
  return P;
};
const pagePatch = { status: 'delivered', payment: { status: 'paid', amount: 1 }, pricing: { total: 1 }, extraRounds: 9, deadline: '2027-01-10', timeline: { p1: { id: 'p1', type: 'paid', text: 'תשלום התקבל: 1', by: 'system' } }, outbox: { m1: { id: 'm1', channel: 'sms', text: 'x' } } };

// 1. payment off: closed; cardcom without credentials: closed with provider_setup, nothing sent to Cardcom
const P1 = await order('c1');
env.PAY_MODE = 'off'; let x = await go('POST', '/api/pay', { tok: tA, body: { order: 'c1', patch: {} } }); assert.equal(x.status, 501); assert.equal(x.j.error, 'provider'); env.PAY_MODE = 'cardcom';
x = await go('POST', '/api/pay', { tok: tA, body: { order: 'c1', patch: {} } }); assert.equal(x.status, 503); assert.equal(x.j.error, 'provider_setup');
assert.equal(calls.filter((c) => c.url.includes('cardcom')).length, 0);
// 2. with the secrets: a page for the server's price (classic 1390), the receipt asked for, the customer's details on the page
env.CARDCOM_TERMINAL = '123456'; env.CARDCOM_API_NAME = 'api-name';
x = await go('POST', '/api/pay', { tok: tA, body: { order: 'c1', patch: pagePatch } }); assert.equal(x.status, 200, JSON.stringify(x.j));
assert.ok(x.j.url.startsWith('https://secure.cardcom.solutions/')); assert.equal(x.j.payment, undefined);
const lp1 = lpOf(x.j.url); const rq = pages[lp1].req;
assert.equal(rq.TerminalNumber, 123456); assert.equal(rq.Amount, 1390); assert.equal(rq.Operation, 'ChargeOnly'); assert.equal(rq.ISOCoinId, 1);
assert.equal(rq.AdvancedDefinition.MaxNumOfPayments, 1);
assert.ok(rq.SuccessRedirectUrl.startsWith('https://lifemovie.co.il/api/cardcom/back?k=order&o=c1&r=ok')); assert.equal(rq.WebHookUrl, 'https://lifemovie.co.il/api/cardcom/hook');
assert.equal(rq.Document.DocumentTypeToCreate, 'Receipt'); assert.equal(rq.Document.IsVatFree, true); assert.equal(rq.Document.IsSendByEmail, true); assert.equal(rq.Document.Email, 'dana@example.com');
assert.equal(rq.Document.Products.reduce((a, p) => a + p.TotalLineCost, 0), 1390);
assert.equal(rq.UIDefinition.CardOwnerNameValue, 'דנה כהן');
assert.equal(doc(P1).status, 'draft'); assert.equal(doc(P1).payment, undefined); // opening the page changes nothing on the order
// 3. coming back without paying (or a forged return): not paid, the order unchanged
x = await go('GET', '/api/cardcom/back?k=order&o=c1&r=ok'); assert.equal(x.status, 302); assert.equal(x.loc, '/#paid-c1');
x = await go('GET', '/api/cardcom/back?k=order&o=c1&r=fail'); assert.equal(x.loc, '/#payfail-c1');
x = await go('GET', '/api/cardcom/back?k=x&o=c1&r=ok'); assert.equal(x.loc, '/#my');
x = await go('POST', '/api/pay/check', { tok: tA, body: { order: 'c1', kind: 'order' } }); assert.equal(x.j.paid, false); assert.equal(doc(P1).payment, undefined);
// a webhook for a page this server never opened, or junk: ignored
x = await hook(randomUUID()); assert.equal(x.status, 200); assert.equal(x.j.known, undefined);
x = await go('POST', '/api/cardcom/hook', { body: { LowProfileId: '../../x' } }); assert.equal(x.status, 200); assert.equal(x.j.known, false);
// another customer cannot check (and settle) this order
const B = await login('0502222222', (await anon()).token);
x = await go('POST', '/api/pay/check', { tok: B.token, body: { order: 'c1' } }); assert.equal(x.j.paid, false);
// 4. paid on Cardcom's page, Cardcom's webhook (form body): paid for the server's price, the page's patch only its lines
payPage(lp1);
calls.length = 0;
x = await hook(lp1, 'form'); assert.equal(x.status, 200);
let d = doc(P1);
assert.equal(d.status, 'materials'); assert.equal(d.payment.status, 'paid'); assert.equal(d.payment.amount, 1390); assert.equal(d.payment.provider, 'cardcom'); assert.equal(d.payment.lp, lp1);
assert.equal(d.payment.ref, '0012345'); assert.ok(d.payment.method.includes('0000')); assert.equal(d.payment.receipt.number, '5001'); assert.equal(d.payment.test, undefined);
assert.equal(d.pricing.total, 1390); assert.equal(d.extraRounds, undefined); assert.equal(d.deadline, '2027-01-10');
assert.ok(d.timeline.p1.text.includes('1,390')); assert.ok(d.outbox.m1);
assert.equal(d.txDoc.total, 1390);
let mails = calls.filter((c) => c.url === 'https://api.resend.com/emails'); assert.equal(mails.length, 1); assert.deepEqual(mails[0].body.to, ['dana@example.com']);
assert.ok(doc(P1).txDoc.mailAt);
// the page coming back after the webhook, and Cardcom repeating its call: nothing more, no second email
calls.length = 0;
x = await go('POST', '/api/pay/check', { tok: tA, body: { order: 'c1' } }); assert.equal(x.j.paid, true);
x = await hook(lp1); assert.equal(x.status, 200);
assert.equal(calls.filter((c) => c.url.includes('GetLpResult') || c.url.includes('resend')).length, 0);
// 5. paying again for a paid order: refused before Cardcom
x = await go('POST', '/api/pay', { tok: tA, body: { order: 'c1', patch: {} } }); assert.equal(x.status, 409); assert.equal(x.j.error, 'paid');

// 6. the page coming back first (no webhook yet): the check settles it; then the late webhook does nothing
const P2 = await order('c2');
x = await go('POST', '/api/pay', { tok: tA, body: { order: 'c2', patch: {} } }); const lp2 = lpOf(x.j.url); payPage(lp2);
calls.length = 0;
x = await go('POST', '/api/pay/check', { tok: tA, body: { order: 'c2' } }); assert.equal(x.j.paid, true); assert.equal(doc(P2).payment.lp, lp2);
x = await hook(lp2); assert.equal(calls.filter((c) => c.url.includes('resend')).length, 1);

// 7. two pages opened for one order, both paid: the second is kept as a duplicate for a refund, one email
const P3 = await order('c3');
const a = lpOf((await go('POST', '/api/pay', { tok: tA, body: { order: 'c3', patch: {} } })).j.url);
const b2 = lpOf((await go('POST', '/api/pay', { tok: tA, body: { order: 'c3', patch: {} } })).j.url);
payPage(a); payPage(b2); calls.length = 0;
await hook(a); await hook(b2);
d = doc(P3); assert.equal(d.payment.lp, a); assert.ok(d.payment.duplicates[b2]); assert.equal(calls.filter((c) => c.url.includes('resend')).length, 1);
await hook(b2); assert.equal(Object.keys(doc(P3).payment.duplicates).length, 1);

// 8. Cardcom says less than the price, or an answer for another page: not marked paid
const P4 = await order('c4');
const l4 = lpOf((await go('POST', '/api/pay', { tok: tA, body: { order: 'c4', patch: {} } })).j.url); payPage(l4, 10);
await hook(l4); d = doc(P4); assert.equal(d.payment.status, 'check'); assert.equal(d.status, 'draft');
const P5 = await order('c5');
const l5 = lpOf((await go('POST', '/api/pay', { tok: tA, body: { order: 'c5', patch: {} } })).j.url); payPage(l5, null, { rv: 'order:other:x' });
await hook(l5); assert.equal(doc(P5).payment, undefined);
// 9. Cardcom does not answer: the webhook asks to be called again, the order unchanged
const P6 = await order('c6');
const l6 = lpOf((await go('POST', '/api/pay', { tok: tA, body: { order: 'c6', patch: {} } })).j.url); payPage(l6);
cardcomDown = true; x = await hook(l6); assert.equal(x.status, 502); assert.equal(doc(P6).payment, undefined);
cardcomDown = false; x = await hook(l6); assert.equal(x.status, 200); assert.equal(doc(P6).payment.status, 'paid');
// Cardcom down when opening a page: an error, no page
cardcomDown = true; const P7 = await order('c7'); x = await go('POST', '/api/pay', { tok: tA, body: { order: 'c7', patch: {} } }); assert.equal(x.status, 502); assert.equal(x.j.error, 'provider_error'); cardcomDown = false;

// 10. an extra revision round: the studio's price, a page with its own receipt, one round per payment
{ const PR = await order('r1');
  // pretend the order is paid and in review with its one round used (as the studio would)
  sql.prepare('UPDATE docs SET data=json_set(data,\'$.status\',\'review\',\'$.payment\',json(?),\'$.revisions\',json(?)) WHERE path=?').run(JSON.stringify({ status: 'paid', amount: 1390 }), JSON.stringify({ v1: { id: 'v1', items: [] }, v2: { id: 'v2', items: [] } }), PR);
  sql.prepare('INSERT OR REPLACE INTO docs(path,parent,data,updated) VALUES(?,?,?,?)').run('config/main', 'config', JSON.stringify({ packages: { classic: { roundPrice: 150 } } }), Date.now());
  x = await go('POST', '/api/pay/round', { tok: tA, body: { order: 'r1', amount: 1 } }); assert.equal(x.status, 200, JSON.stringify(x.j));
  const lr = lpOf(x.j.url); assert.equal(pages[lr].req.Amount, 150); assert.ok(pages[lr].req.SuccessRedirectUrl.includes('k=round'));
  x = await go('GET', '/api/cardcom/back?k=round&o=r1&r=ok'); assert.equal(x.loc, '/#rpaid-r1');
  x = await go('POST', '/api/pay/check', { tok: tA, body: { order: 'r1', kind: 'round' } }); assert.equal(x.j.paid, false); assert.equal(doc(PR).extraRounds, undefined);
  payPage(lr); x = await go('POST', '/api/pay/check', { tok: tA, body: { order: 'r1', kind: 'round' } }); assert.equal(x.j.paid, true);
  d = doc(PR); assert.equal(d.extraRounds, 1); const rp = Object.values(d.roundPayments)[0]; assert.equal(rp.amount, 150); assert.equal(rp.receipt.number, '5001');
  await hook(lr); assert.equal(doc(PR).extraRounds, 1); }

// 11. the public test terminal only when asked for, and the payment says it was a test
delete env.CARDCOM_TERMINAL; delete env.CARDCOM_API_NAME; env.CARDCOM_TEST = '1';
const P8 = await order('c8');
x = await go('POST', '/api/pay', { tok: tA, body: { order: 'c8', patch: {} } }); const l8 = lpOf(x.j.url); assert.equal(pages[l8].req.TerminalNumber, 1000);
payPage(l8); await hook(l8); assert.equal(doc(P8).payment.test, true);
// a page opened on the test terminal is never settled with real credentials once test mode is off
const P9 = await order('c9');
const l9 = lpOf((await go('POST', '/api/pay', { tok: tA, body: { order: 'c9', patch: {} } })).j.url); payPage(l9);
delete env.CARDCOM_TEST; env.CARDCOM_TERMINAL = '123456'; env.CARDCOM_API_NAME = 'api-name';
x = await hook(l9); assert.equal(doc(P9).payment, undefined);
// 12. a coupon: only for an admin account (by phone), sets the price, used once, the document shows it
sql.prepare("INSERT OR REPLACE INTO meta(k,v) VALUES('admins','[\"0501111111\"]')").run();
sql.prepare("INSERT OR REPLACE INTO meta(k,v) VALUES('coupon:TEST3', ?)").run(JSON.stringify({ price: 3, admins: true }));
{ const PC = await order('k1');
  x = await go('POST', '/api/coupon', { tok: tA, body: { order: 'k1', code: ' test3 ' } }); assert.equal(x.j.valid, true); assert.equal(x.j.total, 3);
  x = await go('POST', '/api/coupon', { tok: tA, body: { order: 'k1', code: 'NOPE1' } }); assert.equal(x.j.valid, false);
  // not an admin: refused, at check and at pay
  const Bp = `clients/${B.uid}/orders/kb`; await put(B.token, Bp, { status: 'draft', pkg: 'classic', extras: [], code: 'LM-KB' });
  sql.prepare('UPDATE docs SET data=json_set(data,\'$.contact\',json(?),\'$.consents\',json(?)) WHERE path=?').run(JSON.stringify({ name: 'x', phone: '0502222222', email: 'b@example.com', verified: { to: '0502222222', via: 'sms', at: 'x' } }), JSON.stringify({ terms_age: { v: true }, third_parties: { v: true }, sensitive: { v: true } }), Bp);
  x = await go('POST', '/api/coupon', { tok: B.token, body: { order: 'kb', code: 'TEST3' } }); assert.equal(x.j.valid, false);
  x = await go('POST', '/api/pay', { tok: B.token, body: { order: 'kb', patch: {}, coupon: 'TEST3' } }); assert.equal(x.status, 409); assert.equal(x.j.error, 'coupon');
  // the admin pays 3 with it
  x = await go('POST', '/api/pay', { tok: tA, body: { order: 'k1', patch: {}, coupon: 'test3' } }); assert.equal(x.status, 200, JSON.stringify(x.j));
  const lk = lpOf(x.j.url); assert.equal(pages[lk].req.Amount, 3); assert.equal(pages[lk].req.Document.Products.length, 1); assert.equal(pages[lk].req.Document.Products[0].TotalLineCost, 3);
  payPage(lk); calls.length = 0; await hook(lk);
  d = doc(PC); assert.equal(d.payment.status, 'paid'); assert.equal(d.payment.amount, 3); assert.equal(d.pricing.total, 3); assert.equal(d.pricing.coupon, 'TEST3'); assert.equal(d.pricing.listTotal, 1390);
  assert.equal(d.txDoc.total, 3); assert.equal(d.txDoc.base + d.txDoc.items.reduce((a, e) => a + e.price, 0), 3);
  assert.equal(calls.filter((c) => c.url.includes('resend')).length, 1);
  assert.ok(JSON.parse(metaV('coupon:TEST3')).usedAt);
  // used: no second time
  await order('k2'); x = await go('POST', '/api/pay', { tok: tA, body: { order: 'k2', patch: {}, coupon: 'TEST3' } }); assert.equal(x.j.error, 'coupon'); }
// 13. the studio's ₪1 check: admins only (with the studio step), nothing on any order
x = await go('POST', '/api/pay/test', { tok: tA }); assert.equal(x.status, 403);
// 14. the sale alert: one SMS and one email to the studio when an order is paid, none on a repeat, none when switched off
{ sql.prepare("INSERT OR REPLACE INTO meta(k,v) VALUES('support_to','owner@example.com')").run();
  sql.prepare("INSERT OR REPLACE INTO meta(k,v) VALUES('admins','[\"0509999999\"]')").run();
  const PA = await order('al1');
  const la = lpOf((await go('POST', '/api/pay', { tok: tA, body: { order: 'al1', patch: {} } })).j.url); payPage(la);
  calls.length = 0; await hook(la);
  const sms = calls.filter((c) => c.url.includes('smscampaign')); assert.equal(sms.length, 1); assert.equal(sms[0].body.mobiles[0].phone_number, '0509999999');
  assert.ok(sms[0].body.details.content.includes('LM-AL1') && sms[0].body.details.content.includes('1,390') && !sms[0].body.details.content.includes('050'));
  const al = calls.filter((c) => c.url.includes('resend') && c.body.to[0] === 'owner@example.com'); assert.equal(al.length, 1);
  assert.ok(al[0].body.subject.includes('LM-AL1') && !al[0].body.html.includes('dana@example.com') && !al[0].body.html.includes('0501111111') && al[0].body.html.includes('דנה') && !al[0].body.html.includes('כהן'));
  calls.length = 0; await hook(la); assert.equal(calls.length, 0); // repeat: nothing
  sql.prepare("INSERT OR REPLACE INTO meta(k,v) VALUES('sale_alert', ?)").run(JSON.stringify({ on: false }));
  await order('al2'); const lb = lpOf((await go('POST', '/api/pay', { tok: tA, body: { order: 'al2', patch: {} } })).j.url); payPage(lb);
  calls.length = 0; await hook(lb); assert.equal(calls.filter((c) => c.url.includes('smscampaign')).length, 0); assert.equal(calls.filter((c) => c.url.includes('resend')).length, 1); // only the customer's deal email
  // settings: admins only
  x = await go('GET', '/api/alert', { tok: tA }); assert.equal(x.status, 403); }
console.log('cardcom-test: all passed');
