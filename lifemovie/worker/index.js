/* LifeMovie API on Cloudflare Workers + D1.
 *
 * The site keeps its data as JSON documents addressed by path (the same model the page already uses):
 *   config/main                      prices, automations          read: anyone        write: studio
 *   clients/<uid>                    customer index               read/write: that customer or studio
 *   clients/<uid>/orders/<oid>       an order                     read/write: that customer or studio
 *   clients/<uid>/img/<id>           a customer's photo            read/write: that customer or studio
 *   studio/<oid>                     internal notes                studio only
 *
 * Retention (see runRetention): a daily cron deletes unpaid drafts 30 days after the last change and the original
 * materials of delivered orders after the studio's retention period; POST /api/purge does the same for one order.
 *
 * Who is who:
 *   - every visitor gets an anonymous id (a-…) with a signed token, so a draft order can be saved before login;
 *   - a one-time code (SMS / email) turns that into the account of that phone or email (u-…), and the drafts move with it;
 *   - the studio is the list of phones / emails in meta 'admins'.
 * Fields only the server may set on a customer's order: payment, contact.verified, and the status moves past "new".
 */

const J = (body, status = 200, extra = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra } });
const bad = (msg, status = 400) => J({ ok: false, error: msg }, status);
const enc = new TextEncoder();
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64uStr = (s) => b64u(enc.encode(s));
const unb64uStr = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)));
const sha256 = async (s) => b64u(await crypto.subtle.digest('SHA-256', enc.encode(s)));
const rand = (n = 12) => b64u(crypto.getRandomValues(new Uint8Array(n)));
const now = () => Date.now();
const iso = () => new Date().toISOString();
const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const merge = (a, b) => { const out = isObj(a) ? { ...a } : {}; for (const [k, v] of Object.entries(b || {})) out[k] = isObj(v) && isObj(out[k]) ? merge(out[k], v) : v; return out; };
const normPhone = (p) => String(p || '').replace(/[^\d]/g, '').replace(/^972/, '0');
const isMobile = (p) => /^05\d{8}$/.test(p);
const isMail = (m) => /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}$/.test(m);
const normTo = (to) => { const s = String(to || '').trim(); return s.includes('@') ? s.toLowerCase() : normPhone(s); };
const PATH_RE = /^[A-Za-z0-9_-]{1,80}(\/[A-Za-z0-9_-]{1,80}){0,5}$/;
const parentOf = (p) => p.split('/').slice(0, -1).join('/');
const MAX_DOC = 1_900_000;

/* ---------- small key/value in D1 ---------- */
async function meta(env, k) { const r = await env.DB.prepare('SELECT v FROM meta WHERE k=?').bind(k).first(); return r ? r.v : null; }
async function setMeta(env, k, v) { await env.DB.prepare('INSERT INTO meta(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').bind(k, v).run(); }
let schemaReady = false;
async function ensureSchema(env) {
  if (schemaReady) return;
  await env.DB.batch([
    env.DB.prepare('CREATE TABLE IF NOT EXISTS docs (path TEXT PRIMARY KEY, parent TEXT NOT NULL, data TEXT NOT NULL, updated INTEGER NOT NULL)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS docs_parent ON docs(parent)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS otp (dest TEXT PRIMARY KEY, hash TEXT NOT NULL, exp INTEGER NOT NULL, tries INTEGER NOT NULL DEFAULT 0, sent INTEGER NOT NULL)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS sendlog (dest TEXT NOT NULL, at INTEGER NOT NULL)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS sendlog_dest ON sendlog(dest, at)'),
    // stored files (R2): one row per object, the key in the bucket is the id
    env.DB.prepare('CREATE TABLE IF NOT EXISTS files (id TEXT PRIMARY KEY, uid TEXT NOT NULL, size INTEGER NOT NULL, type TEXT NOT NULL, name TEXT NOT NULL, upload TEXT, done INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS files_uid ON files(uid)'),
  ]);
  schemaReady = true;
}

/* ---------- signed tokens (the signing key is made once and kept in D1, never sent anywhere) ---------- */
let keyCache = null;
async function signKey(env) {
  if (keyCache) return keyCache;
  let raw = await meta(env, 'sign_key');
  if (!raw) { raw = rand(32); await env.DB.prepare('INSERT OR IGNORE INTO meta(k,v) VALUES(?,?)').bind('sign_key', raw).run(); raw = await meta(env, 'sign_key'); }
  keyCache = await crypto.subtle.importKey('raw', enc.encode(raw), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
  return keyCache;
}
async function makeToken(env, claims) {
  const body = b64uStr(JSON.stringify({ ...claims, iat: now() }));
  const sig = b64u(await crypto.subtle.sign('HMAC', await signKey(env), enc.encode(body)));
  return body + '.' + sig;
}
const bearer = (req) => { const h = req.headers.get('authorization') || ''; return h.startsWith('Bearer ') ? h.slice(7) : ''; };
// files are opened by <video>/<img>/download links, which cannot send a header: the same token rides in a cookie that only /f/ sees
const COOKIE = 'lm_t';
const cookieTok = (req) => { const m = (req.headers.get('cookie') || '').match(/(?:^|;\s*)lm_t=([A-Za-z0-9_.-]+)/); return m ? m[1] : ''; };
const setCookie = (token, to) => `${COOKIE}=${token}; Path=/f/; Max-Age=${(to ? 180 : 365) * 86400}; HttpOnly; Secure; SameSite=Lax`;
// the studio's check pages under /qa/ open only for an admin: a pages link sends no header, so an admin's token rides in a cookie that only /qa/ sees, for 12 hours
const QA_COOKIE = 'lm_qa';
const qaTok = (req) => { const m = (req.headers.get('cookie') || '').match(/(?:^|;\s*)lm_qa=([A-Za-z0-9_.-]+)/); return m ? m[1] : ''; };
const qaCookie = (token) => token ? `${QA_COOKIE}=${token}; Path=/qa/; Max-Age=${12 * 3600}; HttpOnly; Secure; SameSite=Lax` : `${QA_COOKIE}=; Path=/qa/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;
const withCookies = (res, list) => { for (const c of list) res.headers.append('set-cookie', c); return res; };
async function readToken(env, req, raw) {
  const t = raw != null ? raw : bearer(req);
  const [body, sig] = t.split('.');
  if (!body || !sig) return null;
  const want = b64u(await crypto.subtle.sign('HMAC', await signKey(env), enc.encode(body)));
  if (want.length !== sig.length) return null;
  let diff = 0; for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ sig.charCodeAt(i);
  if (diff) return null;
  try {
    const c = JSON.parse(unb64uStr(body));
    // a login stays while it is used: /api/me renews it, so only 180 days without any visit ask for a new code
    const maxAge = c.to ? 180 * 86400000 : 365 * 86400000;
    if (!c.uid || now() - c.iat > maxAge) return null;
    return c;
  } catch (e) { return null; }
}
async function admins(env) { try { return JSON.parse((await meta(env, 'admins')) || '[]').map(normTo); } catch (e) { return []; } }
async function who(env, req, raw) {
  const c = await readToken(env, req, raw);
  if (!c) return { uid: null, to: null, admin: false };
  const admin = !!(c.to && (await admins(env)).includes(c.to));
  return { uid: c.uid, to: c.to || null, admin };
}
const accountUid = async (to) => 'u-' + (await sha256('lm-account:' + to)).slice(0, 22);

/* ---------- access rules ---------- */
function canRead(me, path) {
  if (path === 'config' || path.startsWith('config/')) return true;
  if (me.admin) return true;
  const s = path.split('/');
  return s[0] === 'clients' && s.length >= 2 && !!me.uid && s[1] === me.uid;
}
function canWrite(me, path) {
  if (me.admin) return true;
  const s = path.split('/');
  if (s[0] !== 'clients' || s.length < 2 || !me.uid || s[1] !== me.uid) return false;
  return s.length === 2 || (s.length === 4 && (s[2] === 'orders' || s[2] === 'img'));
}
const isOrder = (path) => /^clients\/[^/]+\/orders\/[^/]+$/.test(path);
// a customer may not set payment or proof of the code, and may move the status only draft → … → new
function guardOrder(prev, next) {
  const out = { ...next };
  out.payment = prev ? prev.payment : undefined;
  if (out.payment === undefined) delete out.payment;
  const pv = prev && prev.contact && prev.contact.verified;
  if (out.contact) { out.contact = { ...out.contact }; if (pv) out.contact.verified = pv; else delete out.contact.verified; }
  const ps = prev ? prev.status : 'draft';
  const ok = (ps === next.status) || (ps === 'materials' && next.status === 'new') || (!prev && next.status === 'draft');
  if (!ok) out.status = ps;
  if (prev) { out.paidAt = prev.paidAt; if (out.paidAt === undefined) delete out.paidAt; }
  return out;
}

/* ---------- documents ---------- */
async function getDoc(env, path) { const r = await env.DB.prepare('SELECT data, updated FROM docs WHERE path=?').bind(path).first(); return r ? { data: JSON.parse(r.data), updated: r.updated } : null; }
async function putDoc(env, path, data) {
  const s = JSON.stringify(data);
  if (s.length > MAX_DOC) { const e = new Error('too_big'); e.status = 413; throw e; }
  await env.DB.prepare('INSERT INTO docs(path,parent,data,updated) VALUES(?,?,?,?) ON CONFLICT(path) DO UPDATE SET data=excluded.data, parent=excluded.parent, updated=excluded.updated').bind(path, parentOf(path), s, now()).run();
}
async function listDocs(env, parent) {
  const r = await env.DB.prepare('SELECT path, data, updated FROM docs WHERE parent=? ORDER BY path').bind(parent).all();
  return r.results.map((x) => ({ path: x.path, data: JSON.parse(x.data), updated: x.updated }));
}

async function docRoute(env, req, me, url) {
  const path = url.searchParams.get('path') || '';
  if (!PATH_RE.test(path)) return bad('path');
  if (req.method === 'GET') {
    if (!canRead(me, path)) return bad('forbidden', 403);
    const d = await getDoc(env, path);
    return J({ ok: true, exists: !!d, data: d ? d.data : null, updated: d ? d.updated : 0 });
  }
  if (!canWrite(me, path)) return bad('forbidden', 403);
  if (req.method === 'DELETE') {
    if (!me.admin && isOrder(path)) { const d = await getDoc(env, path); if (d && d.data.status !== 'draft') return bad('forbidden', 403); }
    await env.DB.prepare('DELETE FROM docs WHERE path=?').bind(path).run();
    return J({ ok: true });
  }
  const body = await req.json().catch(() => null);
  if (!body || !isObj(body.data)) return bad('body');
  const prev = await getDoc(env, path);
  let next;
  if (req.method === 'PUT') next = body.data;
  else if (req.method === 'PATCH') { if (!prev) return bad('missing', 404); next = merge(prev.data, body.data); }
  else return bad('method', 405);
  if (!me.admin && isOrder(path)) next = guardOrder(prev && prev.data, next);
  // the customer sees "a draft is deleted 30 days after the last change" from updatedAt: keep it equal to the row's time
  if (isOrder(path) && next.status === 'draft') next = { ...next, updatedAt: iso() };
  await putDoc(env, path, next);
  if (me.admin && isOrder(path)) await readySms(env, req, path, prev && prev.data, next);
  return J({ ok: true });
}

async function listRoute(env, me, url) {
  const parent = url.searchParams.get('path') || '';
  if (!PATH_RE.test(parent)) return bad('path');
  if (parent === 'clients' ? !me.admin : !canRead(me, parent + '/x')) return bad('forbidden', 403);
  return J({ ok: true, docs: await listDocs(env, parent) });
}

// every order of every customer, for the studio, in one request
async function allOrders(env, me) {
  if (!me.admin) return bad('forbidden', 403);
  const r = await env.DB.prepare("SELECT path, data, updated FROM docs WHERE path LIKE 'clients/%/orders/%' AND parent LIKE 'clients/%/orders'").all();
  return J({ ok: true, docs: r.results.map((x) => ({ path: x.path, data: JSON.parse(x.data), updated: x.updated })) });
}

/* ---------- one-time code ---------- */
async function sendOtp(env, req) {
  const b = await req.json().catch(() => ({}));
  const to = normTo(b.to); const channel = to.includes('@') ? 'email' : 'sms';
  if (channel === 'sms' ? !isMobile(to) : !isMail(to)) return bad('to');
  const ip = req.headers.get('cf-connecting-ip') || 'x';
  const hour = now() - 3600000;
  const [byDest, byIp, last] = await Promise.all([
    env.DB.prepare('SELECT COUNT(*) n FROM sendlog WHERE dest=? AND at>?').bind(to, hour).first(),
    env.DB.prepare('SELECT COUNT(*) n FROM sendlog WHERE dest=? AND at>?').bind('ip:' + ip, hour).first(),
    env.DB.prepare('SELECT sent FROM otp WHERE dest=?').bind(to).first(),
  ]);
  if (byDest.n >= 5 || byIp.n >= 20) return bad('rate', 429);
  if (last && now() - last.sent < 30000) return bad('wait', 429);
  const code = String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000));
  await env.DB.batch([
    env.DB.prepare('INSERT INTO otp(dest,hash,exp,tries,sent) VALUES(?,?,?,0,?) ON CONFLICT(dest) DO UPDATE SET hash=excluded.hash, exp=excluded.exp, tries=0, sent=excluded.sent').bind(to, await sha256(to + ':' + code), now() + 10 * 60000, now()),
    env.DB.prepare('INSERT INTO sendlog(dest,at) VALUES(?,?),(?,?)').bind(to, now(), 'ip:' + ip, now()),
    env.DB.prepare('DELETE FROM sendlog WHERE at<?').bind(now() - 86400000),
  ]);
  const sent = await deliver(env, channel, to, code, new URL(req.url).hostname);
  if (sent) return J({ ok: true, channel });
  if (env.OTP_DEV === '1') return J({ ok: true, channel, dev: code }); // until sending is connected: the page shows the code
  return bad('send', 502);
}

// Sends the code by SMS or email through ActiveTrail (operational messages). Returns true when ActiveTrail accepted it.
// Per ActiveTrail's API reference (webapi.mymarketing.co.il/api/docs): header "Authorization: <AppIdToken>";
//   SMS   POST api/smscampaign/OperationalMessage  {details:{name, from_name|sms_sending_profile_id, content}, scheduling:{send_now}, mobiles:[{phone_number}]}
//   Email POST api/OperationalMessage/Message      {email_package:[{email}], details:{name, subject, user_profile_id, classification}, design:{content, language_type, body_part_format}}
// Settings: secret ACTIVETRAIL_API_KEY (Cloudflare dashboard, never in this file);
//   ACTIVETRAIL_SMS_FROM (up to 11 English letters, default "LifeMovie") or ACTIVETRAIL_SMS_PROFILE_ID;
//   ACTIVETRAIL_EMAIL_PROFILE_ID (sending profile) and ACTIVETRAIL_CLASSIFICATION (required by ActiveTrail for email).
const AT = 'https://webapi.mymarketing.co.il/api/';
async function atSetting(env, k) { return env[k] || (await meta(env, k.toLowerCase())) || ''; }
// The SMS ends with the site's own line "@<host> #<code>" (the origin-bound format of iOS, Safari and Android Chrome's WebOTP),
// so the phone offers the code above the keyboard, only on this site. Kept within one Hebrew SMS (70 characters).
const smsText = (code, host) => `קוד LifeMovie: ${code}\n\n@${host} #${code}`;
// one SMS through ActiveTrail; true when ActiveTrail accepted it
async function atSms(env, to, text, name) {
  if (!env.ACTIVETRAIL_API_KEY) return false;
  const headers = { authorization: env.ACTIVETRAIL_API_KEY, 'content-type': 'application/json', accept: 'application/json' };
  try {
    const profile = +(await atSetting(env, 'ACTIVETRAIL_SMS_PROFILE_ID')) || 0;
    const details = { name, content: text, can_unsubscribe: false };
    if (profile) details.sms_sending_profile_id = profile; else details.from_name = (await atSetting(env, 'ACTIVETRAIL_SMS_FROM')) || 'LifeMovie';
    const r = await fetch(AT + 'smscampaign/OperationalMessage', { method: 'POST', headers, body: JSON.stringify({ details, scheduling: { send_now: true }, mobiles: [{ phone_number: to }] }) });
    if (!r.ok) console.error('activetrail sms', r.status, (await r.text()).slice(0, 300));
    return r.ok;
  } catch (e) { console.error('atSms', e); return false; }
}

/* ---------- "the film is ready" ----------
   Order updates are read in the personal area (order.outbox, written by the site). The one update that also leaves the site
   is "the film is ready": the first time the studio moves an order to review (a version to watch) or delivered, the server
   sends one SMS to the phone the customer proved with the login code (or the order's phone), and marks readySmsAt. */
const READY = ['review', 'delivered'];
async function readySms(env, req, path, prev, next) {
  if (!READY.includes(next.status) || (prev && READY.includes(prev.status)) || next.readySmsAt) return;
  const c = next.contact || {}; const v = c.verified || {};
  const to = isMobile(v.to || '') ? v.to : normPhone(c.phone);
  if (!isMobile(to)) return;
  const host = new URL(req.url).hostname; const oid = path.split('/')[3];
  const link = /^[a-z0-9.-]+$/.test(host) && /^[A-Za-z0-9_-]{1,80}$/.test(oid) ? `https://${host}/#track-${oid}` : '';
  const hero = String((next.hero && (next.hero.nickname || next.hero.name)) || '').replace(/[\s\u0000-\u001f]+/g, ' ').trim().slice(0, 30);
  const tribute = next.event && next.event.type === 'tribute';
  const head = tribute ? `הסרט${hero ? ' לזכר ' + hero : ''} מוכן.` : `הסרט${hero ? ' של ' + hero : ''} מוכן!`;
  const text = `${head} אפשר לצפות בו באזור האישי ב-LifeMovie${link ? ':\n' + link : '.'}`;
  if (!(await atSms(env, to, text, 'LifeMovie film ready'))) return;
  // mark the update the customer sees for this step, so the personal area says it went by SMS too
  const out = Object.values(isObj(next.outbox) ? next.outbox : {}).filter((m) => isObj(m) && READY.includes(m.kind)).sort((a, b) => String(b.at).localeCompare(String(a.at)))[0];
  const patch = { readySmsAt: iso() }; if (out && out.id) patch.outbox = { [out.id]: { sms: true } };
  const cur = await getDoc(env, path); if (cur) await putDoc(env, path, merge(cur.data, patch));
}

async function deliver(env, channel, to, code, host) {
  if (!env.ACTIVETRAIL_API_KEY) return false;
  const text = channel === 'sms' && /^[a-z0-9.-]+$/.test(host || '') ? smsText(code, host) : `קוד הכניסה שלך ל-LifeMovie: ${code}\nהקוד בתוקף ל-10 דקות.`;
  const headers = { authorization: env.ACTIVETRAIL_API_KEY, 'content-type': 'application/json', accept: 'application/json' };
  try {
    let r;
    if (channel === 'sms') return await atSms(env, to, text, 'LifeMovie login code');
    {
      const profile = +(await atSetting(env, 'ACTIVETRAIL_EMAIL_PROFILE_ID')) || 0;
      const classification = await atSetting(env, 'ACTIVETRAIL_CLASSIFICATION');
      if (!profile || !classification) { console.error('activetrail email: sending profile / classification not set'); return false; }
      r = await fetch(AT + 'OperationalMessage/Message', {
        method: 'POST', headers,
        body: JSON.stringify({
          email_package: [{ email: to }],
          details: { name: 'LifeMovie login code', subject: `קוד הכניסה שלך: ${code}`, user_profile_id: profile, classification },
          design: {
            content: `<div dir="rtl" style="font-family:Arial,sans-serif;font-size:16px;color:#0E1B3D"><p>קוד הכניסה שלך ל-LifeMovie:</p><p style="font-size:30px;font-weight:bold;letter-spacing:6px">${code}</p><p style="color:#666">הקוד בתוקף ל-10 דקות. אם לא ביקשת קוד, אפשר להתעלם מהמייל.</p></div>`,
            language_type: 'UTF_8', body_part_format: 1, add_print_button: false,
          },
        }),
      });
    }
    if (!r.ok) console.error('activetrail', channel, r.status, (await r.text()).slice(0, 300));
    return r.ok;
  } catch (e) { console.error('deliver', e); return false; }
}

async function verifyOtp(env, req) {
  const b = await req.json().catch(() => ({}));
  const to = normTo(b.to); const code = String(b.code || '').replace(/\D/g, '');
  const row = await env.DB.prepare('SELECT hash, exp, tries FROM otp WHERE dest=?').bind(to).first();
  if (!row || now() > row.exp) return J({ ok: false, reason: 'expired' });
  if (row.tries >= 5) return J({ ok: false, reason: 'tries' });
  if ((await sha256(to + ':' + code)) !== row.hash) { await env.DB.prepare('UPDATE otp SET tries=tries+1 WHERE dest=?').bind(to).run(); return J({ ok: false, reason: row.tries + 1 >= 5 ? 'tries' : 'wrong' }); }
  await env.DB.prepare('DELETE FROM otp WHERE dest=?').bind(to).run();
  const uid = await accountUid(to);
  const via = to.includes('@') ? 'email' : 'sms';
  // move what this browser saved before the login (draft orders) into the account
  const prev = await readToken(env, req);
  if (prev && prev.uid && prev.uid !== uid && prev.uid.startsWith('a-')) {
    const from = 'clients/' + prev.uid;
    const rows = (await env.DB.prepare('SELECT path, data FROM docs WHERE path=? OR path LIKE ?').bind(from, from + '/%').all()).results;
    const st = [];
    for (const r of rows) {
      const np = 'clients/' + uid + r.path.slice(from.length);
      const d = JSON.parse(r.data); if (d && d.clientId === prev.uid) d.clientId = uid; if (r.path === from) d.id = uid;
      // files move too: point "lmdb:clients/<a-…>/img/…" at the account, or the photos break and retention cannot find them
      const body = JSON.stringify(d).split('lmdb:' + from + '/img/').join('lmdb:clients/' + uid + '/img/');
      st.push(env.DB.prepare('INSERT INTO docs(path,parent,data,updated) VALUES(?,?,?,?) ON CONFLICT(path) DO UPDATE SET data=excluded.data, updated=excluded.updated').bind(np, parentOf(np), body, now()));
      st.push(env.DB.prepare('DELETE FROM docs WHERE path=?').bind(r.path));
    }
    st.push(env.DB.prepare('UPDATE files SET uid=? WHERE uid=?').bind(uid, prev.uid)); // stored files belong to the account now
    await env.DB.batch(st);
  }
  // proof of the code on the order it was asked for (only the server writes this)
  const verified = { to, via, at: iso() };
  if (b.order && /^[A-Za-z0-9_-]{1,80}$/.test(b.order)) {
    const p = `clients/${uid}/orders/${b.order}`; const d = await getDoc(env, p);
    if (d) { const c = d.data.contact || {}; if (normPhone(c.phone) === to || String(c.email || '').trim().toLowerCase() === to) await putDoc(env, p, merge(d.data, { contact: { verified } })); }
  }
  const token = await makeToken(env, { uid, to });
  const admin = (await admins(env)).includes(to);
  return withCookies(J({ ok: true, token, uid, to, verified, admin }), [setCookie(token, to), qaCookie(admin ? token : '')]);
}

/* ---------- payment ----------
 * PAY_MODE "mock": the order is marked paid without charging anyone (until a provider is connected).
 * PAY_MODE "grow": Grow (Meshulam) Light API. The server opens a payment page for the price it computes itself,
 *   the customer pays on Grow's page, and Grow's server-to-server callback (/api/pay/grow-notify) marks the order paid
 *   after the server asks Grow for the process's status. Secrets: GROW_USER_ID, GROW_PAGE_CODE (and GROW_API_KEY only
 *   if Grow gives one). GROW_ENV "production" switches from the sandbox; GROW_BASE overrides the address.
 *   processId / processToken stay in meta 'grow:<processId>' (Grow asks that the customer never sees them). */
const PAY_KEEP = ['timeline', 'outbox']; // what the page's pay patch may add; the rest is the server's
function payPatch(b, total) {
  const src = isObj(b.patch) ? b.patch : {}; const out = {};
  for (const k of PAY_KEEP) if (isObj(src[k])) out[k] = src[k];
  if (typeof src.deadline === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(src.deadline)) out.deadline = src.deadline;
  if (out.timeline) { // the "paid" line carries the server's amount, not the page's
    const t = {}; for (const [id, e] of Object.entries(out.timeline)) t[id] = isObj(e) && e.type === 'paid' ? { ...e, text: `תשלום התקבל: ₪${total.toLocaleString('en-US')}` } : e;
    out.timeline = t;
  }
  return out;
}
const priceOnly = ({ base, extras, total }) => ({ base, extras, total });

async function pay(env, req, me) {
  const b = await req.json().catch(() => null);
  if (!b || !/^[A-Za-z0-9_-]{1,80}$/.test(b.order || '') || !isObj(b.patch)) return bad('body');
  if (!me.uid || !me.to) return bad('login', 401);
  const path = `clients/${me.uid}/orders/${b.order}`;
  const d = await getDoc(env, path);
  if (!d) return bad('missing', 404);
  const o = d.data;
  if (o.payment && o.payment.status === 'paid') return bad('paid', 409);
  const v = o.contact && o.contact.verified;
  if (!v || v.to !== me.to) return bad('verify', 403);
  const cfg = ((await getDoc(env, 'config/main')) || {}).data || {};
  const price = priceOf(o, cfg);
  if (!(price.total > 0)) return bad('price');
  const patch = payPatch(b, price.total);
  if (env.PAY_MODE === 'grow') return growStart(env, req, path, o, price, patch);
  if (env.PAY_MODE !== 'mock') return bad('provider', 501);
  const payment = { status: 'paid', amount: price.total, ref: 'LM-' + rand(4).replace(/[-_]/g, 'X').toUpperCase().slice(0, 5), method: 'בדיקה (ללא חיוב)', at: iso(), mock: true };
  const next = merge(o, { ...patch, pricing: priceOnly(price), status: 'materials', paidAt: iso(), payment });
  await putDoc(env, path, next);
  return J({ ok: true, payment });
}

const growBase = (env) => String(env.GROW_BASE || (env.GROW_ENV === 'production' ? 'https://secure.meshulam.co.il' : 'https://sandbox.meshulam.co.il')).replace(/\/+$/, '');
const growText = (s, n = 120) => String(s || '').replace(/[^\p{L}\p{N} .,'-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, n); // Grow refuses special characters
async function growCall(env, method, params) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(params)) if (v != null && v !== '') fd.append(k, String(v));
  const r = await fetch(`${growBase(env)}/api/light/server/1.0/${method}`, { method: 'POST', body: fd });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j) console.error('grow', method, r.status);
  return j;
}

async function growStart(env, req, path, o, price, patch) {
  if (!env.GROW_USER_ID || !env.GROW_PAGE_CODE) return bad('provider_setup', 503);
  const origin = new URL(req.url).origin;
  const c = o.contact || {};
  const name = growText(c.name, 60); const phone = normPhone(c.phone); const email = String(c.email || '').trim();
  const pk = growText(price.pkgName, 40);
  const params = {
    userId: env.GROW_USER_ID, pageCode: env.GROW_PAGE_CODE, apiKey: env.GROW_API_KEY || '',
    sum: price.total, chargeType: 1,
    description: growText(`LifeMovie ${pk} ${o.code || ''}`, 100),
    successUrl: `${origin}/#paid-${o.id}`, cancelUrl: `${origin}/#draft-${o.id}`,
    notifyUrl: `${origin}/api/pay/grow-notify`,
    'pageField[fullName]': name.split(' ').length >= 2 ? name : '',
    'pageField[phone]': isMobile(phone) ? phone : '',
    'pageField[email]': isMail(email) ? email : '',
    cField1: path,
  };
  const j = await growCall(env, 'createPaymentProcess', params);
  const g = j && j.status == 1 && isObj(j.data) ? j.data : null;
  if (!g || !g.url || !g.processId || !g.processToken) { console.error('grow create', j && JSON.stringify(j.err || j).slice(0, 300)); return bad('provider', 502); }
  const pid = String(g.processId);
  await setMeta(env, 'grow:' + pid, JSON.stringify({ path, token: String(g.processToken), amount: price.total, pricing: priceOnly(price), patch, at: iso() }));
  const next = merge(o, { payment: { status: 'pending', provider: 'grow', amount: price.total, at: iso() } });
  await putDoc(env, path, next);
  return J({ ok: true, url: g.url });
}

// Grow posts the callback as form fields (sometimes as data[...]); read either shape, and JSON just in case
async function formFields(req) {
  const out = {};
  const type = req.headers.get('content-type') || '';
  if (type.includes('json')) { const j = await req.json().catch(() => ({})); const src = isObj(j.data) ? { ...j, ...j.data } : j; for (const [k, v] of Object.entries(src || {})) if (!isObj(v)) out[k] = String(v); return out; }
  const fd = await req.formData().catch(() => null);
  if (fd) for (const [k, v] of fd.entries()) { if (typeof v !== 'string') continue; const m = k.match(/^data\[([^\]]+)\]$/); out[m ? m[1] : k] = v; }
  return out;
}

async function growNotify(env, req) {
  if (env.PAY_MODE !== 'grow' || !env.GROW_PAGE_CODE) return bad('provider', 501);
  const f = await formFields(req);
  const pid = String(f.processId || ''), ptok = String(f.processToken || '');
  if (!/^\d{1,20}$/.test(pid) || !ptok) return bad('body');
  const raw = await meta(env, 'grow:' + pid);
  const rec = raw ? JSON.parse(raw) : null;
  if (!rec || rec.token !== ptok) return bad('unknown', 404); // only a process this server opened
  if (rec.done) return J({ ok: true }); // Grow repeats the callback until it is answered
  // the callback alone is not proof: ask Grow what happened to this process
  const info = await growCall(env, 'getPaymentProcessInfo', { pageCode: env.GROW_PAGE_CODE, processId: pid, processToken: ptok });
  const txs = info && info.status == 1 && isObj(info.data) && Array.isArray(info.data.transactions) ? info.data.transactions : null;
  if (!txs) return bad('verify', 502); // Grow will send the callback again
  const tx = txs.find((t) => String(t.statusCode) === '2'); // 2 = paid ("שולם")
  if (!tx) return J({ ok: true, paid: false });
  const sum = +tx.sum || 0;
  const d = await getDoc(env, rec.path);
  if (!d) { console.error('grow paid for a missing order', rec.path); await setMeta(env, 'grow:' + pid, JSON.stringify({ ...rec, done: iso(), orphan: true })); return J({ ok: true }); }
  const o = d.data;
  const card = [tx.cardBrand, tx.cardSuffix ? '••' + tx.cardSuffix : ''].filter(Boolean).join(' ');
  const payment = { status: 'paid', provider: 'grow', amount: sum, ref: String(tx.asmachta || ''), method: card ? 'כרטיס ' + card : 'Grow', payments: +tx.paymentsNum || 1, at: iso() };
  if (o.payment && o.payment.status === 'paid') {
    // a second process paid for an order already paid: keep it for the studio to refund
    await putDoc(env, rec.path, merge(o, { payment: { duplicates: { [pid]: { amount: sum, ref: payment.ref, at: iso() } } } }));
  } else if (sum + 0.001 < rec.amount) {
    console.error('grow sum below price', rec.path, sum, rec.amount);
    await putDoc(env, rec.path, merge(o, { payment: { ...payment, status: 'check', expected: rec.amount } }));
  } else {
    const st = o.status === 'draft' ? { status: 'materials' } : {};
    await putDoc(env, rec.path, merge(o, { ...rec.patch, ...st, pricing: rec.pricing, paidAt: iso(), payment }));
  }
  await setMeta(env, 'grow:' + pid, JSON.stringify({ ...rec, patch: null, done: iso() }));
  // Grow asks for this acknowledgement; the charge stands whether or not it succeeds
  const ack = { pageCode: env.GROW_PAGE_CODE };
  for (const k of ['transactionId', 'transactionToken', 'transactionTypeId', 'paymentType', 'sum', 'firstPaymentSum', 'periodicalPaymentSum', 'paymentsNum', 'allPaymentsNum', 'paymentDate', 'asmachta', 'description', 'fullName', 'payerPhone', 'payerEmail', 'cardSuffix', 'cardType', 'cardTypeCode', 'cardBrand', 'cardBrandCode', 'cardExp']) {
    const val = tx[k] != null ? tx[k] : f[k] != null ? f[k] : k === 'transactionTypeId' ? f.TransactionTypeId : null;
    if (val != null) ack[k] = val;
  }
  ack.processId = pid; ack.processToken = ptok;
  try { const a = await growCall(env, 'approveTransaction', ack); if (!a || a.status != 1) console.error('grow approve', a && JSON.stringify(a.err || a).slice(0, 200)); } catch (e) { console.error('grow approve', e && e.message); }
  return J({ ok: true });
}

/* ---------- retention: what is deleted, and when ----------
   Stored materials of an order: the order doc's own fields (story, hero texts, photo list, voice, greetings, uploads)
   and the binary files it points to. On this server a file is a doc of its own, clients/<uid>/img/<id>, referenced
   from the order as "lmdb:clients/<uid>/img/<id>". studio/<oid> holds the studio's script/notes made from the story.
     - unpaid drafts, 30 days after the last change: the whole order, its files and its studio doc are deleted;
     - delivered orders, retentionDays after delivery (tribute: only once the family was offered a download, or 14 days
       later): files, story, voice, greetings, uploads, studio doc and the film link are deleted; the order record stays
       (code, package, price, payment, dates, contact) for accounting, with materialsDeletedAt and a timeline event;
     - files nobody points to any more (removed from an order), 30 days old: deleted. */
const DAY = 86400000;
const DRAFT_DAYS = 30, TRIBUTE_GRACE = 14, RET_DEFAULT = 60, BATCH = 40, PER_RUN = 200;
const MATERIAL_KEYS = ['voice', 'voices', 'recordings', 'greetings', 'uploads', 'attachments', 'files', 'materials'];
const fileRefs = (uid, data) => {
  const out = new Set(); const re = new RegExp('lmdb:(clients/' + uid.replace(/[^\w-]/g, '') + '/img/[A-Za-z0-9_-]{1,80})', 'g');
  const s = typeof data === 'string' ? data : JSON.stringify(data); let m;
  while ((m = re.exec(s))) out.add(m[1]);
  return [...out];
};
const uidOf = (path) => path.split('/')[1];
// stored files (R2) are referenced as "/f/<id>"; the id is random, so the same id never means two files
const r2Refs = (data) => {
  const out = new Set(); const re = /\/f\/([A-Za-z0-9_-]{22})(?![A-Za-z0-9_-])/g;
  const s = typeof data === 'string' ? data : JSON.stringify(data); let m;
  while ((m = re.exec(s))) out.add(m[1]);
  return [...out];
};
// what the customer's other docs (and the studio notes of their orders) still point to
async function usedR2(env, uid, skipPath) {
  const docs = (await env.DB.prepare("SELECT path, data FROM docs WHERE (path=? OR path LIKE ?) AND path<>? AND path NOT LIKE ?").bind('clients/' + uid, 'clients/' + uid + '/%', skipPath || '', 'clients/' + uid + '/img/%').all()).results;
  const used = new Set();
  for (const o of docs) {
    r2Refs(o.data).forEach((f) => used.add(f));
    if (isOrder(o.path)) { const st = await env.DB.prepare('SELECT data FROM docs WHERE path=?').bind('studio/' + o.path.split('/')[3]).first(); if (st) r2Refs(st.data).forEach((f) => used.add(f)); }
  }
  return used;
}
async function ownR2(env, path, data) {
  const mine = r2Refs(data); if (!mine.length) return [];
  const used = await usedR2(env, uidOf(path), path);
  return mine.filter((f) => !used.has(f));
}
// removes stored objects and their rows; without the bucket nothing is touched, so no row is lost while its object stays
async function removeObjects(env, rows) {
  if (!rows.length || !env.FILES) return 0;
  for (const r of rows) if (!r.done && r.upload) { try { await env.FILES.resumeMultipartUpload(r.id, r.upload).abort(); } catch (e) {} }
  const keys = rows.filter((r) => r.done).map((r) => r.id);
  for (let i = 0; i < keys.length; i += 1000) await env.FILES.delete(keys.slice(i, i + 1000));
  await runBatches(env, rows.map((r) => env.DB.prepare('DELETE FROM files WHERE id=?').bind(r.id)));
  return rows.length;
}
// only files of this customer: a doc cannot delete someone else's file by naming its id
async function dropFiles(env, uid, ids) {
  if (!ids.length || !env.FILES) return 0;
  const rows = [];
  for (let i = 0; i < ids.length; i += 50) {
    const part = ids.slice(i, i + 50);
    rows.push(...(await env.DB.prepare(`SELECT id, upload, done FROM files WHERE uid=? AND id IN (${part.map(() => '?').join(',')})`).bind(uid, ...part).all()).results);
  }
  return removeObjects(env, rows);
}
// files of this order that no other doc of the same customer points to (a photo reused in another order stays)
async function ownFiles(env, path, data) {
  const uid = uidOf(path); const mine = fileRefs(uid, data); if (!mine.length) return [];
  const others = (await env.DB.prepare("SELECT data FROM docs WHERE (path=? OR path LIKE ?) AND path<>? AND path NOT LIKE ?").bind('clients/' + uid, 'clients/' + uid + '/%', path, 'clients/' + uid + '/img/%').all()).results;
  const used = new Set(); for (const o of others) fileRefs(uid, o.data).forEach((f) => used.add(f));
  return mine.filter((f) => !used.has(f));
}
async function runBatches(env, stmts) { for (let i = 0; i < stmts.length; i += BATCH) await env.DB.batch(stmts.slice(i, i + BATCH)); }
const delPaths = (env, paths) => paths.map((p) => env.DB.prepare('DELETE FROM docs WHERE path=?').bind(p));
async function retentionDays(env) { const c = await getDoc(env, 'config/main'); const r = parseInt(c && c.data.retentionDays, 10); return r > 0 ? r : RET_DEFAULT; }

// an unpaid draft: everything goes
async function deleteDraft(env, path, data) {
  const files = await ownFiles(env, path, data);
  const stored = await ownR2(env, path, data);
  await runBatches(env, delPaths(env, [...files, 'studio/' + path.split('/')[3], path]));
  return files.length + (await dropFiles(env, uidOf(path), stored));
}
// a delivered order: the materials and the film go, the record stays
function stripMaterials(o) {
  const n = { ...o };
  n.photos = {};
  n.story = { mode: (o.story && o.story.mode) || 'stations', stations: {}, free: '', people: {}, doc: null };
  if (isObj(o.hero)) { n.hero = { ...o.hero, about: '', traits: [] }; delete n.hero.photo; if (Array.isArray(o.hero.people)) n.hero.people = o.hero.people.map((p) => { const q = { ...p, about: '' }; delete q.photo; return q; }); }
  for (const k of MATERIAL_KEYS) if (k in n) n[k] = Array.isArray(n[k]) ? [] : isObj(n[k]) ? {} : null;
  if (isObj(o.requests)) { n.requests = {}; for (const [k, r] of Object.entries(o.requests)) { const q = { ...r }; for (const f of [...MATERIAL_KEYS, 'photos', 'reply', 'answer']) delete q[f]; n.requests[k] = q; } }
  if (isObj(o.delivery)) {
    n.delivery = { ...o.delivery, filmExpiredAt: iso() };
    if (isObj(o.delivery.versions)) { n.delivery.versions = {}; for (const [k, v] of Object.entries(o.delivery.versions)) n.delivery.versions[k] = { ...v, url: '', assetId: null, expired: true }; }
  }
  // anything else still pointing at a stored file
  return JSON.parse(JSON.stringify(n).replace(/lmdb:clients\/[A-Za-z0-9_-]+\/img\/[A-Za-z0-9_-]+/g, '').replace(/\/f\/[A-Za-z0-9_-]{22}(?![A-Za-z0-9_-])/g, ''));
}
async function purgeMaterials(env, path, data, by) {
  const files = await ownFiles(env, path, data);
  const stored = await ownR2(env, path, data);
  const nPhotos = Object.values(data.photos || {}).filter((p) => p && !p.removed).length;
  const id = 'e' + rand(6).replace(/[-_]/g, 'x');
  const next = stripMaterials(data);
  next.materialsDeletedAt = iso(); next.updatedAt = next.materialsDeletedAt;
  next.timeline = { ...(isObj(data.timeline) ? data.timeline : {}), [id]: { id, at: next.materialsDeletedAt, type: 'purge', text: `החומרים המקוריים נמחקו (${nPhotos} תמונות, הסיפור, הקלטות וקבצים) והסרט הוסר מהאחסון, לפי מדיניות הפרטיות`, by } };
  await putDoc(env, path, next);
  await runBatches(env, delPaths(env, [...files, 'studio/' + path.split('/')[3]]));
  return files.length + (await dropFiles(env, uidOf(path), stored));
}

async function runRetention(env, at = now()) {
  await ensureSchema(env);
  const sum = { drafts: 0, purged: 0, files: 0, orphans: 0, stored: 0 };
  const ret = await retentionDays(env);
  // a) unpaid drafts
  const dCut = at - DRAFT_DAYS * DAY;
  const drafts = (await env.DB.prepare("SELECT path, data, updated FROM docs WHERE parent LIKE 'clients/%/orders' AND json_extract(data,'$.status')='draft' AND updated<? LIMIT ?").bind(dCut, PER_RUN).all()).results;
  for (const r of drafts) {
    const d = JSON.parse(r.data); const last = Math.max(r.updated, Date.parse(d.updatedAt || '') || 0);
    if (last >= dCut || d.status !== 'draft' || (d.payment && d.payment.status === 'paid')) continue;
    sum.files += await deleteDraft(env, r.path, d); sum.drafts++;
  }
  // b, c) delivered orders past the retention period (tribute: offered to the family, or 14 more days)
  const rCut = new Date(at - ret * DAY).toISOString(), tCut = new Date(at - (ret + TRIBUTE_GRACE) * DAY).toISOString();
  const due = (await env.DB.prepare(`SELECT path, data FROM docs WHERE parent LIKE 'clients/%/orders'
      AND json_extract(data,'$.status') IN ('delivered','archived') AND json_extract(data,'$.materialsDeletedAt') IS NULL
      AND json_extract(data,'$.deliveredAt') IS NOT NULL AND json_extract(data,'$.deliveredAt')<?
      AND (IFNULL(json_extract(data,'$.event.type'),'')<>'tribute' OR json_extract(data,'$.familyOfferedAt') IS NOT NULL OR json_extract(data,'$.deliveredAt')<?) LIMIT ?`).bind(rCut, tCut, PER_RUN).all()).results;
  for (const r of due) { sum.files += await purgeMaterials(env, r.path, JSON.parse(r.data), 'system'); sum.purged++; }
  // files no order points to any more
  const old = (await env.DB.prepare("SELECT path FROM docs WHERE path LIKE 'clients/%/img/%' AND updated<? LIMIT ?").bind(dCut, PER_RUN * 5).all()).results;
  const byUid = {}; for (const r of old) (byUid[uidOf(r.path)] = byUid[uidOf(r.path)] || []).push(r.path);
  const orphans = [];
  for (const [uid, paths] of Object.entries(byUid)) {
    const own = (await env.DB.prepare("SELECT path, data FROM docs WHERE (path=? OR path LIKE ?) AND path NOT LIKE ?").bind('clients/' + uid, 'clients/' + uid + '/%', 'clients/' + uid + '/img/%').all()).results;
    const used = new Set();
    for (const o of own) { fileRefs(uid, o.data).forEach((f) => used.add(f)); if (isOrder(o.path)) { const s = await env.DB.prepare('SELECT data FROM docs WHERE path=?').bind('studio/' + o.path.split('/')[3]).first(); if (s) fileRefs(uid, s.data).forEach((f) => used.add(f)); } }
    orphans.push(...paths.filter((p) => !used.has(p)));
  }
  await runBatches(env, delPaths(env, orphans)); sum.orphans = orphans.length;
  // stored files: uploads never finished after a day, and finished files that nothing points to after 30 days
  if (env.FILES) {
    sum.stored += await removeObjects(env, (await env.DB.prepare('SELECT id, upload, done FROM files WHERE done=0 AND created<? LIMIT ?').bind(at - DAY, PER_RUN).all()).results);
    const oldF = (await env.DB.prepare('SELECT id, uid, upload, done FROM files WHERE done=1 AND created<? ORDER BY random() LIMIT ?').bind(dCut, PER_RUN * 5).all()).results;
    const fByUid = {}; for (const r of oldF) (fByUid[r.uid] = fByUid[r.uid] || []).push(r);
    const gone = [];
    for (const [uid, rows] of Object.entries(fByUid)) { const used = await usedR2(env, uid); gone.push(...rows.filter((r) => !used.has(r.id))); }
    sum.stored += await removeObjects(env, gone);
  }
  console.log('retention', JSON.stringify({ retentionDays: ret, ...sum }));
  return sum;
}

// the studio's "delete materials" button: the same deletion as the scheduled job
async function purgeRoute(env, req, me) {
  if (!me.admin) return bad('forbidden', 403);
  const b = await req.json().catch(() => null);
  const path = b && `clients/${b.client}/orders/${b.order}`;
  if (!b || !PATH_RE.test(path) || !isOrder(path)) return bad('body');
  const d = await getDoc(env, path);
  if (!d) return bad('missing', 404);
  if (d.data.materialsDeletedAt) return J({ ok: true, already: true });
  const files = await purgeMaterials(env, path, d.data, 'studio');
  return J({ ok: true, files });
}

import MEDIA_SIZES from './media-sizes.json';
import { priceOf } from './pricing.js';
/* ---------- video byte ranges ----------
   Static assets always answer 200 with the whole file; Safari (iPhone) will not play a video without 206 ranges.
   So .mp4 requests come here, and a Range request gets just its bytes, streamed from the asset. */
const VIDEO_CHUNK = 4 * 1024 * 1024;
async function video(req, env) {
  const range = req.headers.get('range');
  const res = await env.ASSETS.fetch(new Request(req.url, { method: 'GET', headers: { accept: req.headers.get('accept') || '*/*' } }));
  if (!res.ok || !res.body) return res;
  const size = +res.headers.get('content-length') || MEDIA_SIZES[new URL(req.url).pathname] || 0;
  const h = new Headers(res.headers); h.set('accept-ranges', 'bytes'); h.delete('content-encoding');
  const m = range && /^bytes=(\d*)-(\d*)$/.exec(range.trim());
  if (!m || !size || (m[1] === '' && m[2] === '')) {
    if (req.method === 'HEAD') return new Response(null, { status: 200, headers: h });
    if (size && typeof FixedLengthStream === 'function') { h.set('content-length', String(size)); return new Response(res.body.pipeThrough(new FixedLengthStream(size)), { status: 200, headers: h }); }
    return new Response(res.body, { status: 200, headers: h });
  }
  let start, end;
  if (m[1] === '') { start = Math.max(0, size - +m[2]); end = size - 1; }
  // an open range ("bytes=N-") gets at most 4 MB, as video servers usually do: the player asks for the next part when it needs it,
  // so no response stays open on the connection for the whole film (a long open stream can stall the page's other requests in Safari)
  else { start = +m[1]; end = m[2] === '' ? Math.min(size - 1, start + VIDEO_CHUNK - 1) : Math.min(+m[2], size - 1); }
  if (start >= size || start > end) { res.body.cancel(); h.set('content-range', `bytes */${size}`); h.set('content-length', '0'); return new Response(null, { status: 416, headers: h }); }
  h.set('content-range', `bytes ${start}-${end}/${size}`); h.set('content-length', String(end - start + 1));
  if (req.method === 'HEAD') { res.body.cancel(); return new Response(null, { status: 206, headers: h }); }
  let pos = 0;
  const cut = new TransformStream({
    transform(chunk, ctl) {
      const a = pos, b = pos + chunk.byteLength; pos = b;
      if (b <= start || a > end) { if (a > end) ctl.terminate(); return; }
      ctl.enqueue(chunk.subarray(Math.max(0, start - a), Math.min(chunk.byteLength, end - a + 1)));
      if (b > end) ctl.terminate();
    },
  });
  const body = res.body.pipeThrough(cut);
  // a fixed-length stream keeps Content-Length on the response (Safari wants it)
  const fixed = typeof FixedLengthStream === 'function' ? body.pipeThrough(new FixedLengthStream(end - start + 1)) : body;
  return new Response(fixed, { status: 206, headers: h });
}

/* ---------- stored files (R2) ----------
   Photos, the customer's documents and the finished film go to the R2 bucket bound as FILES.
   Uploads come in parts (a Worker takes at most 100 MB per request, a film is bigger): start → part … → finish.
   A file belongs to one customer (uid). The customer and the studio may open it at /f/<id>; nobody else, even with the link. */
const MB = 1024 * 1024;
const PART = 16 * MB; // every part but the last has exactly this size (R2 wants equal parts)
const FILE_RE = /^[A-Za-z0-9_-]{22}$/;
const UID_RE = /^[au]-[A-Za-z0-9_-]{6,40}$/;
// only types the site itself makes or asks for; never html/svg/js, which would run on this origin
const FILE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/quicktime', 'video/webm', 'audio/mpeg', 'audio/mp4', 'audio/x-m4a', 'audio/aac', 'audio/wav', 'audio/webm', 'audio/ogg', 'application/pdf']);
// per file, and all of one customer's files together (the studio has no total)
const LIMITS = { account: { file: 600 * MB, total: 4096 * MB }, admin: { file: 8192 * MB } }; // no uploads before login: the order wizard asks for the code first
const MAX_PENDING = 6;
const fileRow = (env, id) => env.DB.prepare('SELECT * FROM files WHERE id=?').bind(id).first();
const mayTouch = (me, row) => !!row && (me.admin || (!!me.uid && row.uid === me.uid));

async function uploadRoute(env, req, me, url, step) {
  if (!env.FILES) return bad('nofiles', 503);
  if (!me.uid) return bad('auth', 401);
  if (step === 'start' && req.method === 'POST') {
    const b = await req.json().catch(() => ({}));
    const type = String(b.type || '').toLowerCase(); const size = Number(b.size);
    const owner = me.admin && b.for ? String(b.for) : me.uid;
    if (!UID_RE.test(owner)) return bad('for');
    if (!FILE_TYPES.has(type)) return bad('type', 415);
    if (!me.to) return bad('login', 401); // anonymous visitors cannot store files (anyone can make any number of them)
    const lim = me.admin ? LIMITS.admin : LIMITS.account;
    if (!Number.isInteger(size) || size <= 0 || size > lim.file) return bad('too_big', 413);
    const use = await env.DB.prepare('SELECT COUNT(*) AS n, IFNULL(SUM(size),0) AS total, IFNULL(SUM(done=0),0) AS pending FROM files WHERE uid=?').bind(owner).first();
    if (!me.admin && use.total + size > lim.total) return bad('quota', 413);
    if (!me.admin && use.pending >= MAX_PENDING) return bad('pending', 429);
    const id = rand(16); // 22 characters, not guessable
    const name = String(b.name || 'file').replace(/[\u0000-\u001f"\\/]/g, '').slice(0, 120) || 'file';
    const mpu = await env.FILES.createMultipartUpload(id, { httpMetadata: { contentType: type }, customMetadata: { uid: owner } });
    await env.DB.prepare('INSERT INTO files(id,uid,size,type,name,upload,done,created) VALUES(?,?,?,?,?,?,0,?)').bind(id, owner, size, type, name, mpu.uploadId, now()).run();
    return J({ ok: true, id, partSize: PART, parts: Math.ceil(size / PART) });
  }
  if (step === 'part' && req.method === 'PUT') {
    const id = url.searchParams.get('id') || ''; const n = parseInt(url.searchParams.get('n'), 10);
    if (!FILE_RE.test(id)) return bad('id');
    const row = await fileRow(env, id);
    if (!mayTouch(me, row) || row.done) return bad('missing', 404);
    const parts = Math.ceil(row.size / PART);
    const len = parseInt(req.headers.get('content-length'), 10);
    const want = n === parts ? row.size - (parts - 1) * PART : PART;
    if (!(n >= 1 && n <= parts)) return bad('part');
    if (len !== want || !req.body) return bad('length', 411);
    const part = await env.FILES.resumeMultipartUpload(id, row.upload).uploadPart(n, req.body);
    return J({ ok: true, n, etag: part.etag });
  }
  if (step === 'finish' && req.method === 'POST') {
    const b = await req.json().catch(() => ({}));
    const id = String(b.id || ''); const row = FILE_RE.test(id) && (await fileRow(env, id));
    if (!mayTouch(me, row) || row.done) return bad('missing', 404);
    const parts = Array.isArray(b.parts) ? b.parts : [];
    if (parts.length !== Math.ceil(row.size / PART) || parts.some((p, i) => !p || p.n !== i + 1 || typeof p.etag !== 'string')) return bad('parts');
    const obj = await env.FILES.resumeMultipartUpload(id, row.upload).complete(parts.map((p) => ({ partNumber: p.n, etag: p.etag })));
    if (!obj || obj.size !== row.size) { await env.FILES.delete(id); await env.DB.prepare('DELETE FROM files WHERE id=?').bind(id).run(); return bad('size'); }
    await env.DB.prepare('UPDATE files SET done=1, upload=NULL WHERE id=?').bind(id).run();
    return J({ ok: true, id, size: obj.size, url: '/f/' + id });
  }
  if (step === 'delete' && req.method === 'POST') {
    const b = await req.json().catch(() => ({}));
    const id = String(b.id || ''); const row = FILE_RE.test(id) && (await fileRow(env, id));
    if (!row) return J({ ok: true, already: true });
    if (!mayTouch(me, row)) return bad('forbidden', 403);
    await removeObjects(env, [row]);
    return J({ ok: true });
  }
  return bad('not_found', 404);
}

// GET /f/<id>: the file itself, with byte ranges (Safari plays video only with 206 answers)
async function fileGet(req, env, url) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return bad('method', 405);
  if (!env.FILES) return bad('nofiles', 503);
  const id = url.pathname.slice(3);
  if (!FILE_RE.test(id)) return bad('missing', 404);
  await ensureSchema(env);
  const me = await who(env, req, cookieTok(req) || bearer(req));
  const row = await fileRow(env, id);
  if (!row || !row.done || !mayTouch(me, row)) return bad('missing', 404); // the same answer for "not yours" and "not there"
  const h = new Headers({
    'content-type': FILE_TYPES.has(row.type) ? row.type : 'application/octet-stream',
    'accept-ranges': 'bytes', 'cache-control': 'private, max-age=3600', 'x-content-type-options': 'nosniff',
    'content-security-policy': "default-src 'none'; img-src 'self'; media-src 'self'; sandbox", 'referrer-policy': 'no-referrer',
    'content-disposition': `${url.searchParams.has('dl') ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(row.name)}`,
  });
  if (row.type === 'application/pdf') h.delete('content-security-policy'); // the browser's PDF viewer does not open under a sandbox
  const size = row.size;
  const m = /^bytes=(\d*)-(\d*)$/.exec((req.headers.get('range') || '').trim());
  if (!m || (m[1] === '' && m[2] === '')) {
    h.set('content-length', String(size));
    if (req.method === 'HEAD') return new Response(null, { status: 200, headers: h });
    const obj = await env.FILES.get(id);
    if (!obj) return bad('missing', 404);
    return new Response(obj.body, { status: 200, headers: h });
  }
  let start, end;
  if (m[1] === '') { start = Math.max(0, size - +m[2]); end = size - 1; }
  else { start = +m[1]; end = m[2] === '' ? Math.min(size - 1, start + VIDEO_CHUNK - 1) : Math.min(+m[2], size - 1); } // an open range gets 4 MB, as in video()
  if (start >= size || start > end) { h.set('content-range', `bytes */${size}`); h.set('content-length', '0'); return new Response(null, { status: 416, headers: h }); }
  h.set('content-range', `bytes ${start}-${end}/${size}`); h.set('content-length', String(end - start + 1));
  if (req.method === 'HEAD') return new Response(null, { status: 206, headers: h });
  const obj = await env.FILES.get(id, { range: { offset: start, length: end - start + 1 } });
  if (!obj) return bad('missing', 404);
  return new Response(obj.body, { status: 206, headers: h });
}

// GET /qa/…: check pages for the studio. Anyone else gets the same 404 as a page that is not there.
async function qaPage(req, env) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return bad('method', 405);
  const tok = qaTok(req);
  const me = tok ? (await ensureSchema(env), await who(env, req, tok)) : { admin: false };
  if (!me.admin) return new Response('Not found', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
  const a = await env.ASSETS.fetch(req);
  const res = new Response(a.body, a);
  res.headers.set('cache-control', 'no-store'); res.headers.set('x-robots-tag', 'noindex'); res.headers.set('referrer-policy', 'no-referrer');
  return res;
}

/* ---------- router ---------- */
export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname.startsWith('/f/')) { try { return await fileGet(req, env, url); } catch (e) { console.error(e); return bad('server', 500); } }
    if (url.pathname.startsWith('/qa/')) { try { return await qaPage(req, env); } catch (e) { console.error(e); return bad('server', 500); } }
    if (!url.pathname.startsWith('/api/')) {
      return url.pathname.endsWith('.mp4') ? video(req, env) : env.ASSETS.fetch(req);
    }
    try {
      await ensureSchema(env);
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        const o = req.headers.get('origin');
        if (o && o !== url.origin) return bad('origin', 403);
      }
      const r = url.pathname.slice(5);
      if (r === 'hello') return J({ ok: true, app: 'lifemovie', pay: env.PAY_MODE, otpDev: env.OTP_DEV === '1', send: !!env.ACTIVETRAIL_API_KEY, files: !!env.FILES });
      if (r === 'anon' && req.method === 'POST') { const uid = 'a-' + rand(12).replace(/[-_]/g, 'x'); const token = await makeToken(env, { uid }); return withCookies(J({ ok: true, uid, token }), [setCookie(token, null), qaCookie('')]); }
      if (r === 'otp/send' && req.method === 'POST') return sendOtp(env, req);
      if (r === 'otp/verify' && req.method === 'POST') return verifyOtp(env, req);
      if (r === 'pay/grow-notify' && req.method === 'POST') return growNotify(env, req); // Grow's server, no login
      const me = await who(env, req);
      if (r === 'me') {
        const c = me.uid ? await readToken(env, req) : null;
        const fresh = c && c.to && now() - c.iat > 86400000 ? await makeToken(env, { uid: c.uid, to: c.to }) : null; // renew once a day
        // the cookie that opens files follows the token (pages loaded before files existed get it here)
        const res = J({ ok: true, ...me, ...(fresh ? { token: fresh } : {}) });
        return withCookies(res, c ? [setCookie(fresh || bearer(req), c.to), qaCookie(me.admin ? fresh || bearer(req) : '')] : [qaCookie('')]);
      }
      if (r === 'doc') return docRoute(env, req, me, url);
      if (r === 'list') return listRoute(env, me, url);
      if (r === 'orders') return allOrders(env, me);
      if (r === 'pay' && req.method === 'POST') return pay(env, req, me);
      if (r === 'purge' && req.method === 'POST') return purgeRoute(env, req, me);
      if (r.startsWith('upload/')) return uploadRoute(env, req, me, url, r.slice(7));
      return bad('not_found', 404);
    } catch (e) {
      console.error(e);
      return bad(e.message === 'too_big' ? 'too_big' : 'server', e.status || 500);
    }
  },
  // daily (cron in wrangler.jsonc): deletes old drafts and materials past the retention period. Locally: wrangler dev --test-scheduled, then GET /__scheduled
  async scheduled(event, env, ctx) { ctx.waitUntil(runRetention(env, event.scheduledTime || now()).catch((e) => console.error('retention', e && e.message))); },
};
