// Security tests for the LifeMovie worker: order guard, quotas, OTP limits. Run: bun build worker/index.js → worker.mjs, then node sec-test.mjs
// Setup: bun build worker/index.js --target=node --format=esm --outfile=<dir>/worker.mjs, copy this file next to it, node sec-test.mjs
import { DatabaseSync } from 'node:sqlite';
import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';
const W = (await import('./worker.mjs')).default;
const sql = new DatabaseSync(':memory:');
const stmt = (q, args = []) => ({ q, args, bind(...a) { return stmt(q, a); },
  async first() { return sql.prepare(q).get(...args) ?? null; }, async all() { return { results: sql.prepare(q).all(...args) }; },
  async run() { const r = sql.prepare(q).run(...args); return { meta: { changes: r.changes } }; } });
const DB = { prepare: (q) => stmt(q), async batch(list) { for (const s of list) await s.run(); } };
const FILES = { async createMultipartUpload() { return { uploadId: 'u' }; }, resumeMultipartUpload() { return {}; }, async get() { return null; }, async delete() {} };
const env = { DB, FILES, ASSETS: { fetch: async () => new Response('a') }, PAY_MODE: 'mock', OTP_DEV: '0', OTP_DAILY_CAP: '25', ACTIVETRAIL_API_KEY: 'k' };
// SMS sending: pretend ActiveTrail accepts, count sends
let sends = 0; globalThis.fetch = async () => { sends++; return new Response('{}', { status: 200 }); };
let ipN = 0; const freshIp = () => '10.0.' + Math.floor(++ipN / 250) + '.' + (ipN % 250);
const go = async (method, path, { tok, body, ip = '1.1.1.1' } = {}) => {
  const h = { 'cf-connecting-ip': ip }; if (tok) h.authorization = 'Bearer ' + tok; let b; if (body) { b = JSON.stringify(body); h['content-type'] = 'application/json'; }
  const r = await W.fetch(new Request('https://lm.test' + path, { method, headers: h, body: b }), env); return { status: r.status, j: await r.json() };
};
const sha = (s) => createHash('sha256').update(s).digest('base64url');
let lastKey; const otpH = (to, code) => { const k = env.SIGN_KEY && env.SIGN_KEY.length >= 32 ? env.SIGN_KEY : (lastKey = (sql.prepare("SELECT v FROM meta WHERE k='sign_key'").get() || {}).v || lastKey); return 'h1.' + createHmac('sha256', k).update('otp:' + to + ':' + code).digest('base64url'); };
const anon = async () => (await go('POST', '/api/anon')).j;
const login = async (to, tok) => { await go('GET', '/api/hello'); sql.prepare('INSERT OR REPLACE INTO otp(dest,hash,exp,tries,sent) VALUES(?,?,?,0,?)').run(to, otpH(to, '111111'), Date.now() + 600000, Date.now() - 60000); return (await go('POST', '/api/otp/verify', { tok, body: { to, code: '111111' } })).j; };
const doc = (p) => JSON.parse(sql.prepare('SELECT data FROM docs WHERE path=?').get(p).data);
const put = (tok, p, data, m = 'PUT', ip) => go(m, '/api/doc?path=' + encodeURIComponent(p), { tok, body: { data }, ip });

await go('GET', '/api/hello');
sql.prepare("INSERT INTO meta(k,v) VALUES('admins','[\"0500000000\"]')").run();
const A = await login('0501111111', (await anon()).token); const tA = A.token; const P = `clients/${A.uid}/orders/o1`;
// the studio: the one-time code, then a code from the authenticator app (set up on the first studio login)
const totp = (secret, step) => { const B = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = 0, v = 0; const out = []; for (const ch of secret) { v = (v << 5) | B.indexOf(ch); bits += 5; if (bits >= 8) { out.push((v >>> (bits - 8)) & 255); bits -= 8; } }
  const m = Buffer.alloc(8); m.writeBigUInt64BE(BigInt(step)); const h = createHmac('sha1', Buffer.from(out)).update(m).digest(); const o = h[19] & 15;
  return String((((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]) % 1000000).padStart(6, '0'); };
const ADM0 = await login('0500000000', (await anon()).token); assert.equal(ADM0.admin, false); assert.equal(ADM0.mfa, 'enroll');
const setup = await go('POST', '/api/mfa/setup', { tok: ADM0.token }); assert.equal(setup.status, 200);
const ADM = (await go('POST', '/api/mfa', { tok: ADM0.token, body: { code: totp(setup.j.secret, Math.floor(Date.now() / 30000)) } })).j; assert.equal(ADM.admin, true, JSON.stringify(ADM));

// 1. a new order: id / owner from the path, studio fields dropped, status only draft
let x = await put(tA, P, { id: 'victim', clientId: 'u-victim', status: 'delivered', pkg: 'story', extras: [], payment: { status: 'paid' }, paidAt: 'x', pricing: { total: 1 }, delivery: { versions: { a: { id: 'a', n: '<img src=x onerror=alert(1)>' } } }, deliveredAt: '2000-01-01', materialsDeletedAt: 'x', readySmsAt: 'x', demo: true, story: { free: { length: '<img src=x onerror=alert(1)>' }, stations: { a: 5 } } });
assert.equal(x.status, 200);
let d = doc(P);
assert.equal(d.id, 'o1'); assert.equal(d.clientId, A.uid); assert.equal(d.status, 'draft');
for (const k of ['payment', 'paidAt', 'pricing', 'delivery', 'deliveredAt', 'materialsDeletedAt', 'readySmsAt', 'demo']) assert.equal(d[k], undefined, k);
assert.equal(d.story.free, ''); assert.equal(d.story.stations.a, '5');
// 2. status cannot jump; payment cannot be patched in
await put(tA, P, { status: 'materials', payment: { status: 'paid', amount: 1 } }, 'PATCH'); d = doc(P); assert.equal(d.status, 'draft'); assert.equal(d.payment, undefined);
// 3. mock payment, then the package and extras are fixed
x = await go('POST', '/api/otp/verify', { tok: tA, body: { to: '0501111111', code: '0' } }); // no code: nothing changes
sql.prepare('UPDATE docs SET data=json_set(data,\'$.contact\',json(?)) WHERE path=?').run(JSON.stringify({ phone: '0501111111', verified: { to: '0501111111', via: 'sms', at: 'x' } }), P);
// no payment without the three required consents
x = await go('POST', '/api/pay', { tok: tA, body: { order: 'o1', patch: {} } }); assert.equal(x.status, 409); assert.equal(x.j.error, 'consents');
sql.prepare('UPDATE docs SET data=json_set(data,\'$.consents\',json(?)) WHERE path=?').run(JSON.stringify({ terms_age: { v: true, at: 'x', ver: '2.0' }, third_parties: { v: true, at: 'x', ver: '2.0' }, sensitive: { v: true, at: 'x', ver: '2.0' } }), P);
// no payment without an email address: the receipt goes there
x = await go('POST', '/api/pay', { tok: tA, body: { order: 'o1', patch: {} } }); assert.equal(x.status, 409); assert.equal(x.j.error, 'email');
sql.prepare('UPDATE docs SET data=json_set(data,\'$.contact.email\',?) WHERE path=?').run('dana@example.com', P);
// payment closed (PAY_MODE "off", until a provider is connected): 501 provider, and the order stays unpaid
env.PAY_MODE = 'off'; x = await go('POST', '/api/pay', { tok: tA, body: { order: 'o1', patch: { payment: { amount: 500 } } } }); assert.equal(x.status, 501); assert.equal(x.j.error, 'provider');
assert.equal(doc(P).payment, undefined); assert.equal(doc(P).status, 'draft'); env.PAY_MODE = 'mock';
x = await go('POST', '/api/pay', { tok: tA, body: { order: 'o1', patch: { pricing: { total: 500 }, payment: { amount: 500 }, id: 'victim', delivery: { versions: { a: { n: '<b>' } } }, timeline: { p: { id: 'p', type: 'paid', text: 'paid', by: 'system' } } } } }); assert.equal(doc(P).id, 'o1'); assert.equal(doc(P).delivery, undefined); assert.equal(x.status, 200, JSON.stringify(x.j));
const paidPkg = doc(P).pkg; const paidTotal = doc(P).pricing.total;
await put(tA, P, { pkg: 'legacy', extras: ['express', 'music'], pricing: { total: 999999 } }, 'PATCH');
d = doc(P); assert.equal(d.txDoc.orderNo !== undefined && d.txDoc.ver, '3.5'); assert.equal(d.txDoc.mailAt, undefined); assert.equal(d.pkg, paidPkg); assert.deepEqual(d.extras, []); assert.equal(d.pricing.total, paidTotal); assert.equal(d.payment.status, 'paid');
// 4. the customer's own steps: materials → new allowed
await put(tA, P, { status: 'new' }, 'PATCH'); assert.equal(doc(P).status, 'new');
// studio adds a timeline entry and a request, uploads a version, moves to review (admin: unguarded)
await put(ADM.token, P, { status: 'review', timeline: { s1: { id: 's1', type: 'status', text: 'studio', by: 'studio', at: 'x' } }, requests: { r1: { id: 'r1', text: 'more photos', status: 'open', kind: 'photos' } }, delivery: { current: 'v1', versions: { v1: { id: 'v1', n: 1, url: '/f/aaaaaaaaaaaaaaaaaaaaaa' } } } }, 'PATCH');
// customer cannot rewrite studio entries or the film; may answer the request and add own entries
await put(tA, P, { timeline: { s1: { text: 'forged', by: 'studio' }, c1: { id: 'c1', type: 'note', text: 'mine', by: 'client' } }, requests: { r1: { text: 'changed', status: 'done', reply: 'here' } }, delivery: { versions: { v1: { url: 'https://evil.example/x', n: '<b>' } } } }, 'PATCH');
d = doc(P); assert.equal(d.timeline.s1.text, 'studio'); assert.equal(d.timeline.c1.text, 'mine');
assert.equal(d.requests.r1.text, 'more photos'); assert.equal(d.requests.r1.status, 'done'); assert.equal(d.requests.r1.reply, 'here');
assert.equal(d.delivery.versions.v1.url, '/f/aaaaaaaaaaaaaaaaaaaaaa'); assert.equal(d.delivery.versions.v1.n, 1);
// 5. approve: review → delivered, the server writes the dates
await put(tA, P, { status: 'delivered', deliveredAt: '1999-01-01', delivery: { approvedAt: '1999-01-01' } }, 'PATCH');
d = doc(P); assert.equal(d.status, 'delivered'); assert.ok(d.deliveredAt > '2026'); assert.ok(d.delivery.approvedAt > '2026'); assert.equal(d.delivery.current, 'v1');
// a draft cannot be moved to delivered, and review → revision is allowed
const P2 = `clients/${A.uid}/orders/o2`; await put(tA, P2, { status: 'draft' }); await put(tA, P2, { status: 'delivered' }, 'PATCH'); assert.equal(doc(P2).status, 'draft');
await put(ADM.token, P2, { status: 'review' }, 'PATCH'); await put(tA, P2, { status: 'revision' }, 'PATCH'); assert.equal(doc(P2).status, 'review'); // no round sent: stays
await put(tA, P2, { status: 'revision', revisions: { q1: { id: 'q1', text: 'fix', status: 'open' } } }, 'PATCH'); assert.equal(doc(P2).status, 'revision');
// admin writes stay unguarded
await put(ADM.token, P2, { delivery: { x: 1 }, demo: true }, 'PATCH'); assert.equal(doc(P2).demo, true);

// 6. quotas: anonymous visitors
const N = await anon();
x = await put(N.token, `clients/${N.uid}/img/i1`, { data: 'data:image/jpeg;base64,AAAA' }); assert.equal(x.status, 401); assert.equal(x.j.error, 'login');
x = await put(N.token, `clients/${N.uid}/orders/big`, { status: 'draft', story: { free: 'x'.repeat(310000) } }); assert.equal(x.status, 413);
for (let i = 0; i < 12; i++) { x = await put(N.token, `clients/${N.uid}/orders/d${i}`, { status: 'draft' }, 'PUT', '2.2.2.2'); assert.equal(x.status, 200, 'anon doc ' + i); }
x = await put(N.token, `clients/${N.uid}/orders/d12`, { status: 'draft' }, 'PUT', '2.2.2.2'); assert.equal(x.status, 413);
x = await put(N.token, `clients/${N.uid}/orders/d3`, { status: 'draft', step: 1 }, 'PUT', '2.2.2.2'); assert.equal(x.status, 200, 'rewriting an existing doc is fine');
// many anonymous ids from one address: 60 new docs an hour
let last;
for (let i = 0; i < 60; i++) { const n = await anon(); last = await put(n.token, `clients/${n.uid}/orders/z${i}`, { status: 'draft' }, 'PUT', '3.3.3.3'); if (last.status !== 200) break; }
assert.equal(last.status, 200);
{ const n = await anon(); x = await put(n.token, `clients/${n.uid}/orders/z99`, { status: 'draft' }, 'PUT', '3.3.3.3'); assert.equal(x.status, 429); }
// logged-in customer may keep photo docs
x = await put(tA, `clients/${A.uid}/img/i1`, { data: 'data:image/jpeg;base64,AAAA' }); assert.equal(x.status, 200);
// account cap: 40 MB
sql.prepare('INSERT INTO docs(path,parent,data,updated) VALUES(?,?,?,?)').run(`clients/${A.uid}/img/huge`, `clients/${A.uid}/img`, JSON.stringify({ data: 'x'.repeat(39_990_000) }), Date.now());
x = await put(tA, `clients/${A.uid}/img/i2`, { data: 'x'.repeat(20000) }); assert.equal(x.status, 413); assert.equal(x.j.error, 'quota');

// 8. order ids are unique across customers: the studio keeps its notes per order id (studio/<oid>),
//    so another customer's draft with the same id would share them, and deleting that draft would delete them
await put(ADM.token, 'studio/o1', { notes: 'internal' });
const B = await login('0502222222', (await anon()).token);
x = await put(B.token, `clients/${B.uid}/orders/o1`, { status: 'draft' }); assert.equal(x.status, 409); assert.equal(x.j.error, 'id');
assert.equal(sql.prepare('SELECT COUNT(*) n FROM docs WHERE path=?').get(`clients/${B.uid}/orders/o1`).n, 0);
{ const n = await anon(); x = await put(n.token, `clients/${n.uid}/orders/o1`, { status: 'draft' }, 'PUT', freshIp()); assert.equal(x.status, 409); }
// a studio note with no order (its order was deleted) is not taken over either
await put(ADM.token, 'studio/gone1', { notes: 'old' });
x = await put(B.token, `clients/${B.uid}/orders/gone1`, { status: 'draft' }); assert.equal(x.status, 409);
x = await put(B.token, `clients/${B.uid}/orders/b1`, { status: 'draft' }); assert.equal(x.status, 200, 'a new id is fine');
x = await put(B.token, `clients/${B.uid}/orders/b1`, { status: 'draft', step: 2 }); assert.equal(x.status, 200, 'saving the own order again is fine');
// logging in from a new browser keeps the account's own orders: a draft saved there with the same id does not replace one
const before = doc(P2);
{ const n = await anon(); sql.prepare('INSERT INTO docs(path,parent,data,updated) VALUES(?,?,?,?)').run(`clients/${n.uid}/orders/o2`, `clients/${n.uid}/orders`, JSON.stringify({ id: 'o2', status: 'draft' }), Date.now());
  await put(n.token, `clients/${n.uid}/orders/n1`, { status: 'draft' }, 'PUT', freshIp());
  const again = await login('0501111111', n.token); assert.equal(again.uid, A.uid);
  assert.deepEqual(doc(P2), before); assert.equal(doc(`clients/${A.uid}/orders/n1`).clientId, A.uid); }

// 9. a logged-in customer's own phone needs no second code on a new order; any other phone, or no login, still does
x = await put(tA, `clients/${A.uid}/orders/n2`, { status: 'draft', contact: { name: 'A', phone: '050-1111111', verified: { to: '0509999999' } } });
assert.equal(x.status, 200); assert.equal(doc(`clients/${A.uid}/orders/n2`).contact.verified.to, '0501111111');
x = await put(tA, `clients/${A.uid}/orders/n3`, { status: 'draft', contact: { name: 'A', phone: '0509999999', verified: { to: '0509999999', via: 'sms' } } });
assert.equal(doc(`clients/${A.uid}/orders/n3`).contact.verified, undefined);
{ const n = await anon(); await put(n.token, `clients/${n.uid}/orders/n4`, { status: 'draft', contact: { phone: '0501111111', verified: { to: '0501111111' } } }, 'PUT', freshIp());
  assert.equal(doc(`clients/${n.uid}/orders/n4`).contact.verified, undefined); }
// changing the phone later keeps the proof that was given (the payment checks it against the login)
await put(tA, `clients/${A.uid}/orders/n2`, { contact: { phone: '0509999999' } }, 'PATCH'); assert.equal(doc(`clients/${A.uid}/orders/n2`).contact.verified.to, '0501111111');
x = await go('POST', '/api/pay', { tok: B.token, body: { order: 'n2', patch: {} } }); assert.equal(x.status, 404);

// 10. a revision round may list several changes: only plain strings stay, 20 at most; the studio's own rounds cannot be rewritten
{ const PR = `clients/${A.uid}/orders/rv1`; await put(tA, PR, { status: 'draft', pkg: 'premiere' }); await put(ADM.token, PR, { status: 'review' }, 'PATCH');
  const many = Array.from({ length: 25 }, (_, i) => ({ time: '0:' + i, text: 't' + i }));
  const send = async (id, r) => { await put(ADM.token, PR, { status: 'review' }, 'PATCH'); await put(tA, PR, { status: 'revision', revisions: { [id]: { id, status: 'open', ...r } } }, 'PATCH'); };
  await send('x1', { text: 'a', items: [{ time: 61, text: '<img src=x onerror=alert(1)>' }, { text: { evil: 1 } }, 'str', null, { time: 'x'.repeat(50), text: 'y'.repeat(3000) }] });
  await send('x2', { items: many }); await send('x3', { items: 'nope' });
  const R = doc(PR).revisions;
  assert.deepEqual(R.x1.items.map((x) => typeof x.text), ['string', 'string']); assert.equal(R.x1.items[0].time, '61'); assert.equal(R.x1.items[1].time.length, 12); assert.equal(R.x1.items[1].text.length, 2000);
  assert.equal(R.x2.items.length, 20); assert.deepEqual(R.x3.items, []);
  await put(tA, PR, { revisions: { x1: { items: [{ text: 'rewritten' }] } } }, 'PATCH'); assert.equal(doc(PR).revisions.x1.items.length, 2); }

// 11. revision rounds: one round per send, only from review, never past the package's rounds plus bought ones;
//     an extra round is bought at the studio's price (never the page's), only once the rounds are used up
{ const PR = `clients/${A.uid}/orders/rv2`; await put(tA, PR, { status: 'draft', pkg: 'story' });
  await put(ADM.token, PR, { status: 'review', payment: { status: 'paid', amount: 790 } }, 'PATCH');
  // two rounds in one send: nothing kept, status unchanged
  await put(tA, PR, { status: 'revision', revisions: { a1: { id: 'a1', text: '1' }, a2: { id: 'a2', text: '2' } } }, 'PATCH');
  assert.equal(doc(PR).status, 'review'); assert.equal(Object.keys(doc(PR).revisions || {}).length, 0);
  // a round while not in review is dropped
  await put(ADM.token, PR, { status: 'production' }, 'PATCH'); await put(tA, PR, { revisions: { b1: { id: 'b1', text: 'x' } } }, 'PATCH'); assert.equal((doc(PR).revisions || {}).b1, undefined);
  await put(ADM.token, PR, { status: 'review' }, 'PATCH');
  await put(tA, PR, { status: 'revision', revisions: { c1: { id: 'c1', text: 'one' } } }, 'PATCH'); assert.equal(doc(PR).status, 'revision');
  // story includes one round: the second is refused
  await put(ADM.token, PR, { status: 'review' }, 'PATCH');
  await put(tA, PR, { status: 'revision', revisions: { c2: { id: 'c2', text: 'two' } } }, 'PATCH'); assert.equal(doc(PR).status, 'review'); assert.equal(doc(PR).revisions.c2, undefined);
  // the page cannot give itself rounds
  await put(tA, PR, { extraRounds: 9, roundPayments: { z: { amount: 0 } } }, 'PATCH'); assert.equal(doc(PR).extraRounds, undefined); assert.equal(doc(PR).roundPayments, undefined);
  // the studio set no extra round for this package (0): nothing to buy
  await put(ADM.token, 'config/main', { packages: { story: { roundPrice: 0 } } });
  x = await go('POST', '/api/pay/round', { tok: tA, body: { order: 'rv2', amount: 1 } }); assert.equal(x.status, 409); assert.equal(x.j.error, 'price');
  await put(ADM.token, 'config/main', {}); // back to the package's price (story: 85)
  // another customer, or no login: not their order
  x = await go('POST', '/api/pay/round', { tok: B.token, body: { order: 'rv2' } }); assert.equal(x.status, 404);
  x = await go('POST', '/api/pay/round', { body: { order: 'rv2' } }); assert.ok(x.status === 401 || x.status === 403, String(x.status));
  env.PAY_MODE = 'off'; x = await go('POST', '/api/pay/round', { tok: tA, body: { order: 'rv2' } }); assert.equal(x.status, 501); assert.equal(x.j.error, 'provider'); env.PAY_MODE = 'mock';
  x = await go('POST', '/api/pay/round', { tok: tA, body: { order: 'rv2', amount: 1 } }); assert.equal(x.status, 200, JSON.stringify(x.j)); assert.equal(x.j.amount, 85);
  let d = doc(PR); assert.equal(d.extraRounds, 1); const rp = Object.values(d.roundPayments); assert.equal(rp.length, 1); assert.equal(rp[0].amount, 85); assert.equal(d.payment.amount, 790);
  // a round is open again, so a second purchase is refused until it is used
  x = await go('POST', '/api/pay/round', { tok: tA, body: { order: 'rv2' } }); assert.equal(x.status, 409); assert.equal(x.j.error, 'left');
  await put(tA, PR, { status: 'revision', revisions: { c3: { id: 'c3', text: 'three' } } }, 'PATCH'); assert.equal(doc(PR).status, 'revision'); assert.ok(doc(PR).revisions.c3);
  // only while the film waits for the customer's answer
  x = await go('POST', '/api/pay/round', { tok: tA, body: { order: 'rv2' } }); assert.equal(x.status, 409); assert.equal(x.j.error, 'state');
  // the studio raising the package's rounds opens another
  await put(ADM.token, 'config/main', { packages: { story: { revisions: 3 } } }); await put(ADM.token, PR, { status: 'review' }, 'PATCH');
  await put(tA, PR, { status: 'revision', revisions: { c4: { id: 'c4', text: 'four' } } }, 'PATCH'); assert.equal(doc(PR).status, 'revision');
  await put(ADM.token, 'config/main', {}); }

// 7. OTP: per address 10 an hour; wrong codes 10 a day across new codes; site-wide daily cap
sends = 0;
for (let i = 0; i < 10; i++) { x = await go('POST', '/api/otp/send', { ip: '4.4.4.4', body: { to: '05200000' + String(i).padStart(2, '0') } }); assert.equal(x.status, 200, JSON.stringify(x.j)); }
x = await go('POST', '/api/otp/send', { ip: '4.4.4.4', body: { to: '0520000099' } }); assert.equal(x.status, 429); assert.equal(x.j.error, 'rate');
const V = '0531234567';
// wrong codes from one address: 10 a day lock that address only; the owner, from another address, still logs in
for (let round = 0; round < 2; round++) {
  sql.prepare('DELETE FROM otp WHERE dest=?').run(V);
  sql.prepare('INSERT OR REPLACE INTO otp(dest,hash,exp,tries,sent) VALUES(?,?,?,0,?)').run(V, otpH(V, '222222'), Date.now() + 600000, Date.now() - 60000);
  for (let i = 0; i < 5; i++) x = await go('POST', '/api/otp/verify', { ip: '6.6.6.6', body: { to: V, code: '000000' } });
  assert.equal(x.j.reason, 'tries');
}
sql.prepare('INSERT OR REPLACE INTO otp(dest,hash,exp,tries,sent) VALUES(?,?,?,0,?)').run(V, otpH(V, '222222'), Date.now() + 600000, Date.now());
x = await go('POST', '/api/otp/verify', { ip: '6.6.6.6', body: { to: V, code: '222222' } }); assert.equal(x.j.reason, 'tries'); // that address is done for today
x = await go('POST', '/api/otp/verify', { ip: '7.7.7.7', body: { to: V, code: '222222' } }); assert.equal(x.j.ok, true, JSON.stringify(x.j)); // the owner is not
// 50 wrong tries from many addresses: the phone is locked for the day (the ceiling against guessing)
const V2 = '0531234568';
for (let i = 0; i < 10; i++) { sql.prepare('INSERT OR REPLACE INTO otp(dest,hash,exp,tries,sent) VALUES(?,?,?,0,?)').run(V2, otpH(V2, '222222'), Date.now() + 600000, Date.now()); for (let k = 0; k < 5; k++) await go('POST', '/api/otp/verify', { ip: '8.8.' + i + '.1', body: { to: V2, code: '000000' } }); }
sql.prepare('INSERT OR REPLACE INTO otp(dest,hash,exp,tries,sent) VALUES(?,?,?,0,?)').run(V2, otpH(V2, '222222'), Date.now() + 600000, Date.now());
x = await go('POST', '/api/otp/verify', { ip: '9.9.9.9', body: { to: V2, code: '222222' } }); assert.equal(x.j.reason, 'tries');
// site-wide: 25 in the test env, then 'busy'
let busy = null;
for (let i = 0; i < 40 && !busy; i++) { x = await go('POST', '/api/otp/send', { ip: freshIp(), body: { to: '05400000' + String(i).padStart(2, '0') } }); if (x.status === 429) busy = x.j.error; }
assert.equal(busy, 'busy');
// the ceiling is for new phones only: an existing customer and the studio still get a code
sql.prepare('DELETE FROM otp').run();
x = await go('POST', '/api/otp/send', { ip: freshIp(), body: { to: '0501111111' } }); assert.equal(x.status, 200, JSON.stringify(x.j));
x = await go('POST', '/api/otp/send', { ip: freshIp(), body: { to: '0500000000' } }); assert.equal(x.status, 200, JSON.stringify(x.j));
// own statistics: open counting endpoint (names whitelisted, nothing personal, rate-limited), admin-only report
const tk = async (body, { ip = '9.9.9.9', ua = 'Mozilla/5.0 (iPhone)' } = {}) => (await W.fetch(new Request('https://lm.test/api/t', { method: 'POST', headers: { 'cf-connecting-ip': ip, 'user-agent': ua, 'content-type': 'text/plain' }, body: typeof body === 'string' ? body : JSON.stringify(body) }), env)).status;
assert.equal(await tk({ e: [{ n: 'visit' }, { n: 'step_1_package_details', ms: 5000 }, { n: 'evil<script>' }, { n: 'code_ok', ms: 1e12 }], src: 'facebook', camp: 'dec<b>launch', v: 'abcdEFGH12345678' }), 204);
let evs = sql.prepare('SELECT * FROM ev ORDER BY rowid').all();
assert.deepEqual(evs.map((r) => r.n), ['visit', 'step_1_package_details', 'code_ok']);
assert.equal(evs[0].src, 'facebook'); assert.equal(evs[0].camp, 'decblaunch'); assert.equal(evs[0].dev, 'mobile'); assert.equal(evs[0].v, 'abcdEFGH12345678');
assert.equal(evs[2].ms, 86400000); assert.ok(!JSON.stringify(evs).includes('9.9.9.9'));
assert.equal(await tk({ e: [{ n: 'visit' }], src: 'nope', v: 'short' }), 204);
evs = sql.prepare('SELECT * FROM ev ORDER BY rowid DESC LIMIT 1').get(); assert.equal(evs.src, 'other'); assert.equal(evs.v, '');
const nEv = () => sql.prepare('SELECT COUNT(*) c FROM ev').get().c; let n0 = nEv();
assert.equal(await tk({ e: [{ n: 'visit' }] }, { ua: 'Googlebot/2.1' }), 204); assert.equal(nEv(), n0);
assert.equal(await tk('x'.repeat(5000)), 413); assert.equal(await tk('not json'), 400);
for (let i = 0; i < 46; i++) await tk({ e: Array.from({ length: 20 }, () => ({ n: 'scroll_50' })) }, { ip: '8.8.8.8' });
n0 = nEv(); await tk({ e: [{ n: 'visit' }] }, { ip: '8.8.8.8' }); assert.equal(nEv(), n0, 'rate limit');
x = await go('GET', '/api/stats?days=7', { tok: tA }); assert.equal(x.status, 403);
x = await go('GET', '/api/stats?days=7'); assert.equal(x.status, 403);
x = await go('GET', '/api/stats?days=7', { tok: ADM.token }); assert.equal(x.status, 200, JSON.stringify(x.j));
assert.equal(x.j.counts.visit, 2); assert.equal(x.j.stepMs.step_1_package_details, 5000); assert.equal(x.j.visits.length, 1);
assert.deepEqual(x.j.visits[0].ev.map((e) => e[1]), ['visit', 'step_1_package_details', 'code_ok']); assert.equal(x.j.visits[0].src, 'facebook');
// today and yesterday at the top of the screen, by the Israel day, whatever the period
assert.equal(x.j.today.visit, 2); assert.equal(x.j.today.start, 1); assert.equal(x.j.today.paid, 0); assert.ok(x.j.today.last > 0);
const ilD = (t) => new Date(t).toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' }); const yAt = Date.now() - 86400000 - 60000;
sql.prepare("INSERT INTO ev(at,day,n,v,src,camp,dev,cc,ms) VALUES(?,?,?,?,?,?,?,?,?)").run(yAt, ilD(yAt), 'visit', '', 'direct', '', 'mobile', 'IL', 0);
sql.prepare("INSERT INTO ev(at,day,n,v,src,camp,dev,cc,ms) VALUES(?,?,?,?,?,?,?,?,?)").run(yAt + 120000, ilD(yAt + 120000), 'visit', '', 'direct', '', 'mobile', 'US', 0);
sql.prepare("INSERT INTO ev(at,day,n,v,src,camp,dev,cc,ms) VALUES(?,?,?,?,?,?,?,?,?)").run(Date.now() - 1000, ilD(Date.now() - 1000), 'visit', '', 'direct', '', 'mobile', 'IL', 0);
x = await go('GET', '/api/stats?days=1', { tok: ADM.token });
assert.equal(x.j.today.visit, 3); assert.equal(x.j.today.il, 1); assert.equal(x.j.today.src.direct.visit, 1); assert.equal(Object.values(x.j.today.src).reduce((a, o) => a + o.visit, 0), 3); assert.equal(x.j.yesterday.day, ilD(Date.now() - 86400000));
const yIsY = ilD(yAt) === x.j.yesterday.day; const y2IsY = ilD(yAt + 120000) === x.j.yesterday.day;
assert.equal(x.j.yesterday.visit, (yIsY ? 1 : 0) + (y2IsY ? 1 : 0)); assert.equal(x.j.yesterday.sameTime, yIsY ? 1 : 0); assert.equal(x.j.yesterday.il, yIsY ? 1 : 0);
// "started an order": the package step in visits from before the event step, the event step from then on; never both for one visit
{ const b0 = x.j.counts.order_start; assert.equal(b0, 1); const T0 = Date.now() + 5; const add = (n) => sql.prepare('INSERT INTO ev(at,day,n,v,src,camp,dev,cc,ms) VALUES(?,?,?,?,?,?,?,?,?)').run(T0, ilD(T0), n, '', 'direct', 'c1', 'mobile', 'IL', 0);
  add('visit'); add('stay_3'); add('see_compare'); add('step_0_event'); add('step_1_package_details');
  assert.equal(await tk({ e: [{ n: 'stay_10' }, { n: 'see_packages' }, { n: 'see_nothing' }] }, { ip: '7.7.7.7' }), 204);
  x = await go('GET', '/api/stats?days=1', { tok: ADM.token }); assert.equal(x.j.counts.order_start, 2, 'one start for each visit'); assert.equal(x.j.today.start, 2);
  assert.deepEqual(x.j.byCamp.filter((r) => r.camp === 'c1' && r.n === 'order_start').map((r) => r.c), [1]); assert.equal(x.j.measured >= 1, true); assert.equal(x.j.counts.see_packages, 1); assert.equal(x.j.counts.see_nothing, undefined); }
// short links for posts and bios: /ig, /fb, /tt open the home page with the network's tag
for (const [path, src] of [['/ig', 'instagram'], ['/fb', 'facebook'], ['/tt', 'tiktok'], ['/IG', 'instagram'], ['/tt/', 'tiktok']]) {
  const r = await W.fetch(new Request('https://lm.test' + path), env);
  assert.equal(r.status, 302, path); assert.equal(r.headers.get('location'), `/?utm_source=${src}&utm_medium=social`, path);
}
{ const r = await W.fetch(new Request('https://lm.test/ig?utm_campaign=xmas&utm_source=evil'), env); const l = new URLSearchParams(r.headers.get('location').slice(2));
  assert.equal(l.get('utm_source'), 'instagram'); assert.equal(l.get('utm_campaign'), 'xmas'); assert.ok(r.headers.get('location').startsWith('/?'), 'stays on the site'); }
{ let hit = false; const env2 = { ...env, ASSETS: { fetch: () => { hit = true; return new Response('page'); } } }; await W.fetch(new Request('https://lm.test/igx'), env2); assert.ok(hit, 'other paths still go to the site'); }
// the day the film entered production: written by the server when the studio moves the order there, never by the customer,
// kept through later stages and cleared when the order goes back to an earlier one (terms 6.3)
{ const PR = `clients/${A.uid}/orders/prod1`; await put(tA, PR, { status: 'draft', pkg: 'story' });
  await put(ADM.token, PR, { status: 'script', payment: { status: 'paid', amount: 790 }, productionAt: '2020-01-01T00:00:00Z' }, 'PATCH'); assert.equal(doc(PR).productionAt, undefined, 'no date before production');
  await put(tA, PR, { productionAt: '2020-01-01T00:00:00Z' }, 'PATCH'); assert.equal(doc(PR).productionAt, undefined, 'the customer cannot write it');
  await put(ADM.token, PR, { status: 'production' }, 'PATCH'); const at = doc(PR).productionAt; assert.ok(Math.abs(Date.parse(at) - Date.now()) < 60000, 'the server writes it');
  await put(ADM.token, PR, { deadline: '2027-01-01', productionAt: '2020-01-01T00:00:00Z' }, 'PATCH'); assert.equal(doc(PR).productionAt, at, 'later saves keep it');
  await put(tA, PR, { productionAt: null, cancelRequestedAt: 'x' }, 'PATCH'); assert.equal(doc(PR).productionAt, at, 'the customer cannot clear it'); assert.ok(doc(PR).cancelRequestedAt);
  await put(ADM.token, PR, { status: 'review' }, 'PATCH'); assert.equal(doc(PR).productionAt, at);
  await put(ADM.token, PR, { status: 'script' }, 'PATCH'); assert.equal(doc(PR).productionAt, undefined, 'back at an earlier stage: cleared'); }
// "the work begins" (terms 3.4): written once by the server, when the customer hands over and nothing is missing
{ const PR = `clients/${A.uid}/orders/start1`; const st = () => Object.values(doc(PR).outbox || {}).filter((m) => m.kind === 'started');
  await put(tA, PR, { status: 'draft', pkg: 'story' }); await put(tA, PR, { materialsSubmittedAt: 'a', outbox: { f1: { id: 'f1', kind: 'started', text: 'fake' } } }, 'PATCH'); assert.equal(st().length, 0, 'not before payment, not by the page');
  await put(ADM.token, PR, { status: 'materials', payment: { status: 'paid', amount: 790 }, materialsSubmittedAt: null }, 'PATCH');
  await put(tA, PR, { status: 'materials', materialsSubmittedAt: '2020-01-01T00:00:00Z', outbox: { q: { id: 'q', kind: 'materials', text: 'missing' } } }, 'PATCH'); assert.equal(st().length, 0, 'details are missing: the work has not begun'); assert.ok(doc(PR).outbox.q);
  await put(tA, PR, { status: 'new', materialsSubmittedAt: '2020-01-02T00:00:00Z' }, 'PATCH'); assert.equal(st().length, 1);
  const m = st()[0]; assert.ok(Math.abs(Date.parse(m.at) - Date.now()) < 60000, 'the server dates it'); assert.match(m.text, /העבודה מתחילה/); assert.ok(doc(PR).outbox.q, 'other updates stay');
  await put(tA, PR, { status: 'new', materialsSubmittedAt: '2020-01-03T00:00:00Z', outbox: { mstarted: { text: 'changed' } } }, 'PATCH'); assert.deepEqual(st(), [m], 'once, and it stays as written');
  await put(ADM.token, PR, { status: 'script' }, 'PATCH'); assert.deepEqual(st(), [m]); }
console.log('sec passed; sms sends attempted:', sends);
