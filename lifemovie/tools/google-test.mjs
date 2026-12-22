// Google login: start, callback checks, one-use claim, same account as an email code, drafts move.
// Setup: bun build worker/index.js --target=node --format=esm --outfile=<dir>/worker.mjs, copy this file next to it, node google-test.mjs
import { DatabaseSync } from 'node:sqlite';
import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';
const W = (await import('./worker.mjs')).default;
const sql = new DatabaseSync(':memory:');
const stmt = (q, args = []) => ({ q, args, bind(...a) { return stmt(q, a); },
  async first() { return sql.prepare(q).get(...args) ?? null; }, async all() { return { results: sql.prepare(q).all(...args) }; },
  async run() { const r = sql.prepare(q).run(...args); return { meta: { changes: r.changes } }; } });
const DB = { prepare: (q) => stmt(q), async batch(list) { for (const s of list) await s.run(); } };
const env = { DB, ASSETS: { fetch: async () => new Response('a') }, PAY_MODE: 'off', OTP_DEV: '0', ACTIVETRAIL_API_KEY: 'k', SIGN_KEY: 'x'.repeat(40) };
const b64u = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
let idt = null; let gCalls = [];
globalThis.fetch = async (u, init) => { const url = String(u.url || u);
  if (url.startsWith('https://oauth2.googleapis.com/token')) { gCalls.push(String(init.body)); return new Response(JSON.stringify({ id_token: 'h.' + b64u(idt) + '.s' }), { status: 200 }); }
  return new Response('{}', { status: 200 }); };
const jar = {};
const take = (r) => { for (const c of r.headers.getSetCookie()) { const [kv, ...rest] = c.split(';'); const [k, v] = kv.split('='); const path = rest.find((x) => x.trim().startsWith('Path=')).trim().slice(5); jar[k] = { v, path }; if (!v) delete jar[k]; } };
const cookies = (path) => Object.entries(jar).filter(([, c]) => path.startsWith(c.path)).map(([k, c]) => k + '=' + c.v).join('; ');
const go = async (method, path, { tok, body, host = 'lifemovie.co.il', origin } = {}) => {
  const h = { 'cf-connecting-ip': '1.1.1.1' }; const ck = cookies(path.split('?')[0]); if (ck) h.cookie = ck; if (tok) h.authorization = 'Bearer ' + tok; if (origin) h.origin = origin;
  let b; if (body) { b = JSON.stringify(body); h['content-type'] = 'application/json'; }
  const r = await W.fetch(new Request('https://' + host + path, { method, headers: h, body: b, redirect: 'manual' }), env); take(r);
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) {}
  return { status: r.status, loc: r.headers.get('location'), j };
};
const accountUid = (to) => 'u-' + createHash('sha256').update('lm-account:' + to).digest('base64url').slice(0, 22);

// 1. off without both secrets
assert.equal((await go('GET', '/api/hello')).j.google, undefined);
assert.equal((await go('GET', '/api/auth/google/start')).status, 404);
env.GOOGLE_CLIENT_ID = 'cid.apps.googleusercontent.com'; env.GOOGLE_CLIENT_SECRET = 'sec';
assert.equal((await go('GET', '/api/hello')).j.google, true);

// 2. start: www goes to the one address first, then off to Google with state + nonce
let r = await go('GET', '/api/auth/google/start?to=my', { host: 'www.lifemovie.co.il' });
assert.equal(r.status, 302); assert.equal(r.loc, 'https://lifemovie.co.il/api/auth/google/start?to=my');
const begin = async (to = 'my') => { const r = await go('GET', '/api/auth/google/start?to=' + encodeURIComponent(to)); assert.equal(r.status, 302); const u = new URL(r.loc);
  assert.equal(u.origin + u.pathname, 'https://accounts.google.com/o/oauth2/v2/auth'); assert.equal(u.searchParams.get('redirect_uri'), 'https://lifemovie.co.il/api/auth/google/callback');
  assert.equal(u.searchParams.get('scope'), 'openid email'); assert.ok(jar['__Secure-lm_gs']); return { state: u.searchParams.get('state'), nonce: u.searchParams.get('nonce') }; };
const good = (nonce, email = 'dana@gmail.com') => ({ iss: 'https://accounts.google.com', aud: env.GOOGLE_CLIENT_ID, exp: Math.floor(Date.now() / 1000) + 3600, nonce, email, email_verified: true });

// 3. a draft saved before the login, then Google
const A = (await go('POST', '/api/anon', { origin: 'https://lifemovie.co.il' })).j;
r = await go('PUT', '/api/doc?path=' + encodeURIComponent(`clients/${A.uid}/orders/d1`), { tok: A.token, origin: 'https://lifemovie.co.il', body: { data: { status: 'draft', hero: { name: 'סבא' }, contact: { email: 'dana@gmail.com' } } } });
let s = await begin('draft-d1'); idt = good(s.nonce);
r = await go('GET', `/api/auth/google/callback?state=${s.state}&code=abc`);
assert.equal(r.status, 302); assert.equal(r.loc, 'https://lifemovie.co.il/#google-draft-d1'); assert.ok(jar['__Secure-lm_gk']); assert.ok(!jar['__Secure-lm_gs']);
assert.match(gCalls.at(-1), /client_secret=sec/); assert.match(gCalls.at(-1), /grant_type=authorization_code/);
// the stored key is a hash, not the cookie value
assert.ok(!sql.prepare("SELECT k FROM meta WHERE k LIKE 'glogin:%'").all().some((x) => x.k.includes(jar['__Secure-lm_gk'].v)));
let c = await go('POST', '/api/auth/google/claim', { tok: A.token, origin: 'https://lifemovie.co.il', body: { order: 'd1' } });
assert.equal(c.j.ok, true, JSON.stringify(c.j)); assert.equal(c.j.to, 'dana@gmail.com'); assert.equal(c.j.via, 'google'); assert.equal(c.j.uid, accountUid('dana@gmail.com'));
const d = sql.prepare('SELECT data FROM docs WHERE path=?').get(`clients/${c.j.uid}/orders/d1`); assert.ok(d, 'draft moved into the account');
// a new order with the Google email needs no second code
await go('PUT', '/api/doc?path=' + encodeURIComponent(`clients/${c.j.uid}/orders/d2`), { tok: c.j.token, origin: 'https://lifemovie.co.il', body: { data: { status: 'draft', contact: { email: 'Dana@gmail.com' } } } });
assert.equal(JSON.parse(sql.prepare('SELECT data FROM docs WHERE path=?').get(`clients/${c.j.uid}/orders/d2`).data).contact.verified.to, 'dana@gmail.com');
const me = (await go('GET', '/api/me', { tok: c.j.token })).j; assert.equal(me.uid, c.j.uid); assert.equal(me.admin, false);
// 4. one use only
assert.equal((await go('POST', '/api/auth/google/claim', { origin: 'https://lifemovie.co.il' })).j.ok, false);
// 5. failures go back to the login page
const failsWith = async (mk, q) => { const s = await begin(); idt = mk(s.nonce); const r = await go('GET', `/api/auth/google/callback?${q ? q(s) : `state=${s.state}&code=x`}`); assert.equal(r.loc, 'https://lifemovie.co.il/#google-fail-my'); assert.ok(!jar['__Secure-lm_gk']); };
await failsWith((n) => good(n), (s) => `state=nope&code=x`);
await failsWith((n) => ({ ...good(n), aud: 'other' }));
await failsWith((n) => ({ ...good(n), nonce: 'other' }));
await failsWith((n) => ({ ...good(n), iss: 'https://evil.example' }));
await failsWith((n) => ({ ...good(n), email_verified: false }));
await failsWith((n) => ({ ...good(n), exp: 1 }));
await failsWith((n) => good(n), (s) => `state=${s.state}&error=access_denied`);
// a forged state cookie
s = await begin(); jar['__Secure-lm_gs'].v = jar['__Secure-lm_gs'].v.split('.')[0] + '.AAAA'; idt = good(s.nonce);
assert.equal((await go('GET', `/api/auth/google/callback?state=${s.state}&code=x`)).loc, 'https://lifemovie.co.il/#google-fail-my');
// an odd target falls back to the personal area
s = await begin('javascript:alert(1)'); idt = good(s.nonce);
assert.equal((await go('GET', `/api/auth/google/callback?state=${s.state}&code=x`)).loc, 'https://lifemovie.co.il/#google-my');
// 6. an expired hand-over
r = await go('POST', '/api/auth/google/claim', { origin: 'https://lifemovie.co.il' }); assert.equal(r.j.ok, true);
s = await begin(); idt = good(s.nonce); await go('GET', `/api/auth/google/callback?state=${s.state}&code=x`);
sql.prepare("UPDATE meta SET v=json_set(v,'$.exp',1) WHERE k LIKE 'glogin:%'").run();
assert.equal((await go('POST', '/api/auth/google/claim', { origin: 'https://lifemovie.co.il' })).j.ok, false);
// 7. the claim refuses another site's page
s = await begin(); idt = good(s.nonce); await go('GET', `/api/auth/google/callback?state=${s.state}&code=x`);
assert.equal((await go('POST', '/api/auth/google/claim', { origin: 'https://evil.example' })).status, 403);
console.log('google-test: all passed');
