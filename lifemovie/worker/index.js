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
    env.DB.prepare('CREATE TABLE IF NOT EXISTS diag (at INTEGER NOT NULL, ua TEXT, cc TEXT, data TEXT)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS sendlog_dest ON sendlog(dest, at)'),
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
async function readToken(env, req) {
  const h = req.headers.get('authorization') || '';
  const t = h.startsWith('Bearer ') ? h.slice(7) : '';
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
async function who(env, req) {
  const c = await readToken(env, req);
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
  const sent = await deliver(env, channel, to, code);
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
async function deliver(env, channel, to, code) {
  if (!env.ACTIVETRAIL_API_KEY) return false;
  const text = `קוד הכניסה שלך ל-LifeMovie: ${code}\nהקוד בתוקף ל-10 דקות.`;
  const headers = { authorization: env.ACTIVETRAIL_API_KEY, 'content-type': 'application/json', accept: 'application/json' };
  try {
    let r;
    if (channel === 'sms') {
      const profile = +(await atSetting(env, 'ACTIVETRAIL_SMS_PROFILE_ID')) || 0;
      const details = { name: 'LifeMovie login code', content: text, can_unsubscribe: false };
      if (profile) details.sms_sending_profile_id = profile; else details.from_name = (await atSetting(env, 'ACTIVETRAIL_SMS_FROM')) || 'LifeMovie';
      r = await fetch(AT + 'smscampaign/OperationalMessage', { method: 'POST', headers, body: JSON.stringify({ details, scheduling: { send_now: true }, mobiles: [{ phone_number: to }] }) });
    } else {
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
    if (st.length) await env.DB.batch(st);
  }
  // proof of the code on the order it was asked for (only the server writes this)
  const verified = { to, via, at: iso() };
  if (b.order && /^[A-Za-z0-9_-]{1,80}$/.test(b.order)) {
    const p = `clients/${uid}/orders/${b.order}`; const d = await getDoc(env, p);
    if (d) { const c = d.data.contact || {}; if (normPhone(c.phone) === to || String(c.email || '').trim().toLowerCase() === to) await putDoc(env, p, merge(d.data, { contact: { verified } })); }
  }
  const token = await makeToken(env, { uid, to });
  return J({ ok: true, token, uid, to, verified, admin: (await admins(env)).includes(to) });
}

/* ---------- payment ---------- */
// Until a provider is connected (PAY_MODE "mock") the order is marked paid without charging anyone.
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
  if (env.PAY_MODE !== 'mock') return bad('provider', 501);
  const amount = Math.max(0, Math.round(+((b.patch.payment || {}).amount) || 0));
  const payment = { status: 'paid', amount, ref: 'LM-' + rand(4).replace(/[-_]/g, 'X').toUpperCase().slice(0, 5), method: 'בדיקה (ללא חיוב)', at: iso(), mock: true };
  const patch = { ...b.patch }; delete patch.payment; delete patch.contact;
  const next = merge(o, { ...patch, status: 'materials', paidAt: iso(), payment });
  await putDoc(env, path, next);
  return J({ ok: true, payment });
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
  await runBatches(env, delPaths(env, [...files, 'studio/' + path.split('/')[3], path]));
  return files.length;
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
  return JSON.parse(JSON.stringify(n).replace(/lmdb:clients\/[A-Za-z0-9_-]+\/img\/[A-Za-z0-9_-]+/g, ''));
}
async function purgeMaterials(env, path, data, by) {
  const files = await ownFiles(env, path, data);
  const nPhotos = Object.values(data.photos || {}).filter((p) => p && !p.removed).length;
  const id = 'e' + rand(6).replace(/[-_]/g, 'x');
  const next = stripMaterials(data);
  next.materialsDeletedAt = iso(); next.updatedAt = next.materialsDeletedAt;
  next.timeline = { ...(isObj(data.timeline) ? data.timeline : {}), [id]: { id, at: next.materialsDeletedAt, type: 'purge', text: `החומרים המקוריים נמחקו (${nPhotos} תמונות, הסיפור, הקלטות וקבצים) והסרט הוסר מהאחסון, לפי מדיניות הפרטיות`, by } };
  await putDoc(env, path, next);
  await runBatches(env, delPaths(env, [...files, 'studio/' + path.split('/')[3]]));
  return files.length;
}

async function runRetention(env, at = now()) {
  await ensureSchema(env);
  const sum = { drafts: 0, purged: 0, files: 0, orphans: 0 };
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

/* ---------- load diagnostics (what a device reports while the page loads) ---------- */
async function diagNote(env, req, data) {
  await ensureSchema(env);
  const t = now();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO diag (at, ua, cc, data) VALUES (?, ?, ?, ?)').bind(t, (req.headers.get('user-agent') || '').slice(0, 300), (req.cf && req.cf.country) || '', data),
    env.DB.prepare('DELETE FROM diag WHERE at < ?').bind(t - 3 * 86400000),
  ]);
}

/* ---------- router ---------- */
export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (!url.pathname.startsWith('/api/')) {
      // page loads are noted (browser and country only, no address) to diagnose devices where the site does not open; kept 3 days
      if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html') && ctx) ctx.waitUntil(diagNote(env, req, 'req').catch(() => {}));
      return url.pathname.endsWith('.mp4') ? video(req, env) : env.ASSETS.fetch(req);
    }
    try {
      await ensureSchema(env);
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        const o = req.headers.get('origin');
        if (o && o !== url.origin) return bad('origin', 403);
      }
      const r = url.pathname.slice(5);
      if (r === 'hello') return J({ ok: true, app: 'lifemovie', pay: env.PAY_MODE, otpDev: env.OTP_DEV === '1', send: !!env.ACTIVETRAIL_API_KEY });
      if (r === 'diag' && req.method === 'POST') { await diagNote(env, req, (await req.text()).slice(0, 2000)); return J({ ok: true }); }
      if (r === 'anon' && req.method === 'POST') { const uid = 'a-' + rand(12).replace(/[-_]/g, 'x'); return J({ ok: true, uid, token: await makeToken(env, { uid }) }); }
      if (r === 'otp/send' && req.method === 'POST') return sendOtp(env, req);
      if (r === 'otp/verify' && req.method === 'POST') return verifyOtp(env, req);
      const me = await who(env, req);
      if (r === 'me') {
        const c = me.uid ? await readToken(env, req) : null;
        const fresh = c && c.to && now() - c.iat > 86400000 ? await makeToken(env, { uid: c.uid, to: c.to }) : null; // renew once a day
        return J({ ok: true, ...me, ...(fresh ? { token: fresh } : {}) });
      }
      if (r === 'doc') return docRoute(env, req, me, url);
      if (r === 'list') return listRoute(env, me, url);
      if (r === 'orders') return allOrders(env, me);
      if (r === 'pay' && req.method === 'POST') return pay(env, req, me);
      if (r === 'purge' && req.method === 'POST') return purgeRoute(env, req, me);
      return bad('not_found', 404);
    } catch (e) {
      console.error(e);
      return bad(e.message === 'too_big' ? 'too_big' : 'server', e.status || 500);
    }
  },
  // daily (cron in wrangler.jsonc): deletes old drafts and materials past the retention period. Locally: wrangler dev --test-scheduled, then GET /__scheduled
  async scheduled(event, env, ctx) { ctx.waitUntil(runRetention(env, event.scheduledTime || now()).catch((e) => console.error('retention', e && e.message))); },
};
