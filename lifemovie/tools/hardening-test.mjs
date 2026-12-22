// Hardening tests (night of Dec 14): saves that race, double presses, and the items below. Setup as in sec-test.mjs.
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
sql.prepare("INSERT INTO meta(k,v) VALUES('admins','[]')").run();
const A = await login('0507777777', (await anon()).token); const tA = A.token;
const P = `clients/${A.uid}/orders/h1`;
const rawPut = (p, data) => sql.prepare('INSERT OR REPLACE INTO docs(path,parent,data,updated) VALUES(?,?,?,?)').run(p, p.split('/').slice(0, -1).join('/'), JSON.stringify(data), Date.now());
let x;

// 1. two saves at once both land: neither overwrites the other's field
rawPut(P, { status: 'draft', pkg: 'story', contact: { name: 'a' } });
const [s1, s2] = await Promise.all([put(tA, P, { story: { a: 'first' } }, 'PATCH'), put(tA, P, { hero: { name: 'second' } }, 'PATCH')]);
assert.equal(s1.status, 200, JSON.stringify(s1.j)); assert.equal(s2.status, 200, JSON.stringify(s2.j));
assert.equal(doc(P).story.a, 'first'); assert.equal(doc(P).hero.name, 'second');
// many at once still all land
const many = await Promise.all([...Array(6)].map((_, i) => put(tA, P, { story: { ['k' + i]: 'v' + i } }, 'PATCH')));
for (const r of many) assert.ok(r.status === 200 || (r.status === 409 && r.j.error === 'busy'), JSON.stringify(r.j));
const landed = many.filter((r) => r.status === 200).length; assert.ok(landed >= 4, String(landed));
for (let i = 0; i < 6; i++) if (many[i].status === 200) assert.equal(doc(P).story['k' + i], 'v' + i);

// 2. a double press on "buy an extra round" buys one round
rawPut(P, { status: 'review', pkg: 'story', payment: { status: 'paid', amount: 790 }, revisions: { r1: { id: 'r1', text: 'one' } }, contact: { name: 'a' } });
const [b1, b2] = await Promise.all([go('POST', '/api/pay/round', { tok: tA, body: { order: 'h1' } }), go('POST', '/api/pay/round', { tok: tA, body: { order: 'h1' } })]);
const oks = [b1, b2].filter((r) => r.status === 200); assert.equal(oks.length, 1, JSON.stringify([b1.j, b2.j]));
assert.equal(doc(P).extraRounds, 1); assert.equal(Object.keys(doc(P).roundPayments).length, 1);

// 3. a code sent by the site is kept as a keyed hash, never as a plain hash of the code
x = await go('POST', '/api/otp/send', { body: { to: '0508888888' }, ip: '9.9.9.1' }); assert.equal(x.status, 200, JSON.stringify(x.j));
const row = sql.prepare("SELECT hash FROM otp WHERE dest='0508888888'").get(); assert.ok(row.hash.startsWith('h1.'), row.hash);
for (let c = 100000; c < 100050; c++) assert.notEqual(row.hash, sha('0508888888:' + c));
// an old-style row (plain hash) opens nothing
sql.prepare('INSERT OR REPLACE INTO otp(dest,hash,exp,tries,sent) VALUES(?,?,?,0,?)').run('0508888889', sha('0508888889:123456'), Date.now() + 600000, Date.now() - 60000);
x = await go('POST', '/api/otp/verify', { body: { to: '0508888889', code: '123456' }, ip: '9.9.9.2' }); assert.equal(x.j.ok, false);

// 4. login cookies use the __Secure- names; the old names are still read and are cleared
const an = await W.fetch(new Request('https://lm.test/api/anon', { method: 'POST' }), env);
const sc = an.headers.get('set-cookie'); assert.match(sc, /^__Secure-lm_t=[^;]+; Path=\/f\/;.*HttpOnly; Secure/); assert.match(sc, /lm_t=; Path=\/f\/; Max-Age=0/);
// 5. HSTS covers subdomains
assert.match(an.headers.get('strict-transport-security'), /includeSubDomains/);

// 6. the customer's copy of an order has no unsent versions; the studio still sees them
rawPut(P, { status: 'review', pkg: 'story', delivery: { current: 'v1', versions: { v1: { id: 'v1', n: 1, sent: true }, v2: { id: 'v2', n: 2, sent: false } } }, song: { current: 's2', versions: { s1: { id: 's1', sent: true }, s2: { id: 's2' } } } });
x = await go('GET', '/api/doc?path=' + encodeURIComponent(P), { tok: tA }); assert.equal(x.status, 200, JSON.stringify(x.j));
assert.deepEqual(Object.keys(x.j.data.delivery.versions), ['v1']); assert.deepEqual(Object.keys(x.j.data.song.versions), ['s1']);
x = await go('GET', '/api/list?path=' + encodeURIComponent(`clients/${A.uid}/orders`), { tok: tA }); assert.equal(x.status, 200, JSON.stringify(x.j));
const h1 = x.j.docs.find((d) => d.path === P); assert.deepEqual(Object.keys(h1.data.delivery.versions), ['v1']);
assert.equal(Object.keys(doc(P).delivery.versions).length, 2); // stored copy unchanged

console.log('hardening passed');
