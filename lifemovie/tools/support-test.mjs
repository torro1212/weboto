// Tests for POST /api/support (worker/support.js): validation, the hidden field, the counters, the email it sends.
// Setup: bun build worker/index.js --target=node --format=esm --external cloudflare:email --outfile=<dir>/worker.mjs, copy this file next to it, node support-test.mjs
import { register } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import assert from 'node:assert/strict';
// cloudflare:email exists only in Workers: a stand-in EmailMessage that keeps what it was given
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s, c, n) { if (s === 'cloudflare:email') return { url: 'data:text/javascript,' + encodeURIComponent('export class EmailMessage { constructor(f, t, r) { this.from = f; this.to = t; this.raw = r; } }'), shortCircuit: true }; return n(s, c); }`));
const W = (await import('./worker.mjs')).default;
const sql = new DatabaseSync(':memory:');
const stmt = (q, args = []) => ({ q, args, bind(...a) { return stmt(q, a); },
  async first() { return sql.prepare(q).get(...args) ?? null; }, async all() { return { results: sql.prepare(q).all(...args) }; },
  async run() { const r = sql.prepare(q).run(...args); return { meta: { changes: r.changes } }; } });
const DB = { prepare: (q) => stmt(q), async batch(list) { for (const s of list) await s.run(); } };
const sent = []; let fail = false;
const MAIL = { async send(m) { if (fail) { const e = new Error('x'); e.code = 'E_DELIVERY_FAILED'; throw e; } sent.push(m); return { messageId: '<x@y>' }; } };
const env = { DB, MAIL, ASSETS: { fetch: async () => new Response('a') }, PAY_MODE: 'off', OTP_DEV: '0' };
const go = async (path, { tok, body, ip = '1.1.1.1', origin } = {}) => {
  const h = { 'cf-connecting-ip': ip, 'content-type': 'application/json' }; if (tok) h.authorization = 'Bearer ' + tok; if (origin) h.origin = origin;
  const r = await W.fetch(new Request('https://lifemovie.co.il' + path, { method: 'POST', headers: h, body: body == null ? undefined : JSON.stringify(body) }), env); return { status: r.status, j: await r.json().catch(() => null) };
};
const decode = (raw) => { const [head, body] = raw.split('\r\n\r\n'); return { head, text: Buffer.from(body.replace(/\r\n/g, ''), 'base64').toString('utf8') }; };
const subj = (head) => { const m = head.match(/^Subject: =\?UTF-8\?B\?([^?]+)\?=/m); return m ? Buffer.from(m[1], 'base64').toString('utf8') : ''; };
const ok = { name: 'דנה כהן', reply: '050-1234567', msg: 'הקוד לא מגיע לטלפון', step: 'code', hp: '', ms: 9000 };
let ipN = 0; const ip = () => '10.9.0.' + (++ipN);

const a = await go('/api/anon');
// 1. not set up: no address to send to → 502, nothing sent
let x = await go('/api/support', { tok: a.j.token, body: ok, ip: ip() }); assert.equal(x.status, 502); assert.equal(sent.length, 0);
sql.prepare("INSERT INTO meta(k,v) VALUES('support_to','owner@example.com')").run();
// 2. a good message, by phone
x = await go('/api/support', { tok: a.j.token, body: ok, ip: ip() }); assert.equal(x.status, 200, JSON.stringify(x.j)); assert.equal(sent.length, 1);
let m = sent[0]; assert.equal(m.from, 'noreply@lifemovie.co.il'); assert.equal(m.to, 'owner@example.com');
let d = decode(m.raw);
assert.match(d.head, /^To: <support@lifemovie\.co\.il>$/m); assert.match(d.head, /^Message-ID: <[^>]+@lifemovie\.co\.il>$/m); assert.doesNotMatch(d.head, /^Reply-To:/m);
assert.equal(subj(d.head), 'פנייה מהאתר: דנה כהן · קוד הכניסה');
assert.ok(d.text.includes('הקוד לא מגיע לטלפון') && d.text.includes('050-1234567') && d.text.includes('אין הזמנה שמורה') && d.text.includes('מחובר/ת: לא'), d.text);
// 3. by email: the customer is the Reply-To
x = await go('/api/support', { tok: a.j.token, body: { ...ok, reply: 'Dana@Example.com', step: 'photos' }, ip: ip() }); assert.equal(x.status, 200);
d = decode(sent[1].raw); assert.match(d.head, /^Reply-To: <dana@example\.com>$/m); assert.ok(d.text.includes('כדי לענות, פשוט עונים למייל הזה.'));
// 4. header injection: newlines in the name or the reply never reach the headers
x = await go('/api/support', { tok: a.j.token, body: { ...ok, name: 'x\r\nBcc: evil@example.com', reply: 'a@b.co\r\nBcc: evil@example.com' }, ip: ip() }); assert.equal(x.status, 400);
x = await go('/api/support', { tok: a.j.token, body: { ...ok, name: 'x\r\nBcc: evil@example.com' }, ip: ip() }); assert.equal(x.status, 200);
d = decode(sent[2].raw); assert.doesNotMatch(d.head, /Bcc/i); assert.equal(d.head.split('\r\n').length, 8);
// 5. bad input
assert.equal((await go('/api/support', { tok: a.j.token, body: { ...ok, msg: 'hi' }, ip: ip() })).status, 400);
assert.equal((await go('/api/support', { tok: a.j.token, body: { ...ok, reply: '12345' }, ip: ip() })).status, 400);
assert.equal((await go('/api/support', { tok: a.j.token, body: { ...ok, msg: 'x'.repeat(9000) }, ip: ip() })).status, 413);
assert.equal((await go('/api/support', { tok: a.j.token, body: ok, ip: ip(), origin: 'https://evil.example' })).status, 403);
// 6. scripts: the hidden field filled, or sent too fast → "ok" and nothing sent
let n = sent.length;
x = await go('/api/support', { tok: a.j.token, body: { ...ok, hp: 'http://spam' }, ip: ip() }); assert.equal(x.status, 200); assert.equal(sent.length, n);
x = await go('/api/support', { tok: a.j.token, body: { ...ok, ms: 500 }, ip: ip() }); assert.equal(x.status, 200); assert.equal(sent.length, n);
x = await go('/api/support', { tok: a.j.token, body: { ...ok, ms: undefined }, ip: ip() }); assert.equal(sent.length, n);
// 7. one address: 5 an hour
const one = ip(); for (let i = 0; i < 5; i++) assert.equal((await go('/api/support', { body: ok, ip: one })).status, 200, 'msg ' + i);
x = await go('/api/support', { body: ok, ip: one }); assert.equal(x.status, 429); assert.equal(x.j.error, 'rate');
// 8. the order: only the caller's own order is read
sql.prepare('INSERT INTO docs(path,parent,data,updated) VALUES(?,?,?,?)').run(`clients/${a.j.uid}/orders/o1`, `clients/${a.j.uid}/orders`, JSON.stringify({ id: 'o1', code: 'LM-4821', status: 'draft', pkg: 'classic', contact: { name: 'דנה' } }), Date.now());
x = await go('/api/support', { tok: a.j.token, body: { ...ok, oid: 'o1' }, ip: ip() }); assert.equal(x.status, 200);
d = decode(sent[sent.length - 1].raw); assert.ok(d.text.includes('הזמנה: LM-4821 · טיוטה · חבילה classic · דנה'), d.text);
const b = await go('/api/anon');
x = await go('/api/support', { tok: b.j.token, body: { ...ok, oid: 'o1' }, ip: ip() }); assert.equal(x.status, 200);
d = decode(sent[sent.length - 1].raw); assert.ok(d.text.includes('אין הזמנה שמורה'), 'another visitor cannot pull an order into the mail');
// 9. sending fails → 502 (the page offers the address)
fail = true; x = await go('/api/support', { body: ok, ip: ip() }); assert.equal(x.status, 502); fail = false;
// 10. the site's daily ceiling
let c429 = 0; for (let i = 0; i < 90; i++) { const r = await go('/api/support', { body: ok, ip: ip() }); if (r.status === 429) { c429++; assert.equal(r.j.error, 'busy'); } }
assert.ok(c429 > 0, 'daily ceiling reached');
// 11. the visit statistics accept the helper's two events
assert.equal((await W.fetch(new Request('https://lifemovie.co.il/api/t', { method: 'POST', headers: { 'user-agent': 'Mozilla/5.0 (iPhone)', 'cf-connecting-ip': '9.9.9.9' }, body: JSON.stringify({ v: 'abcdefghijklmnop', e: [{ n: 'help_open' }, { n: 'help_sent' }] }) }), env)).status, 204);
assert.equal(sql.prepare("SELECT COUNT(*) n FROM ev WHERE n IN ('help_open','help_sent')").get().n, 2);
console.log('support-test: all passed,', sent.length, 'mails');
