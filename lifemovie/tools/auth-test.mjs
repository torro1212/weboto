// Login and studio tests: two-step studio login, studio session length, trusted device, signing-key move, lockouts, SMS ceiling, lean answers.
// Setup: bun build worker/index.js --target=node --format=esm --outfile=<dir>/worker.mjs, copy this file next to it, node auth-test.mjs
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
let shift = 0; const realNow = Date.now; Date.now = () => realNow() + shift;
const logs = []; const realLog = console.log; console.log = (...a) => { logs.push(a.join(' ')); };
const totp = (secret, step) => { const B = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = 0, v = 0; const out = []; for (const ch of secret) { v = (v << 5) | B.indexOf(ch); bits += 5; if (bits >= 8) { out.push((v >>> (bits - 8)) & 255); bits -= 8; } }
  const m = Buffer.alloc(8); m.writeBigUInt64BE(BigInt(step)); const h = createHmac('sha1', Buffer.from(out)).update(m).digest(); const o = h[19] & 15;
  return String((((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]) % 1000000).padStart(6, '0'); };
const step = () => Math.floor(Date.now() / 30000);
const me = async (tok) => (await go('GET', '/api/me', { tok })).j;

// lean start answer
const hello = (await go('GET', '/api/hello')).j; assert.deepEqual(Object.keys(hello).sort(), ['app', 'files', 'now', 'ok']);
sql.prepare("INSERT INTO meta(k,v) VALUES('admins','[\"0500000000\"]')").run();

// 1. studio: the SMS code alone does not open it
const A0 = await login('0500000000', (await anon()).token); assert.equal(A0.admin, false); assert.equal(A0.mfa, 'enroll');
assert.equal((await me(A0.token)).admin, false);
let x = await go('POST', '/api/mfa', { tok: A0.token, body: { code: '123456' } }); assert.equal(x.j.ok, false); // nothing set up yet
const S = (await go('POST', '/api/mfa/setup', { tok: A0.token })).j; assert.match(S.secret, /^[A-Z2-7]{32}$/); assert.ok(S.uri.startsWith('otpauth://totp/'));
x = await go('POST', '/api/mfa', { tok: A0.token, body: { code: String((Number(totp(S.secret, step())) + 1) % 1000000).padStart(6, '0') } }); assert.equal(x.j.ok, false); assert.equal(x.j.reason, 'wrong');
const code1 = totp(S.secret, step());
const A1 = (await go('POST', '/api/mfa', { tok: A0.token, body: { code: code1 } })).j; assert.equal(A1.admin, true, JSON.stringify(A1));
assert.equal((await me(A1.token)).admin, true);
x = await go('POST', '/api/mfa', { tok: A0.token, body: { code: code1 } }); assert.equal(x.j.ok, false); // the same code cannot be used twice
assert.equal((await go('POST', '/api/mfa/setup', { tok: A0.token })).status, 409); // an app already set up cannot be replaced from a login
// a customer cannot use the studio steps
const C = await login('0501111111', (await anon()).token); assert.equal(C.mfa, undefined);
assert.equal((await go('POST', '/api/mfa/setup', { tok: C.token })).status, 403);
// tries are limited: 5 wrong codes, then even the right code waits
const A2 = await login('0500000000', (await anon()).token); assert.equal(A2.mfa, 'need');
for (let i = 0; i < 5; i++) await go('POST', '/api/mfa', { tok: A2.token, body: { code: '000000' } });
shift += 31000; x = await go('POST', '/api/mfa', { tok: A2.token, body: { code: totp(S.secret, step()) } }); assert.equal(x.j.ok, false); assert.equal(x.j.reason, 'tries');
shift += 16 * 60000;
// 2. the second step must follow the SMS code within 15 minutes
assert.equal((await me(A2.token)).mfa, 'login');
assert.equal((await go('POST', '/api/mfa', { tok: A2.token, body: { code: totp(S.secret, step()) } })).status, 403);
// 3. the studio closes after 12 hours, the customer login stays
assert.equal((await me(A1.token)).admin, true);
shift += 12 * 3600000;
const m1 = await me(A1.token); assert.equal(m1.admin, false); assert.equal(m1.mfa, 'login');
assert.equal((await me(C.token)).uid, C.uid);

// 4. signing key moves to the SIGN_KEY secret: old customer logins keep working and are renewed, old studio logins do not open the studio
shift += 3600000; // time only moves forward: a used authenticator step stays used
const C2 = await login('0502222222', (await anon()).token);
const A3 = await login('0500000000', (await anon()).token); shift += 31000;
const A4 = (await go('POST', '/api/mfa', { tok: A3.token, body: { code: totp(S.secret, step()) } })).j; assert.equal(A4.admin, true);
env.SIGN_KEY = 'short'; assert.equal((await me(C2.token)).uid, C2.uid); // a key under 32 characters is ignored
env.SIGN_KEY = 'k'.repeat(16) + 'x'.repeat(24);
const r1 = await me(C2.token); assert.equal(r1.uid, C2.uid); assert.ok(r1.token, 'renewed with the new key');
const r2 = await me(r1.token); assert.equal(r2.uid, C2.uid); assert.equal(r2.token, undefined);
assert.equal((await me(A4.token)).admin, false); // a studio login signed with the old key does not open the studio
x = await go('POST', '/api/mfa', { tok: A4.token, body: { code: totp(S.secret, step()) } }); assert.equal(x.status, 403);
const forged = r1.token.split('.')[0] + '.' + createHmac('sha256', 'wrong').update(r1.token.split('.')[0]).digest('base64url');
assert.ok(!(await me(forged)).uid);
shift = Date.parse('2027-03-02T00:00:00Z') - realNow();
assert.ok(!(await me(C2.token)).uid); // after the cut-off the old key opens nothing
assert.equal((await me(r1.token)).uid, C2.uid);
let job; await W.scheduled({ cron: '17 3 * * *' }, env, { waitUntil(x) { job = x; } }); await job;
assert.equal(sql.prepare("SELECT COUNT(*) n FROM meta WHERE k='sign_key'").get().n, 0); // the old key is deleted
shift = 0; delete env.SIGN_KEY;

// 5. an object key cannot change shared behaviour
const C3 = await login('0503333333', (await anon()).token);
await go('PUT', '/api/doc?path=' + encodeURIComponent(`clients/${C3.uid}/orders/p1`), { tok: C3.token, body: JSON.parse('{"data":{"__proto__":{"polluted":1},"story":{"constructor":{"prototype":{"polluted":2}}}}}') });
assert.equal(({}).polluted, undefined);

// 5b. setup keeps one key: a reload gives the same key; a key made before the fix (no v:2) is never used
sql.prepare("UPDATE meta SET v='[\"0500000000\",\"0504444444\"]' WHERE k='admins'").run();
const OLD = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
sql.prepare("INSERT INTO meta(k,v) VALUES(?,?)").run('totp_pending:0504444444', JSON.stringify({ s: OLD, at: Date.now() }));
const E0 = await login('0504444444', (await anon()).token); assert.equal(E0.mfa, 'enroll');
x = await go('POST', '/api/mfa', { tok: E0.token, body: { code: totp(OLD, step()) } }); assert.equal(x.j.ok, false); assert.equal(x.j.reason, 'setup'); // the old key opens nothing
const K1 = (await go('POST', '/api/mfa/setup', { tok: E0.token })).j; assert.notEqual(K1.secret, OLD);
const K2 = (await go('POST', '/api/mfa/setup', { tok: E0.token })).j; assert.equal(K2.secret, K1.secret); // reload: same key
assert.equal(K2.uri, K1.uri);
shift += 31000;
const E1 = (await go('POST', '/api/mfa', { tok: E0.token, body: { code: totp(K1.secret, step()) } })).j; assert.equal(E1.admin, true, JSON.stringify(E1));
assert.equal(sql.prepare("SELECT v FROM meta WHERE k='totp:0504444444'").get().v, K1.secret);
assert.equal(sql.prepare("SELECT COUNT(*) n FROM meta WHERE k='totp_pending:0504444444'").get().n, 0);
// a pending key older than 30 minutes is replaced by a new one
sql.prepare("INSERT INTO meta(k,v) VALUES(?,?)").run('totp_pending:0505555555', JSON.stringify({ v: 2, s: OLD, at: Date.now() - 31 * 60000 }));
sql.prepare("UPDATE meta SET v='[\"0500000000\",\"0504444444\",\"0505555555\"]' WHERE k='admins'").run();
const F0 = await login('0505555555', (await anon()).token);
assert.notEqual((await go('POST', '/api/mfa/setup', { tok: F0.token })).j.secret, OLD);

// 6. security log lines carry no phone number
// 7. trusted device: after the studio's 12 hours, the app's code alone reopens it for 30 days after the one-time code
shift += 3600000;
sql.prepare("UPDATE meta SET v='[\"0500000000\",\"0504444444\",\"0506666666\"]' WHERE k='admins'").run();
const T0 = await login('0506666666', (await anon()).token); assert.equal(T0.mfa, 'enroll');
const TS = (await go('POST', '/api/mfa/setup', { tok: T0.token })).j; shift += 31000;
const T1 = (await go('POST', '/api/mfa', { tok: T0.token, body: { code: totp(TS.secret, step()) } })).j; assert.equal(T1.admin, true);
shift += 13 * 3600000;
const t1 = await me(T1.token); assert.equal(t1.admin, false); assert.equal(t1.mfa, 'need'); // no new SMS asked on this device
const sendsBefore = sends;
const T2 = (await go('POST', '/api/mfa', { tok: T1.token, body: { code: totp(TS.secret, step()) } })).j; assert.equal(T2.admin, true, JSON.stringify(T2));
assert.equal(sends, sendsBefore); assert.equal((await me(T2.token)).admin, true);
// the 30 days count from the one-time code, not from the last app code
shift += 20 * 86400000; const t2 = await me(T2.token); assert.equal(t2.mfa, 'need');
const T3 = (await go('POST', '/api/mfa', { tok: t2.token || T2.token, body: { code: totp(TS.secret, step()) } })).j; assert.equal(T3.admin, true);
shift += 11 * 86400000;
const t3 = await me(T3.token); assert.equal(t3.admin, false); assert.equal(t3.mfa, 'login');
assert.equal((await go('POST', '/api/mfa', { tok: T3.token, body: { code: totp(TS.secret, step()) } })).status, 403);
// a new one-time code makes the device trusted again; 5 wrong app codes in a day ask for the one-time code again
const T4 = await login('0506666666', (await anon()).token); shift += 16 * 60000;
assert.equal((await me(T4.token)).mfa, 'need');
for (let i = 0; i < 5; i++) await go('POST', '/api/mfa', { tok: T4.token, body: { code: '000000' } });
assert.equal((await me(T4.token)).mfa, 'login');
shift += 31000; assert.equal((await go('POST', '/api/mfa', { tok: T4.token, body: { code: totp(TS.secret, step()) } })).status, 403);
// setting the app up still needs a fresh one-time code
sql.prepare("DELETE FROM meta WHERE k='totp:0506666666'").run();
shift += 86400000; assert.equal((await me(T4.token)).mfa, 'login');
assert.equal((await go('POST', '/api/mfa/setup', { tok: T4.token })).status, 403);

// 8. a studio phone with the app set up: typing the number asks for the app's code only, no SMS
shift += 2 * 86400000; // past the day of wrong codes above
sql.prepare("INSERT OR REPLACE INTO meta(k,v) VALUES('totp:0506666666',?)").run(TS.secret);
let before = sends;
let sx = await go('POST', '/api/otp/send', { body: { to: '0506666666' }, ip: freshIp() }); assert.equal(sx.j.channel, 'app'); assert.equal(sends, before);
shift += 31000;
const P1 = (await go('POST', '/api/otp/verify', { tok: (await anon()).token, body: { to: '0506666666', code: totp(TS.secret, step()) } })).j;
assert.equal(P1.ok, true); assert.equal(P1.admin, true); assert.equal((await me(P1.token)).admin, true);
// the same code cannot open it twice
await go('POST', '/api/otp/send', { body: { to: '0506666666' }, ip: freshIp() });
assert.equal((await go('POST', '/api/otp/verify', { body: { to: '0506666666', code: totp(TS.secret, step()) } })).j.ok, false);
// inside an order it is an ordinary login (the order flow does not reload)
shift += 31000; await go('POST', '/api/otp/send', { body: { to: '0506666666' }, ip: freshIp() });
const P2 = (await go('POST', '/api/otp/verify', { tok: (await anon()).token, body: { to: '0506666666', code: totp(TS.secret, step()), order: 'x1' } })).j;
assert.equal(P2.ok, true); assert.equal(P2.admin, false); assert.equal(P2.mfa, 'need');
// the page can ask for an SMS instead; a customer's phone gets an SMS as before
before = sends; shift += 31000;
sx = await go('POST', '/api/otp/send', { body: { to: '0506666666', sms: true }, ip: freshIp() }); assert.equal(sx.j.channel, 'sms'); assert.equal(sends, before + 1);
before = sends; sx = await go('POST', '/api/otp/send', { body: { to: '0507777777' }, ip: freshIp() }); assert.equal(sx.j.channel, 'sms'); assert.equal(sends, before + 1);
// 5 wrong app codes in a day: back to SMS (then the app's code, as before)
shift += 31000; await go('POST', '/api/otp/send', { body: { to: '0506666666' }, ip: freshIp() });
let lastR; for (let i = 0; i < 5; i++) { lastR = (await go('POST', '/api/otp/verify', { body: { to: '0506666666', code: '000000' } })).j; if (lastR.reason === 'tries') break; } // the reused code above already counts as one
assert.equal(lastR.reason, 'tries');
before = sends; shift += 31000;
sx = await go('POST', '/api/otp/send', { body: { to: '0506666666' }, ip: freshIp() }); assert.equal(sx.j.channel, 'sms'); assert.equal(sends, before + 1);
// a studio phone without the app set up gets an SMS
sql.prepare("DELETE FROM meta WHERE k='totp:0506666666'").run(); shift += 2 * 86400000;
sx = await go('POST', '/api/otp/send', { body: { to: '0506666666' }, ip: freshIp() }); assert.equal(sx.j.channel, 'sms');

const secLines = logs.filter((l) => l.includes('"sec"')); assert.ok(secLines.length > 3);
for (const l of secLines) for (const ph of ['0500000000', '0501111111', '0502222222', '0503333333', '0504444444', '0505555555', '0506666666', '0507777777', '500000000']) assert.ok(!l.includes(ph), l);
assert.ok(secLines.some((l) => l.includes('login_fail') || l.includes('studio_open')));
console.log = realLog; Date.now = realNow;
console.log('auth passed');
