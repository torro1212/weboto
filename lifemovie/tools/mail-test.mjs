// The deal-details email through ActiveTrail: sending profile picked by address, classification fallback, admin-only test to support@.
// Setup: bun build worker/index.js --target=node --format=esm --external cloudflare:email --outfile=<dir>/worker.mjs, copy this file next to it, node mail-test.mjs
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
let ipN = 0; const freshIp = () => '10.0.' + Math.floor(++ipN / 250) + '.' + (ipN % 250);
const go = async (method, path, { tok, body, ip = '1.1.1.1' } = {}) => {
  const h = { 'cf-connecting-ip': ip }; if (tok) h.authorization = 'Bearer ' + tok; let b; if (body) { b = JSON.stringify(body); h['content-type'] = 'application/json'; }
  const r = await W.fetch(new Request('https://lm.test' + path, { method, headers: h, body: b }), env); return { status: r.status, j: await r.json() };
};
const sha = (s) => createHash('sha256').update(s).digest('base64url');
let lastKey; const otpH = (to, code) => { const k = env.SIGN_KEY && env.SIGN_KEY.length >= 32 ? env.SIGN_KEY : (lastKey = (sql.prepare("SELECT v FROM meta WHERE k='sign_key'").get() || {}).v || lastKey); return 'h1.' + createHmac('sha256', k).update('otp:' + to + ':' + code).digest('base64url'); };
const anon = async () => (await go('POST', '/api/anon')).j;
const login = async (to, tok) => { await go('GET', '/api/hello'); sql.prepare('INSERT OR REPLACE INTO otp(dest,hash,exp,tries,sent) VALUES(?,?,?,0,?)').run(to, otpH(to, '111111'), Date.now() + 600000, Date.now() - 60000); return (await go('POST', '/api/otp/verify', { tok, body: { to, code: '111111' } })).j; };
// ActiveTrail: the account is shared, so the sending profile is picked by its address (support@lifemovie.co.il), never the default
const calls = [];
let classOk = (c) => c === 'LifeMovie';
globalThis.fetch = async (u, init = {}) => {
  const url = String(u); calls.push({ url, method: init.method || 'GET', body: init.body ? JSON.parse(init.body) : null });
  if (url.endsWith('account/sendingprofiles')) return new Response(JSON.stringify([{ id: 11, profile_name: 'Other site', from_email: 'news@othersite.co.il', is_default: true }, { id: 42, profile_name: 'LifeMovie', from_email: 'Support@LifeMovie.co.il', is_default: false }]), { status: 200 });
  if (url.endsWith('OperationalMessage/Classification')) return new Response(JSON.stringify([{ classification_key: 'shared-key' }]), { status: 200 });
  if (url.endsWith('OperationalMessage/Message')) { const b = JSON.parse(init.body); return new Response('{}', { status: classOk(b.details.classification) ? 200 : 400 }); }
  return new Response('{}', { status: 200 });
};
const totp = (secret, step) => { const B = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = 0, v = 0; const out = []; for (const ch of secret) { v = (v << 5) | B.indexOf(ch); bits += 5; if (bits >= 8) { out.push((v >>> (bits - 8)) & 255); bits -= 8; } }
  const m = Buffer.alloc(8); m.writeBigUInt64BE(BigInt(step)); const h = createHmac('sha1', Buffer.from(out)).update(m).digest(); const o = h[19] & 15;
  return String((((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]) % 1000000).padStart(6, '0'); };
await go('GET', '/api/hello'); sql.prepare("INSERT INTO meta(k,v) VALUES('admins','[\"0500000000\"]')").run();
const ADM0 = await login('0500000000', (await anon()).token);
const setup = await go('POST', '/api/mfa/setup', { tok: ADM0.token });
const ADM = (await go('POST', '/api/mfa', { tok: ADM0.token, body: { code: totp(setup.j.secret, Math.floor(Date.now() / 30000)) } })).j; assert.equal(ADM.admin, true);

// 1. not an admin: refused, nothing sent
const C = await login('0501111111', (await anon()).token);
let x = await go('POST', '/api/mail/test', { tok: C.token }); assert.equal(x.status, 403);
assert.equal(calls.filter((c) => c.url.endsWith('OperationalMessage/Message')).length, 0);
// 2. admin test: profile 42 found by address (not the default 11), sent only to support@, kept in meta
calls.length = 0;
x = await go('POST', '/api/mail/test', { tok: ADM.token }); assert.equal(x.status, 200); assert.equal(x.j.ok, true, JSON.stringify(x.j)); assert.equal(x.j.profile, 42);
let m = calls.find((c) => c.url.endsWith('OperationalMessage/Message'));
assert.deepEqual(m.body.email_package, [{ email: 'support@lifemovie.co.il' }]); assert.equal(m.body.details.user_profile_id, 42); assert.equal(m.body.details.classification, 'LifeMovie');
assert.ok(m.body.design.content.includes('מסמך פרטי עסקה') && m.body.design.content.includes('dir="rtl"') && m.body.design.content.includes('Cardcom'));
assert.equal(sql.prepare("SELECT v FROM meta WHERE k='at_profile_support'").get().v, '42');
// 3. second send: no new profile lookup
calls.length = 0; await go('POST', '/api/mail/test', { tok: ADM.token });
assert.equal(calls.filter((c) => c.url.endsWith('sendingprofiles')).length, 0);
// 4. ActiveTrail refuses the "LifeMovie" label: the account's own classification is used once, then kept
classOk = (c) => c === 'shared-key'; calls.length = 0;
x = await go('POST', '/api/mail/test', { tok: ADM.token }); assert.equal(x.j.ok, true);
assert.equal(calls.filter((c) => c.url.endsWith('OperationalMessage/Message')).length, 2);
assert.equal(sql.prepare("SELECT v FROM meta WHERE k='activetrail_classification'").get().v, 'shared-key');
calls.length = 0; await go('POST', '/api/mail/test', { tok: ADM.token });
assert.equal(calls.filter((c) => c.url.endsWith('OperationalMessage/Message')).length, 1);
// 5. no profile with that address: nothing is sent from any other profile
sql.prepare("DELETE FROM meta WHERE k='at_profile_support'").run();
const realFetch = globalThis.fetch; globalThis.fetch = async (u, init) => String(u).endsWith('account/sendingprofiles') ? new Response(JSON.stringify([{ id: 11, from_email: 'news@othersite.co.il', is_default: true }]), { status: 200 }) : realFetch(u, init);
calls.length = 0; x = await go('POST', '/api/mail/test', { tok: ADM.token }); assert.equal(x.j.ok, false);
assert.equal(calls.filter((c) => c.url.endsWith('OperationalMessage/Message')).length, 0);
// 6. login codes by email stay off (only SMS or Google), even though the deal mail works
sql.prepare("INSERT OR REPLACE INTO meta(k,v) VALUES('at_profile_support','42')").run(); calls.length = 0;
x = await go('POST', '/api/otp/send', { body: { channel: 'email', to: 'dana@example.com' }, ip: '9.9.9.9' });
assert.equal(calls.filter((c) => c.url.endsWith('OperationalMessage/Message')).length, 0);
console.log('mail-test: all passed');
