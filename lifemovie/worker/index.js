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

import { supportRoute } from './support.js';

const J = (body, status = 200, extra = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'strict-transport-security': 'max-age=31536000; includeSubDomains', ...extra } });
const bad = (msg, status = 400) => J({ ok: false, error: msg }, status);
const enc = new TextEncoder();
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64uStr = (s) => b64u(enc.encode(s));
const unb64uStr = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)));
const sha256 = async (s) => b64u(await crypto.subtle.digest('SHA-256', enc.encode(s)));
const eqStr = (a, b) => { a = String(a); b = String(b); if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return !d; };
const rand = (n = 12) => b64u(crypto.getRandomValues(new Uint8Array(n)));
const now = () => Date.now();
const iso = () => new Date().toISOString();
const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const merge = (a, b) => { const out = isObj(a) ? { ...a } : {}; for (const [k, v] of Object.entries(b || {})) { if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue; out[k] = isObj(v) && isObj(out[k]) ? merge(out[k], v) : v; } return out; };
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
// one JSON line per security event in the Worker's logs (Cloudflare Observability): logins, failures, studio steps, the SMS ceiling.
// Only a short hash of the phone / email is written, never the value or a code.
const secLog = async (event, f = {}) => { try { const o = { sec: event, at: iso(), ...f }; if (o.to) o.to = (await sha256('log:' + o.to)).slice(0, 10); console.log(JSON.stringify(o)); } catch (e) {} };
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
    // the site's own visit statistics (POST /api/t, read in the studio): no IP, no names, no order details
    env.DB.prepare('CREATE TABLE IF NOT EXISTS ev (at INTEGER NOT NULL, day TEXT NOT NULL, n TEXT NOT NULL, v TEXT NOT NULL, src TEXT NOT NULL, camp TEXT NOT NULL, dev TEXT NOT NULL, cc TEXT NOT NULL, ms INTEGER NOT NULL)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS ev_at ON ev(at)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS ev_v ON ev(v, at)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS evq (k TEXT PRIMARY KEY, n INTEGER NOT NULL, exp INTEGER NOT NULL)'),
  ]);
  schemaReady = true;
}

/* ---------- signed tokens ----------
 * SIGN_KEY (a Worker secret, set in Cloudflare) signs every login. Before it existed the key was made once and kept in D1 (meta sign_key):
 * that older key still opens customer logins made before the move, until LEGACY_KEY_UNTIL, so nobody is signed out. It never opens the studio,
 * and a customer login it opened is signed again with SIGN_KEY on the next visit. After that date the nightly run deletes it from D1.
 * Without SIGN_KEY everything runs on the D1 key, as before. */
const LEGACY_KEY_UNTIL = Date.parse('2027-03-01T00:00:00Z');
const hmacKey = (raw) => crypto.subtle.importKey('raw', enc.encode(raw), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
const keyCache = {};
const secretKey = (env) => (typeof env.SIGN_KEY === 'string' && env.SIGN_KEY.length >= 32 ? env.SIGN_KEY : '');
async function legacyKey(env, create) {
  if (keyCache.legacy) return keyCache.legacy;
  let raw = await meta(env, 'sign_key');
  if (!raw && create) { raw = rand(32); await env.DB.prepare('INSERT OR IGNORE INTO meta(k,v) VALUES(?,?)').bind('sign_key', raw).run(); raw = await meta(env, 'sign_key'); }
  return raw ? (keyCache.legacy = await hmacKey(raw)) : null;
}
async function signKey(env) {
  const k = secretKey(env);
  if (!k) return legacyKey(env, true);
  if (keyCache.raw !== k) { keyCache.raw = k; keyCache.secret = await hmacKey(k); }
  return keyCache.secret;
}
const sigOk = async (key, body, sig) => {
  if (!key) return false;
  const want = b64u(await crypto.subtle.sign('HMAC', key, enc.encode(body)));
  if (want.length !== sig.length) return false;
  let diff = 0; for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ sig.charCodeAt(i);
  return !diff;
};
async function makeToken(env, claims) {
  const body = b64uStr(JSON.stringify({ ...claims, iat: now() }));
  const sig = b64u(await crypto.subtle.sign('HMAC', await signKey(env), enc.encode(body)));
  return body + '.' + sig;
}
const bearer = (req) => { const h = req.headers.get('authorization') || ''; return h.startsWith('Bearer ') ? h.slice(7) : ''; };
// files are opened by <video>/<img>/download links, which cannot send a header: the same token rides in a cookie that only /f/ sees
// __Secure- names: the browser keeps such a cookie only if it came over HTTPS with Secure, so a page on plain HTTP cannot plant one.
// The old names (lm_t, lm_qa) are still read, and cleared whenever a new cookie is set.
const COOKIE = '__Secure-lm_t';
const cookieOf = (req, name) => { const m = (req.headers.get('cookie') || '').match(new RegExp('(?:^|;\\s*)' + name + '=([A-Za-z0-9_.-]+)')); return m ? m[1] : ''; };
const cookieTok = (req) => cookieOf(req, '__Secure-lm_t') || cookieOf(req, 'lm_t');
const setCookie = (token, to) => `${COOKIE}=${token}; Path=/f/; Max-Age=${(to ? 180 : 365) * 86400}; HttpOnly; Secure; SameSite=Lax`;
// the studio's check pages under /qa/ open only for an admin: a pages link sends no header, so an admin's token rides in a cookie that only /qa/ sees, for 12 hours
const QA_COOKIE = '__Secure-lm_qa';
const qaTok = (req) => cookieOf(req, '__Secure-lm_qa') || cookieOf(req, 'lm_qa');
const qaCookie = (token) => token ? `${QA_COOKIE}=${token}; Path=/qa/; Max-Age=${12 * 3600}; HttpOnly; Secure; SameSite=Lax` : `${QA_COOKIE}=; Path=/qa/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;
const OLD_COOKIES = ['lm_t=; Path=/f/; Max-Age=0; HttpOnly; Secure; SameSite=Lax', 'lm_qa=; Path=/qa/; Max-Age=0; HttpOnly; Secure; SameSite=Lax'];
const withCookies = (res, list) => { for (const c of [...list, ...OLD_COOKIES]) res.headers.append('set-cookie', c); return res; };
async function readToken(env, req, raw) {
  const t = raw != null ? raw : bearer(req);
  const [body, sig] = t.split('.');
  if (!body || !sig) return null;
  let legacy = false;
  if (!(await sigOk(await signKey(env), body, sig))) {
    if (!secretKey(env) || now() > LEGACY_KEY_UNTIL || !(await sigOk(await legacyKey(env, false), body, sig))) return null;
    legacy = true;
  }
  try {
    const c = JSON.parse(unb64uStr(body));
    // a login stays while it is used: /api/me renews it, so only 180 days without any visit ask for a new code
    const maxAge = c.to ? 180 * 86400000 : 365 * 86400000;
    if (!c.uid || now() - c.iat > maxAge) return null;
    if (legacy) { c.legacy = true; delete c.adm; }
    return c;
  } catch (e) { return null; }
}
async function admins(env) { try { return JSON.parse((await meta(env, 'admins')) || '[]').map(normTo); } catch (e) { return []; } }
/* The studio needs two steps: the one-time code (SMS / email) and then a 6-digit code from an authenticator app (TOTP).
 * The second step is asked within 15 minutes of the first, and the studio stays open for 12 hours; after that the same login
 * is an ordinary customer login until the app's code is given again. On the device (browser) that did the one-time code, the
 * app's code alone reopens the studio for 30 days after that code (a trusted device); then, or after 5 wrong app codes in a day,
 * the one-time code is asked again. Setting the app up always needs a fresh one-time code. The app's secret is made at the
 * first studio login (mfa/setup). */
const ADMIN_TTL = 12 * 3600000;
const MFA_FRESH = 15 * 60000;
const MFA_TRUST = 30 * 86400000;
const MFA_DAY_TRIES = 5;
const mfaDayFails = async (env, to) => (await env.DB.prepare('SELECT COUNT(*) n FROM sendlog WHERE dest=? AND at>?').bind('mfafail:' + to, now() - 86400000).first()).n;
// a listed login whose studio is not open: 'login' (a fresh one-time code first), 'need' (the app's code) or 'enroll' (set the app up)
async function mfaStep(env, c) {
  if (!c.lt) return 'login';
  const age = now() - c.lt; const has = !!(await meta(env, 'totp:' + c.to));
  if (age <= MFA_FRESH) return has ? 'need' : 'enroll';
  if (has && age <= MFA_TRUST && (await mfaDayFails(env, c.to)) < MFA_DAY_TRIES) return 'need';
  return 'login';
}
async function who(env, req, raw) {
  const c = await readToken(env, req, raw);
  if (!c) return { uid: null, to: null, admin: false };
  const listed = !!(c.to && (await admins(env)).includes(c.to));
  const admin = !!(listed && c.adm && now() - c.adm < ADMIN_TTL && now() >= c.adm - 60000);
  const me = { uid: c.uid, to: c.to || null, admin };
  // a listed phone without the second step: the page shows the right next step (a fresh code, or the app code, or setting the app up)
  if (listed && !admin) me.mfa = c.legacy ? 'login' : await mfaStep(env, c);
  return me;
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
// What a customer may change in their own order. Everything the studio or the server decides stays as it was:
//   - payment, the price paid for, proof of the code, delivery (the film), dates of delivery / deletion / SMS;
//   - the order's own id and owner come from its path, never from the body (the studio acts on what they say);
//   - after payment the package and extras are fixed (the price was paid for them);
//   - studio entries already on the timeline / outbox / requests / revisions cannot be edited (new ones may be added);
//   - the status moves only along the customer's own steps: draft, materials → new, review → delivered (approve) or revision.
const SERVER_KEYS = ['payment', 'paidAt', 'pricing', 'delivery', 'deliveredAt', 'archivedAt', 'materialsDeletedAt', 'filmExpiredAt', 'readySmsAt', 'familyOfferedAt', 'lastReminderAt', 'demo', 'deleteDoneAt', 'extraRounds', 'roundPayments', 'txDoc', 'productionAt'];
const PRICE_KEYS = ['pkg', 'extras', 'extraMinutes', 'extraQty'];
const KEEP_ENTRIES = ['timeline', 'outbox', 'requests', 'revisions'];
const CLIENT_STEPS = { draft: ['draft'], materials: ['new'], review: ['delivered', 'revision'] };
// text fields are text: an object or number where the pages expect a string breaks the studio's screens (or worse)
const asStr = (v) => (typeof v === 'string' ? v : v == null ? '' : typeof v === 'number' ? String(v) : '');
function cleanTypes(o) {
  for (const k of ['deadline', 'updatedAt', 'clientUpdatedAt', 'materialsSubmittedAt', 'deleteRequestedAt', 'code']) if (o[k] != null && typeof o[k] !== 'string') delete o[k];
  if (isObj(o.event)) { o.event = { ...o.event }; if (o.event.date != null && typeof o.event.date !== 'string') delete o.event.date; if (o.event.type != null) o.event.type = asStr(o.event.type); }
  if (o.extras !== undefined) o.extras = Array.isArray(o.extras) ? o.extras.filter((x) => typeof x === 'string') : [];
  if (o.pkg != null && typeof o.pkg !== 'string') delete o.pkg;
  if (isObj(o.story)) {
    const st = { ...o.story };
    if ('free' in st) st.free = asStr(st.free);
    for (const k of ['stations', 'people']) if (st[k] !== undefined) st[k] = isObj(st[k]) ? Object.fromEntries(Object.entries(st[k]).map(([a, b]) => [a, asStr(b)])) : {};
    if (isObj(st.doc)) st.doc = { ...st.doc, name: asStr(st.doc.name), text: asStr(st.doc.text) }; else if (st.doc !== undefined && st.doc !== null) st.doc = null;
    o.story = st;
  } else if (o.story !== undefined) delete o.story;
  if (isObj(o.hero)) { o.hero = { ...o.hero }; for (const k of ['name', 'nickname', 'about']) if (o.hero[k] != null) o.hero[k] = asStr(o.hero[k]); if (o.hero.aware != null && !['knows', 'surprise'].includes(o.hero.aware)) delete o.hero.aware; if (o.hero.traits !== undefined && !Array.isArray(o.hero.traits)) o.hero.traits = []; if (o.hero.people !== undefined && !Array.isArray(o.hero.people)) o.hero.people = []; }
  for (const k of ['photos', 'voices', ...KEEP_ENTRIES]) {
    if (o[k] === undefined) continue;
    if (!isObj(o[k])) { o[k] = {}; continue; }
    const m = {};
    for (const [id, e] of Object.entries(o[k])) {
      if (!isObj(e)) continue;
      const q = { ...e, id: asStr(e.id) || id };
      for (const f of ['text', 'note', 'reply', 'name', 'cat', 'kind', 'by', 'time', 'type', 'status', 'url', 'key']) if (q[f] != null) q[f] = asStr(q[f]);
      if (q.at != null && typeof q.at !== 'string' && typeof q.at !== 'number') delete q.at;
      // a revision round may list several changes: keep plain strings only, 20 at most
      if (k === 'revisions' && q.items !== undefined) q.items = Array.isArray(q.items) ? q.items.filter(isObj).slice(0, 20).map((x) => ({ time: asStr(x.time).slice(0, 12), text: asStr(x.text).slice(0, 2000) })).filter((x) => x.text) : [];
      m[id] = q;
    }
    o[k] = m;
  }
  return o;
}
// revision rounds: what the package includes (with the studio's overrides) plus rounds the customer bought
function roundsOf(o, cfg) {
  const pk = pkgOf(o && o.pkg, cfg);
  const included = pk && Number.isFinite(+pk.revisions) ? Math.max(0, Math.floor(+pk.revisions)) : 1;
  const allowed = included + Math.max(0, Math.floor(+(o && o.extraRounds) || 0));
  const used = isObj(o && o.revisions) ? Object.values(o.revisions).filter((r) => isObj(r)).length : 0;
  return { allowed, used, left: Math.max(0, allowed - used) };
}
// the price of an extra round is per package (catalog, with the studio's override); 0 means none is sold
function roundPrice(o, cfg) { const pk = pkgOf(o && o.pkg, cfg); const v = Math.round(+(pk && pk.roundPrice) || 0); return v > 0 && v <= 100000 ? v : 0; }

// The song for the film (orders with the paid "personal song" extra): the studio uploads and sends it.
// The customer may only approve the version they hear (the server writes when) or ask for one change per version, SONG_NOTES in all.
const SONG_NOTES = 3;
const NOTE_ID = /^[A-Za-z0-9_-]{1,40}$/;
function guardSong(prev, next) {
  const ps = prev && prev.song;
  if (!isObj(ps)) return undefined;
  const s = { ...ps };
  const c0 = ps.current && isObj(ps.versions) ? ps.versions[ps.current] : null;
  if (!isObj(c0) || c0.sent !== true || ps.approvedAt) return s;
  const ns = isObj(next && next.song) ? next.song : {};
  const had = isObj(ps.notes) ? ps.notes : {};
  if (ns.approvedAt) return { ...s, approvedAt: iso(), approvedVersion: ps.current };
  if (!isObj(ns.notes)) return s;
  const added = Object.entries(ns.notes).filter(([id]) => had[id] === undefined);
  const waiting = Object.values(had).some((n) => isObj(n) && n.version === ps.current); // one change per version: the next one comes with a new version
  if (added.length !== 1 || waiting || Object.keys(had).length >= SONG_NOTES) return s;
  const [id, n] = added[0]; const text = isObj(n) ? asStr(n.text).trim().slice(0, 2000) : '';
  if (!text || !NOTE_ID.test(id)) return s;
  return { ...s, notes: { ...had, [id]: { id, at: iso(), text, version: ps.current } } };
}

// The order's consent boxes (the site's legal texts, version in each entry): the server writes when each one changed.
// After payment the order's own consents stay as they were; marketing and the portfolio share may change any time.
const CONSENT_KEYS = ['terms_age', 'third_parties', 'sensitive', 'voice_recording', 'marketing', 'portfolio'];
const CONSENT_REQ = ['terms_age', 'third_parties', 'sensitive'];
const CONSENT_FREE = ['marketing', 'portfolio'];
function guardConsents(prev, next) {
  const pc = isObj(prev && prev.consents) ? prev.consents : {}; const nc = isObj(next && next.consents) ? next.consents : {};
  const paid = !!(prev && prev.payment && prev.payment.status === 'paid'); const out = {};
  for (const k of CONSENT_KEYS) {
    const p = isObj(pc[k]) ? pc[k] : null; const n = isObj(nc[k]) ? nc[k] : null;
    if (!n || (p && p.v === (n.v === true))) { if (p) out[k] = p; continue; }
    if (paid && p && p.v === true && !CONSENT_FREE.includes(k)) { out[k] = p; continue; }
    out[k] = { v: n.v === true, at: iso(), ver: asStr(n.ver).slice(0, 10) };
  }
  return out;
}
const consentsOk = (o) => CONSENT_REQ.every((k) => isObj(o && o.consents) && isObj(o.consents[k]) && o.consents[k].v === true);

// "The work begins" (terms 3.4): one update in the personal area, dated by the server, when the customer sends the materials and nothing
// is missing (or completes what was missing). It stays there, and it needs no notification setting: the terms promise it.
const STARTED_TEXT = 'קיבלנו את החומרים, והעבודה מתחילה. נעדכן כאן כשהסרט ייכנס להפקה.';
function markStarted(prev, out) {
  const had = isObj(prev && prev.outbox) ? prev.outbox : {}; const box = isObj(out.outbox) ? { ...out.outbox } : {};
  for (const [id, m] of Object.entries(box)) if (had[id] === undefined && isObj(m) && (m.kind === 'started' || id === 'mstarted')) delete box[id]; // only the server writes it
  const sent = Object.values(had).some((m) => isObj(m) && m.kind === 'started');
  const paid = !!(prev && prev.payment && prev.payment.status === 'paid');
  if (!sent && paid && ['materials', 'new'].includes(prev.status) && out.status === 'new' && out.materialsSubmittedAt && out.materialsSubmittedAt !== prev.materialsSubmittedAt) box.mstarted = { id: 'mstarted', at: iso(), channel: 'site', kind: 'started', text: STARTED_TEXT };
  if (Object.keys(box).length || isObj(out.outbox)) out.outbox = box;
}

function guardOrder(prev, next, ids) {
  const out = { ...next, id: ids.oid, clientId: ids.uid };
  for (const k of SERVER_KEYS) { if (prev && prev[k] !== undefined) out[k] = prev[k]; else delete out[k]; }
  const pv = prev && prev.contact && prev.contact.verified;
  if (isObj(out.contact)) { out.contact = { ...out.contact }; if (pv) out.contact.verified = pv; else delete out.contact.verified; }
  // a logged-in customer already proved their phone / email with a code: their own number on a new order needs no second code
  if (!pv && ids.to && isObj(out.contact) && (normPhone(out.contact.phone) === ids.to || String(out.contact.email || '').trim().toLowerCase() === ids.to)) {
    out.contact.verified = { to: ids.to, via: ids.to.includes('@') ? 'email' : 'sms', at: iso(), by: 'login' };
  }
  else if (out.contact !== undefined) out.contact = prev && prev.contact !== undefined ? prev.contact : {};
  const ps = prev ? prev.status : 'draft';
  const ok = (ps === next.status) || ((CLIENT_STEPS[ps] || []).includes(next.status) && !!prev) || (!prev && next.status === 'draft');
  out.status = ok ? next.status : ps;
  if (prev && (ps !== 'draft' || (prev.payment && prev.payment.status === 'paid'))) for (const k of PRICE_KEYS) { if (prev[k] !== undefined) out[k] = prev[k]; else delete out[k]; }
  if (prev) for (const k of KEEP_ENTRIES) if (isObj(prev[k])) out[k] = { ...(isObj(out[k]) ? out[k] : {}), ...prev[k] };
  { const sg = guardSong(prev, next); if (sg === undefined) delete out.song; else out.song = sg; }
  // a revision round: one new entry, sent while the film is in review, within the rounds the order has (package + bought)
  if (prev && isObj(out.revisions)) {
    const added = Object.keys(out.revisions).filter((id) => !(isObj(prev.revisions) && prev.revisions[id] !== undefined));
    const fits = added.length === 1 && ps === 'review' && out.status === 'revision' && roundsOf(prev, ids.cfg).left > 0;
    if (!fits) { for (const id of added) delete out.revisions[id]; if (ps === 'review' && out.status === 'revision') out.status = ps; }
  } else if (prev && ps === 'review' && out.status === 'revision') out.status = ps;
  // entries the customer adds: their own words only (answers to a request, a revision), with what the studio set kept
  if (prev) {
    if (isObj(out.requests) && isObj(next.requests)) for (const [id, r] of Object.entries(next.requests)) if (isObj(r) && isObj(prev.requests && prev.requests[id])) out.requests[id] = { ...prev.requests[id], ...(r.status === 'done' ? { status: 'done', doneAt: iso() } : {}), ...(typeof r.reply === 'string' ? { reply: r.reply.slice(0, 4000) } : {}) };
  }
  out.consents = guardConsents(prev, next);
  // a request to cancel (the terms, 6.1): once, after payment and before delivery; the server writes when
  if (prev && prev.cancelRequestedAt) out.cancelRequestedAt = prev.cancelRequestedAt;
  else if (prev && next.cancelRequestedAt && prev.payment && prev.payment.status === 'paid' && !['delivered', 'archived'].includes(ps)) out.cancelRequestedAt = iso();
  else delete out.cancelRequestedAt;
  // approving the film: the server writes when
  if (prev && ps === 'review' && out.status === 'delivered') { out.deliveredAt = iso(); out.delivery = { ...(isObj(prev.delivery) ? prev.delivery : {}), approvedAt: iso() }; }
  cleanTypes(out);
  markStarted(prev, out);
  // the customer downloaded the film: only the time, written by the server
  if (prev && isObj(prev.delivery) && !prev.delivery.downloadedAt && isObj(next.delivery) && next.delivery.downloadedAt) out.delivery = { ...out.delivery, downloadedAt: iso() };
  return out;
}

/* ---------- how much a visitor may store in the database ----------
   D1 has a fixed size for the whole site, so one visitor (or a script making visitors) must not be able to fill it.
   Anonymous visitors (before the code) keep only small drafts; photos go to file storage after login.
   A logged-in customer has a generous cap: photos normally live in R2, docs only hold text. */
const QUOTA = { anon: { doc: 300_000, docs: 12, bytes: 1_000_000, newPerIpHour: 60 }, account: { docs: 1500, bytes: 40_000_000 } };
async function docQuota(env, req, me, path, next, isNew) {
  const s = path.split('/');
  const anon = !me.to;
  if (anon && s[2] === 'img' && env.FILES) return bad('login', 401); // photos are for logged-in customers (as file uploads are)
  const size = JSON.stringify(next).length;
  const lim = anon ? QUOTA.anon : QUOTA.account;
  if (anon && size > lim.doc) return bad('too_big', 413);
  const root = 'clients/' + me.uid;
  const use = await env.DB.prepare('SELECT COUNT(*) AS n, IFNULL(SUM(LENGTH(data)),0) AS b FROM docs WHERE (path=? OR substr(path,1,?)=?) AND path<>?').bind(root, root.length + 1, root + '/', path).first();
  if (use.n + 1 > lim.docs || use.b + size > lim.bytes) return bad('quota', 413);
  if (anon && isNew) {
    const ip = req.headers.get('cf-connecting-ip') || 'x';
    const r = await env.DB.prepare('SELECT COUNT(*) AS n FROM sendlog WHERE dest=? AND at>?').bind('w:' + ip, now() - 3600000).first();
    if (r.n >= lim.newPerIpHour) return bad('rate', 429);
    await env.DB.prepare('INSERT INTO sendlog(dest,at) VALUES(?,?)').bind('w:' + ip, now()).run();
  }
  return null;
}

/* ---------- documents ---------- */
async function getDoc(env, path) { const r = await env.DB.prepare('SELECT data, updated FROM docs WHERE path=?').bind(path).first(); return r ? { data: JSON.parse(r.data), updated: r.updated } : null; }
// prev: the doc as read before this write (or null when it did not exist). With it, the write lands only if nobody
// changed the doc since that read, and the answer says whether it landed; without it, the write always lands.
async function putDoc(env, path, data, prev) {
  const s = JSON.stringify(data);
  if (s.length > MAX_DOC) { const e = new Error('too_big'); e.status = 413; throw e; }
  if (prev === undefined) {
    await env.DB.prepare('INSERT INTO docs(path,parent,data,updated) VALUES(?,?,?,?) ON CONFLICT(path) DO UPDATE SET data=excluded.data, parent=excluded.parent, updated=excluded.updated').bind(path, parentOf(path), s, now()).run();
    return true;
  }
  const r = prev
    ? await env.DB.prepare('UPDATE docs SET data=?, parent=?, updated=? WHERE path=? AND updated=?').bind(s, parentOf(path), Math.max(now(), prev.updated + 1), path, prev.updated).run()
    : await env.DB.prepare('INSERT INTO docs(path,parent,data,updated) VALUES(?,?,?,?) ON CONFLICT(path) DO NOTHING').bind(path, parentOf(path), s, now()).run();
  return !!(r && r.meta && r.meta.changes);
}
const busy = () => bad('busy', 409);
async function listDocs(env, parent) {
  const r = await env.DB.prepare('SELECT path, data, updated FROM docs WHERE parent=? ORDER BY path').bind(parent).all();
  return r.results.map((x) => ({ path: x.path, data: JSON.parse(x.data), updated: x.updated }));
}

// A customer's copy of an order leaves out versions the studio has not sent yet (audit F14): the page hid them, now the browser never gets them.
function forReader(me, path, data) {
  if (me.admin || !isOrder(path) || !isObj(data)) return data;
  const keep = (box, sent) => {
    if (!isObj(box) || !isObj(box.versions)) return box;
    const v = {}; for (const [k, x] of Object.entries(box.versions)) if (isObj(x) && sent(x)) v[k] = x;
    return { ...box, versions: v };
  };
  const out = { ...data };
  if (isObj(out.delivery)) out.delivery = keep(out.delivery, (x) => x.sent !== false);
  if (isObj(out.song)) out.song = keep(out.song, (x) => x.sent === true);
  return out;
}

async function docRoute(env, req, me, url) {
  const path = url.searchParams.get('path') || '';
  if (!PATH_RE.test(path)) return bad('path');
  if (req.method === 'GET') {
    if (!canRead(me, path)) return bad('forbidden', 403);
    const d = await getDoc(env, path);
    return J({ ok: true, exists: !!d, data: d ? forReader(me, path, d.data) : null, updated: d ? d.updated : 0 });
  }
  if (!canWrite(me, path)) return bad('forbidden', 403);
  if (req.method === 'DELETE') {
    if (!me.admin && isOrder(path)) { const d = await getDoc(env, path); if (d && d.data.status !== 'draft') return bad('forbidden', 403); }
    await env.DB.prepare('DELETE FROM docs WHERE path=?').bind(path).run();
    return J({ ok: true });
  }
  const body = await req.json().catch(() => null);
  if (!body || !isObj(body.data)) return bad('body');
  if (req.method !== 'PUT' && req.method !== 'PATCH') return bad('method', 405);
  // two saves at once (the studio and the customer, or two tabs) used to overwrite each other: each save now lands only
  // on the version it was built from, and is built again from the newer version when another save got there first
  for (let attempt = 0; attempt < 4; attempt++) {
    const r = await saveDoc(env, req, me, path, body);
    if (r !== 'retry') return r;
  }
  return busy();
}
async function saveDoc(env, req, me, path, body) {
  const prev = await getDoc(env, path);
  let next;
  if (req.method === 'PUT') next = body.data;
  else { if (!prev) return bad('missing', 404); next = merge(prev.data, body.data); }
  if (!me.admin && isOrder(path)) {
    const [, uid, , oid] = path.split('/');
    if (!prev && (await orderIdTaken(env, oid, path))) return bad('id', 409);
    const cfgDoc = prev ? await getDoc(env, 'config/main') : null;
    next = guardOrder(prev && prev.data, next, { uid, oid, to: me.to, cfg: cfgDoc ? cfgDoc.data : {} });
  }
  if (!me.admin) { const q = await docQuota(env, req, me, path, next, !prev); if (q) return q; }
  // the day the film entered production, by the server's clock: the customer sees it, and the cancellation table rests on it (terms 6.3).
  // Back at an earlier stage it is cleared, so the date always matches the stage on the page.
  if (me.admin && isOrder(path) && isObj(next)) {
    const p = (prev && prev.data) || {}; const early = ['draft', 'new', 'materials', 'script'].includes(next.status);
    let at = early ? undefined : p.productionAt;
    if (!at && next.status === 'production' && p.status !== 'production') at = iso();
    next = { ...next }; if (at) next.productionAt = at; else delete next.productionAt;
  }
  // the customer sees "a draft is deleted 30 days after the last change" from updatedAt: keep it equal to the row's time
  if (isOrder(path) && next.status === 'draft') next = { ...next, updatedAt: iso() };
  if (!(await putDoc(env, path, next, prev))) return 'retry';
  if (me.admin && isOrder(path)) await readySms(env, req, path, prev && prev.data, next);
  return J({ ok: true });
}

// The studio keeps its notes per order id (studio/<oid>), and the retention job deletes them with the order:
// so an order id belongs to one customer only. A new order may not take an id that another order, or a studio note, already has.
async function orderIdTaken(env, oid, path) {
  const r = await env.DB.prepare("SELECT 1 FROM docs WHERE path=? OR (parent LIKE 'clients/%/orders' AND substr(path, ?)=? AND path<>?) LIMIT 1")
    .bind('studio/' + oid, -(oid.length + 8), '/orders/' + oid, path).first();
  return !!r;
}

async function listRoute(env, me, url) {
  const parent = url.searchParams.get('path') || '';
  if (!PATH_RE.test(parent)) return bad('path');
  if (parent === 'clients' ? !me.admin : !canRead(me, parent + '/x')) return bad('forbidden', 403);
  return J({ ok: true, docs: (await listDocs(env, parent)).map((d) => ({ ...d, data: forReader(me, d.path, d.data) })) });
}

// every order of every customer, for the studio, in one request
async function allOrders(env, me) {
  if (!me.admin) return bad('forbidden', 403);
  const r = await env.DB.prepare("SELECT path, data, updated FROM docs WHERE path LIKE 'clients/%/orders/%' AND parent LIKE 'clients/%/orders'").all();
  return J({ ok: true, docs: r.results.map((x) => ({ path: x.path, data: JSON.parse(x.data), updated: x.updated })) });
}

/* ---------- one-time code ---------- */
// The code is kept as an HMAC with the server's signing key, so a copy of the database alone cannot be used to work it out
// (a plain hash of a 6-digit code falls to a quick search). A code made just before SIGN_KEY was set still checks with the old key.
const otpHash = async (env, key, to, code) => 'h1.' + b64u(await crypto.subtle.sign('HMAC', key, enc.encode('otp:' + to + ':' + code)));
async function otpMatch(env, stored, to, code) {
  if (!String(stored).startsWith('h1.')) return false;
  if (eqStr(await otpHash(env, await signKey(env), to, code), stored)) return true;
  const old = secretKey(env) ? await legacyKey(env, false) : null;
  return !!old && eqStr(await otpHash(env, old, to, code), stored);
}
async function sendOtp(env, req) {
  const b = await req.json().catch(() => ({}));
  const to = normTo(b.to); const channel = to.includes('@') ? 'email' : 'sms';
  if (channel === 'sms' ? !isMobile(to) : !isMail(to)) return bad('to');
  // a studio phone whose authenticator app is set up gets no SMS: the page asks for the app's code (verifyOtp appLogin).
  // After 5 wrong app codes in a day, or when the page asks for it (b.sms), the SMS goes out as for anyone.
  if (channel === 'sms' && !b.sms && (await admins(env)).includes(to) && (await meta(env, 'totp:' + to)) && (await mfaDayFails(env, to)) < MFA_DAY_TRIES) {
    await env.DB.prepare('INSERT INTO otp(dest,hash,exp,tries,sent) VALUES(?,?,?,0,?) ON CONFLICT(dest) DO UPDATE SET hash=excluded.hash, exp=excluded.exp, tries=0, sent=excluded.sent').bind(to, 'app', now() + 10 * 60000, now()).run();
    return J({ ok: true, channel: 'app' });
  }
  const ip = req.headers.get('cf-connecting-ip') || 'x';
  const hour = now() - 3600000;
  const day = now() - 86400000;
  // a phone / email that already has an account (or is the studio's) is "known": the daily ceiling below is only for new ones,
  // so a script that sends codes to random numbers cannot stop customers and the studio from logging in
  const known = (await admins(env)).includes(to) || !!(await (async () => { const b = 'clients/' + (await accountUid(to)); return env.DB.prepare('SELECT 1 FROM docs WHERE path>=? AND path<? LIMIT 1').bind(b, b + '0').first(); })());
  const [byDest, byPair, byIp, ipDay, all, last] = await Promise.all([
    env.DB.prepare('SELECT COUNT(*) n FROM sendlog WHERE dest=? AND at>?').bind(to, hour).first(),
    env.DB.prepare('SELECT COUNT(*) n FROM sendlog WHERE dest=? AND at>?').bind('pair:' + to + '|' + ip, hour).first(),
    env.DB.prepare('SELECT COUNT(*) n FROM sendlog WHERE dest=? AND at>?').bind('ip:' + ip, hour).first(),
    env.DB.prepare('SELECT COUNT(*) n FROM sendlog WHERE dest=? AND at>?').bind('ip:' + ip, day).first(),
    env.DB.prepare('SELECT COUNT(*) n FROM sendlog WHERE dest=? AND at>?').bind('all', day).first(),
    env.DB.prepare('SELECT sent FROM otp WHERE dest=?').bind(to).first(),
  ]);
  // one phone: 6 codes an hour, at most 3 of them from one address, so one sender cannot use up the owner's own requests
  if (byDest.n >= 6 || byPair.n >= 3 || byIp.n >= 10 || ipDay.n >= 30) return bad('rate', 429);
  // a ceiling for new phones / emails on the whole site, so a script with many addresses cannot run up the SMS bill (OTP_DAILY_CAP, default 300 a day)
  if (!known && all.n >= (parseInt(env.OTP_DAILY_CAP, 10) || 300)) { await secLog('otp_cap', { ip }); return bad('busy', 429); }
  if (last && now() - last.sent < 30000) return bad('wait', 429);
  const code = String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000));
  await env.DB.batch([
    env.DB.prepare('INSERT INTO otp(dest,hash,exp,tries,sent) VALUES(?,?,?,0,?) ON CONFLICT(dest) DO UPDATE SET hash=excluded.hash, exp=excluded.exp, tries=0, sent=excluded.sent').bind(to, await otpHash(env, await signKey(env), to, code), now() + 10 * 60000, now()),
    env.DB.prepare('INSERT INTO sendlog(dest,at) VALUES(?,?),(?,?),(?,?),(?,?)').bind(to, now(), 'pair:' + to + '|' + ip, now(), 'ip:' + ip, now(), known ? 'known' : 'all', now()),
    env.DB.prepare('DELETE FROM sendlog WHERE at<?').bind(now() - 86400000),
  ]);
  const sent = await deliver(env, channel, to, code, new URL(req.url).hostname);
  if (sent) return J({ ok: true, channel });
  if (env.OTP_DEV === '1') return J({ ok: true, channel, dev: code }); // until sending is connected: the page shows the code
  return bad('send', 502);
}

// Sends the code by SMS through ActiveTrail (operational message). Returns true when ActiveTrail accepted it. Email codes are off.
// Per ActiveTrail's API reference (webapi.mymarketing.co.il/api/docs): header "Authorization: <AppIdToken>";
//   SMS   POST api/smscampaign/OperationalMessage  {details:{name, from_name|sms_sending_profile_id, content}, scheduling:{send_now}, mobiles:[{phone_number}]}
// Settings: secret ACTIVETRAIL_API_KEY (Cloudflare dashboard, never in this file);
//   ACTIVETRAIL_SMS_FROM (up to 11 English letters, default "LifeMovie") or ACTIVETRAIL_SMS_PROFILE_ID. Email goes through Resend (sendEmail).
const AT = 'https://webapi.mymarketing.co.il/api/';
// the address in links the customer gets: the host the request came to, with www. dropped (the site has one address)
const siteHost = (req) => new URL(req.url).hostname.replace(/^www\./, '');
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
  const host = siteHost(req); const oid = path.split('/')[3];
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

/* Email through Resend (api.resend.com), from support@lifemovie.co.il only. Not ActiveTrail: the ActiveTrail account is
   shared with another business, and ActiveTrail adds that account's business details and an unsubscribe button to every
   email it sends, operational messages too. SMS stays on ActiveTrail.
   Settings: secret RESEND_API_KEY (Cloudflare dashboard, never in this file). The domain lifemovie.co.il is verified in Resend.
   The Idempotency-Key (Resend keeps it 24 hours) stops a retried request from sending the same email twice. */
const AT_FROM = 'support@lifemovie.co.il';
const MAIL_FROM = `LifeMovie <${AT_FROM}>`;
async function sendEmail(env, to, subject, html, key, text) {
  if (!env.RESEND_API_KEY || !isMail(to)) return false;
  const headers = { authorization: 'Bearer ' + env.RESEND_API_KEY, 'content-type': 'application/json' };
  if (key) headers['idempotency-key'] = String(key).slice(0, 200);
  try {
    const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers, body: JSON.stringify({ from: MAIL_FROM, to: [to], subject, html, ...(text ? { text } : {}), reply_to: AT_FROM }) });
    if (!r.ok) console.error('resend email', r.status, (await r.text()).slice(0, 300));
    return r.ok;
  } catch (e) { console.error('sendEmail', e); return false; }
}
// the transaction document by email: laid out in worker/dealmail.js; the text part is the same text as in the personal area (C.txText)
const dealText = (t, host, link) => { const C = globalThis.LM && globalThis.LM.C; return (C && C.txText ? C.txText(t, host) : '') + (link ? `\n\nלאזור האישי: ${link}` : '') + `\n\nשאלות? אפשר להשיב למייל הזה או לכתוב ל-${AT_FROM}.`; };

async function deliver(env, channel, to, code, host) {
  if (!env.ACTIVETRAIL_API_KEY) return false;
  try {
    if (channel === 'sms') return await atSms(env, to, /^[a-z0-9.-]+$/.test(host || '') ? smsText(code, host) : `קוד הכניסה שלך ל-LifeMovie: ${code}\nהקוד בתוקף ל-10 דקות.`, 'LifeMovie login code');
    return false; // login codes by email stay off: the site signs in by SMS or Google (privacy policy)
  } catch (e) { console.error('deliver', e); return false; }
}

async function verifyOtp(env, req) {
  const b = await req.json().catch(() => ({}));
  const to = normTo(b.to); const code = String(b.code || '').replace(/\D/g, '');
  const row = await env.DB.prepare('SELECT hash, exp, tries FROM otp WHERE dest=?').bind(to).first();
  if (!row || now() > row.exp) return J({ ok: false, reason: 'expired' });
  if (row.hash === 'app') return appLogin(env, req, to, code, b.order);
  // 5 wrong tries per code; in a day, 10 wrong tries for one phone / email from one address, and 50 from all addresses together
  // (a new code does not reset these). Guessing a 6-digit code stays hopeless, and someone else's wrong tries do not lock the owner out
  // unless they come from many addresses.
  const ip = req.headers.get('cf-connecting-ip') || 'x';
  const day = now() - 86400000;
  const [fails, pairFails] = await Promise.all([
    env.DB.prepare('SELECT COUNT(*) n FROM sendlog WHERE dest=? AND at>?').bind('fail:' + to, day).first(),
    env.DB.prepare('SELECT COUNT(*) n FROM sendlog WHERE dest=? AND at>?').bind('fail:' + to + '|' + ip, day).first(),
  ]);
  if (row.tries >= 5 || fails.n >= 50 || pairFails.n >= 10) return J({ ok: false, reason: 'tries' });
  if (!(await otpMatch(env, row.hash, to, code))) {
    await env.DB.batch([env.DB.prepare('UPDATE otp SET tries=tries+1 WHERE dest=?').bind(to), env.DB.prepare('INSERT INTO sendlog(dest,at) VALUES(?,?),(?,?)').bind('fail:' + to, now(), 'fail:' + to + '|' + ip, now())]);
    await secLog('login_fail', { to, ip });
    return J({ ok: false, reason: row.tries + 1 >= 5 || fails.n + 1 >= 50 || pairFails.n + 1 >= 10 ? 'tries' : 'wrong' });
  }
  await env.DB.prepare('DELETE FROM otp WHERE dest=?').bind(to).run();
  return finishLogin(env, req, to, to.includes('@') ? 'email' : 'sms', b.order);
}

// A studio phone signs in with its authenticator app's code alone (no SMS). Outside an order this opens the studio at once
// (12 hours); inside an order it is an ordinary login, so the order flow does not reload. 5 wrong codes in a day (any path)
// close this way until the next day: the page then sends an SMS, which is followed by the app's code as before.
async function appLogin(env, req, to, code, order) {
  const drop = () => env.DB.prepare('DELETE FROM otp WHERE dest=?').bind(to).run();
  const secret = (await admins(env)).includes(to) ? await meta(env, 'totp:' + to) : '';
  if (!secret) { await drop(); return J({ ok: false, reason: 'expired' }); }
  const fails = await mfaDayFails(env, to);
  if (fails >= MFA_DAY_TRIES) { await drop(); return J({ ok: false, reason: 'tries' }); }
  const hit = await totpHit(env, to, secret, code);
  if (!hit) {
    await env.DB.prepare('INSERT INTO sendlog(dest,at) VALUES(?,?)').bind('mfafail:' + to, now()).run();
    await secLog('mfa_fail', { to, app_login: true });
    if (fails + 1 >= MFA_DAY_TRIES) { await drop(); return J({ ok: false, reason: 'tries' }); }
    return J({ ok: false, reason: 'wrong' });
  }
  await env.DB.batch([env.DB.prepare('INSERT INTO meta(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').bind('totp_last:' + to, String(hit)), env.DB.prepare('DELETE FROM otp WHERE dest=?').bind(to)]);
  return finishLogin(env, req, to, 'app', order, [], !order);
}

// After a proven login (a one-time code, or Google): the account's id comes from the phone / email, so a Google login with the same
// email opens the same account as a code sent to that email. Drafts this browser saved before the login move into the account.
async function finishLogin(env, req, to, via, order, cookies = [], studio = false) {
  const ip = req.headers.get('cf-connecting-ip') || 'x';
  const uid = await accountUid(to);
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
      // the account's own orders and photos stay as they are: a draft from this browser never replaces one with the same id
      const keep = np !== 'clients/' + uid;
      st.push(env.DB.prepare(`INSERT INTO docs(path,parent,data,updated) VALUES(?,?,?,?) ON CONFLICT(path) DO ${keep ? 'NOTHING' : 'UPDATE SET data=excluded.data, updated=excluded.updated'}`).bind(np, parentOf(np), body, now()));
      st.push(env.DB.prepare('DELETE FROM docs WHERE path=?').bind(r.path));
    }
    st.push(env.DB.prepare('UPDATE files SET uid=? WHERE uid=?').bind(uid, prev.uid)); // stored files belong to the account now
    await env.DB.batch(st);
  }
  // proof of the code on the order it was asked for (only the server writes this)
  const verified = { to, via, at: iso() };
  if (order && /^[A-Za-z0-9_-]{1,80}$/.test(order)) {
    const p = `clients/${uid}/orders/${order}`; const d = await getDoc(env, p);
    if (d) { const c = d.data.contact || {}; if (normPhone(c.phone) === to || String(c.email || '').trim().toLowerCase() === to) await putDoc(env, p, merge(d.data, { contact: { verified } })); }
  }
  // lt = when this code was used: the studio's second step must follow within 15 minutes
  const token = await makeToken(env, { uid, to, lt: now(), ...(studio ? { adm: now() } : {}) });
  const listed = (await admins(env)).includes(to);
  await secLog(studio ? 'studio_open' : 'login', { to, ip, studio: listed, via });
  const mfa = listed && !studio ? ((await meta(env, 'totp:' + to)) ? 'need' : 'enroll') : undefined;
  return withCookies(J({ ok: true, token, uid, to, via, verified, admin: !!studio, ...(mfa ? { mfa } : {}) }), [setCookie(token, to), qaCookie(studio ? token : ''), ...cookies]);
}

/* ---------- login with Google (OpenID Connect, the server-side code flow) ----------
   Next to the one-time code, not instead of it. Settings (Cloudflare secrets): GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET of an OAuth
   client of type "Web application" in Google Cloud, with the redirect URI https://lifemovie.co.il/api/auth/google/callback.
   Without both, the button is not shown and these routes answer 404.
   1. GET  /api/auth/google/start?to=<page>  a signed state + nonce in a short cookie, then off to Google's sign-in.
   2. GET  /api/auth/google/callback         checks the state, trades the code for an ID token straight with Google (over TLS,
      so its signature need not be checked again: Google's OpenID guide), checks issuer, audience, expiry, nonce and a verified email,
      keeps the email under a one-use key for 2 minutes (only its hash is stored) in a cookie that only /api/auth/google/ sees,
      and sends the browser to /#google-<page>.
   3. POST /api/auth/google/claim            the page trades that cookie for the usual login answer (same as a code). The browser's
      token rides along as the header, so its drafts move into the account. Nothing secret ever shows in an address. */
const G_AUTH = 'https://accounts.google.com/o/oauth2/v2/auth';
const G_TOKEN = 'https://oauth2.googleapis.com/token';
const G_PATH = '/api/auth/google/';
const G_STATE = '__Secure-lm_gs';
const G_PASS = '__Secure-lm_gk';
const gOn = (env) => !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
const gCookie = (name, v, sec) => `${name}=${v}; Path=${G_PATH}; Max-Age=${v ? sec : 0}; HttpOnly; Secure; SameSite=Lax`;
const gTarget = (t) => /^(my|track-[A-Za-z0-9_-]{1,80}|draft-[A-Za-z0-9_-]{1,80}|studio(-[a-z]+)?(-[A-Za-z0-9_-]{1,80})?)$/.test(t || '') ? t : 'my';
const redirect = (loc, cookies = []) => { const r = new Response(null, { status: 302, headers: { location: loc, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' } }); for (const c of cookies) r.headers.append('set-cookie', c); return r; };
async function googleRoute(env, req, url, step) {
  if (!gOn(env)) return bad('not_found', 404);
  const host = siteHost(req);
  if (step === 'start' && req.method === 'GET') {
    const target = gTarget(url.searchParams.get('to'));
    // one address for the whole round trip: the cookie set here must come back to the callback Google returns to
    if (url.hostname !== host) return redirect(`https://${host}${G_PATH}start?to=${encodeURIComponent(target)}`);
    const st = { s: rand(24), n: rand(24), t: target, at: now() };
    const body = b64uStr(JSON.stringify(st));
    const sig = b64u(await crypto.subtle.sign('HMAC', await signKey(env), enc.encode('gstate:' + body)));
    const q = new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, redirect_uri: `https://${host}${G_PATH}callback`, response_type: 'code', scope: 'openid email', state: st.s, nonce: st.n, prompt: 'select_account' });
    return redirect(G_AUTH + '?' + q, [gCookie(G_STATE, body + '.' + sig, 600)]);
  }
  if (step === 'callback' && req.method === 'GET') {
    const clear = gCookie(G_STATE, '', 0);
    let st = null;
    try {
      const [body, sig] = cookieOf(req, G_STATE).split('.');
      const ok = body && sig && eqStr(b64u(await crypto.subtle.sign('HMAC', await signKey(env), enc.encode('gstate:' + body))), sig);
      if (ok) st = JSON.parse(unb64uStr(body));
    } catch (e) { st = null; }
    const target = gTarget(st && st.t);
    const fail = (why) => { console.error('google login', why); return redirect(`https://${host}/#google-fail-${target}`, [clear]); };
    if (!st || now() - st.at > 600000) return fail('state cookie');
    if (!eqStr(String(url.searchParams.get('state') || ''), st.s)) return fail('state');
    const code = url.searchParams.get('code');
    if (!code) return fail(url.searchParams.get('error') || 'no code'); // e.g. access_denied when the person cancels
    let idt;
    try {
      const r = await fetch(G_TOKEN, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
        body: new URLSearchParams({ code, client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, redirect_uri: `https://${host}${G_PATH}callback`, grant_type: 'authorization_code' }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.id_token) return fail('token ' + r.status + ' ' + String(j.error || '').slice(0, 60));
      idt = JSON.parse(unb64uStr(String(j.id_token).split('.')[1] || ''));
    } catch (e) { return fail('token exchange'); }
    const email = String(idt.email || '').trim().toLowerCase();
    if (!['https://accounts.google.com', 'accounts.google.com'].includes(idt.iss)) return fail('iss');
    if (idt.aud !== env.GOOGLE_CLIENT_ID) return fail('aud');
    if (!(idt.exp * 1000 > now())) return fail('exp');
    if (!st.n || idt.nonce !== st.n) return fail('nonce');
    if (idt.email_verified !== true && idt.email_verified !== 'true') return fail('email not verified');
    if (!isMail(email)) return fail('email');
    const key = rand(24);
    await env.DB.batch([
      env.DB.prepare('DELETE FROM meta WHERE k LIKE ? AND CAST(json_extract(v, \'$.exp\') AS INTEGER) < ?').bind('glogin:%', now()),
      env.DB.prepare('INSERT INTO meta(k,v) VALUES(?,?)').bind('glogin:' + (await sha256('glogin:' + key)), JSON.stringify({ to: email, exp: now() + 120000 })),
    ]);
    return redirect(`https://${host}/#google-${target}`, [clear, gCookie(G_PASS, key, 120)]);
  }
  if (step === 'claim' && req.method === 'POST') {
    const key = cookieOf(req, G_PASS);
    const clear = gCookie(G_PASS, '', 0);
    if (!key) return withCookies(J({ ok: false, reason: 'expired' }), [clear]);
    const k = 'glogin:' + (await sha256('glogin:' + key));
    const row = await env.DB.prepare('SELECT v FROM meta WHERE k=?').bind(k).first();
    await env.DB.prepare('DELETE FROM meta WHERE k=?').bind(k).run(); // one use
    let g = null; try { g = row && JSON.parse(row.v); } catch (e) { g = null; }
    if (!g || !(g.exp > now()) || !isMail(g.to || '')) return withCookies(J({ ok: false, reason: 'expired' }), [clear]);
    const b = await req.json().catch(() => ({}));
    return finishLogin(env, req, g.to, 'google', b.order, [clear]);
  }
  return bad('not_found', 404);
}

/* ---------- the studio's second step: a code from an authenticator app (TOTP, RFC 6238: SHA-1, 6 digits, 30 seconds) ---------- */
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const b32enc = (bytes) => { let bits = 0, val = 0, out = ''; for (const b of bytes) { val = (val << 8) | b; bits += 8; while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; } } if (bits > 0) out += B32[(val << (5 - bits)) & 31]; return out; };
const b32dec = (s) => { let bits = 0, val = 0; const out = []; for (const ch of String(s).replace(/=+$/, '').toUpperCase()) { const i = B32.indexOf(ch); if (i < 0) continue; val = (val << 5) | i; bits += 5; if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; } } return new Uint8Array(out); };
async function totpAt(secret, step) {
  const key = await crypto.subtle.importKey('raw', b32dec(secret), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const msg = new Uint8Array(8); let x = step; for (let i = 7; i >= 0; i--) { msg[i] = x & 255; x = Math.floor(x / 256); }
  const h = new Uint8Array(await crypto.subtle.sign('HMAC', key, msg)); const o = h[19] & 15;
  return String((((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]) % 1000000).padStart(6, '0');
}
// the step of a right app code (now, or 30 seconds either side), 0 if wrong or already used
async function totpHit(env, to, secret, code) {
  const step = Math.floor(now() / 30000); const last = parseInt((await meta(env, 'totp_last:' + to)) || '0', 10);
  if (code.length === 6) for (const d of [0, -1, 1]) { if (step + d > last && eqStr(await totpAt(secret, step + d), code)) return step + d; }
  return 0;
}
// only a listed phone / email whose one-time code was used in the last 15 minutes reaches these;
// the app's code (not its setup) is also taken from a trusted device (mfaStep 'need')
async function mfaCaller(env, req, trusted) {
  const c = await readToken(env, req);
  if (!c || !c.to || c.legacy || !(await admins(env)).includes(c.to) || !c.lt) return null;
  if (now() - c.lt <= MFA_FRESH) return c;
  return trusted && (await mfaStep(env, c)) === 'need' ? c : null;
}
const PENDING_TTL = 30 * 60000;
const otpUri = (secret) => `otpauth://totp/LifeMovie:studio?secret=${secret}&issuer=LifeMovie&algorithm=SHA1&digits=6&period=30`;
const pendingKey = (raw) => { let p = null; try { p = JSON.parse(raw || 'null'); } catch (e) {} return p && p.v === 2 && typeof p.s === 'string' && now() - p.at <= PENDING_TTL ? p : null; };
async function mfaSetup(env, req) {
  const c = await mfaCaller(env, req);
  if (!c) return bad('forbidden', 403);
  if (await meta(env, 'totp:' + c.to)) return bad('exists', 409); // set up once; to start over, delete meta totp:<phone> in D1
  // The same key until it is used or 30 minutes pass, so a reload, or coming back from the authenticator app,
  // shows the key that the app already holds. Keys made before this change (no v:2) are never used again.
  const p = pendingKey(await meta(env, 'totp_pending:' + c.to));
  if (p) return J({ ok: true, secret: p.s, uri: otpUri(p.s) });
  const secret = b32enc(crypto.getRandomValues(new Uint8Array(20)));
  await setMeta(env, 'totp_pending:' + c.to, JSON.stringify({ v: 2, s: secret, at: now() }));
  await secLog('mfa_setup', { to: c.to });
  return J({ ok: true, secret, uri: otpUri(secret) });
}
async function mfaVerify(env, req) {
  const c = await mfaCaller(env, req, true);
  if (!c) return bad('forbidden', 403);
  const fails = await env.DB.prepare('SELECT COUNT(*) n FROM sendlog WHERE dest=? AND at>?').bind('mfafail:' + c.to, now() - MFA_FRESH).first();
  if (fails.n >= 5) return J({ ok: false, reason: 'tries' });
  const b = await req.json().catch(() => ({}));
  const code = String(b.code || '').replace(/\D/g, '');
  let secret = await meta(env, 'totp:' + c.to); let pending = false;
  if (!secret) {
    const p = pendingKey(await meta(env, 'totp_pending:' + c.to));
    if (!p) return J({ ok: false, reason: 'setup' });
    secret = p.s; pending = true;
  }
  const hit = await totpHit(env, c.to, secret, code);
  if (!hit) {
    await env.DB.prepare('INSERT INTO sendlog(dest,at) VALUES(?,?)').bind('mfafail:' + c.to, now()).run();
    await secLog('mfa_fail', { to: c.to });
    return J({ ok: false, reason: fails.n + 1 >= 5 ? 'tries' : 'wrong' });
  }
  const st = [env.DB.prepare('INSERT INTO meta(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').bind('totp_last:' + c.to, String(hit))]; // a code works once
  if (pending) st.push(env.DB.prepare('INSERT INTO meta(k,v) VALUES(?,?)').bind('totp:' + c.to, secret), env.DB.prepare('DELETE FROM meta WHERE k=?').bind('totp_pending:' + c.to));
  await env.DB.batch(st);
  const token = await makeToken(env, { uid: c.uid, to: c.to, lt: c.lt, adm: now() });
  await secLog('studio_open', { to: c.to, setup: pending });
  return withCookies(J({ ok: true, token, uid: c.uid, to: c.to, admin: true }), [setCookie(token, c.to), qaCookie(token)]);
}

/* ---------- payment ---------- */
// PAY_MODE "off": the payment is closed (501 provider). "cardcom": Cardcom's payment page (see Cardcom below).
// "mock" (local tests only) marks the order paid without charging anyone.
const payOpen = (env) => env.PAY_MODE === 'mock' || env.PAY_MODE === 'cardcom';
async function pay(env, req, me) {
  if (!payOpen(env)) return bad('provider', 501); // payment closed until a provider is connected, before anything else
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
  if (!consentsOk(o)) return bad('consents', 409);
  if (!isMail(String((o.contact && o.contact.email) || '').trim().toLowerCase())) return bad('email', 409); // the receipt goes to this address
  if (env.PAY_MODE === 'cardcom') {
    const cfgDoc = await getDoc(env, 'config/main'); const price = priceOf(o, cfgDoc ? cfgDoc.data : {});
    if (!(price.total > 0) || price.total > 100000) return bad('price', 409);
    let lines = [{ label: `LifeMovie · ${price.pkgName || 'סרט'}`, price: price.base }, ...price.extras.map((e) => ({ label: e.label, price: +e.price || 0 }))];
    let total = price.total; let coupon = null;
    // the launch discount (js/catalog.js C.launch), by this server's clock when the payment page opens: the page that opened stays at its price
    const off = globalThis.LM.C.launchOff(price.total, now()); let launch = null;
    if (off) { total = price.total - off; lines = launchLines(lines, total); launch = { pct: globalThis.LM.C.launch.pct, off, until: new Date(globalThis.LM.C.launch.end).toISOString() }; }
    if (b.coupon) { // a coupon sets the price (the server's record, never the page's): only for the account it allows, used once
      coupon = await couponOf(env, me, b.coupon); if (!coupon) return bad('coupon', 409);
      // with the launch discount, the lower of the two prices wins and they never add up; a coupon that does not lower the price is not used
      if (coupon.price < total) { total = coupon.price; launch = null; lines = [{ label: `LifeMovie · ${price.pkgName || 'סרט'} · קופון`, price: total }]; } else coupon = null;
    }
    const mc = capiMeta(req, b.m); // the page's Meta cookies, only after "מאשר/ת": the Purchase goes from here once Cardcom approves
    return ccOpen(env, req, { kind: 'order', path, amount: total, lines, contact: o.contact, code: o.code, patch: payPatch(b.patch, total), ...(mc ? { mc } : {}),
      pricing: { base: price.base, extras: price.extras, total, ...(coupon ? { coupon: coupon.code, listTotal: price.total } : {}), ...(launch ? { launch, listTotal: price.total } : {}) } });
  }
  if (env.PAY_MODE !== 'mock') return bad('provider', 501);
  const amount = Math.max(0, Math.round(+((b.patch.payment || {}).amount) || 0));
  const payment = { status: 'paid', amount, ref: 'LM-' + rand(4).replace(/[-_]/g, 'X').toUpperCase().slice(0, 5), method: 'בדיקה (ללא חיוב)', at: iso(), mock: true };
  // the page's pay patch may add its timeline / outbox / pricing / deadline lines, never the studio's fields or another order's id
  const patch = { ...b.patch }; for (const k of [...SERVER_KEYS.filter((k) => k !== 'pricing'), ...PRICE_KEYS, 'contact', 'status', 'id', 'clientId']) delete patch[k];
  cleanTypes(patch);
  const next = merge(o, { ...patch, status: 'materials', paidAt: iso(), payment });
  const cfgDoc = await getDoc(env, 'config/main');
  next.txDoc = txDocOf(next, payment, cfgDoc ? cfgDoc.data : {});
  if (!(await putDoc(env, path, next, d))) return busy(); // a second press while the first was being saved
  // the transaction document goes out by email with a link to the personal area, once a real provider charges (never for a mock payment)
  if (env.PAY_MODE !== 'mock') await txDocMail(env, req, path, next);
  return J({ ok: true, payment, txDoc: next.txDoc });
}

// the order's lines at the launch price, whole shekels, adding up to the total (the last line takes the rounding); the first line says why
function launchLines(lines, total) {
  const list = lines.reduce((a, l) => a + (+l.price || 0), 0); if (!(list > 0)) return [{ label: lines[0] ? lines[0].label : 'LifeMovie', price: total }];
  let left = total; const pct = globalThis.LM.C.launch.pct;
  const out = lines.map((l, i) => { const p = i === lines.length - 1 ? left : Math.round((+l.price || 0) * total / list); left -= p; return { label: i === 0 ? `${l.label} · הנחת השקה ${pct}%` : l.label, price: p }; });
  return out.every((l) => l.price >= 0) ? out : [{ label: `${lines[0].label} · הנחת השקה ${pct}%`, price: total }];
}

/* ---------- the transaction document (legal/07): written once when the payment is approved, shown in the personal area ---------- */
const LEGAL_VER = '3.5';
function txDocOf(o, payment, cfg) {
  const C = globalThis.LM && globalThis.LM.C; const pk = pkgOf(o.pkg, cfg) || {}; const l = isObj(cfg && cfg.legal) ? cfg.legal : {};
  const c = isObj(o.contact) ? o.contact : {}; const pr = priceOf(o, cfg);
  const cs = isObj(o.consents) ? o.consents : {};
  return {
    ver: LEGAL_VER, at: iso(),
    biz: { name: asStr(l.bizName) || 'נועם ברששת', city: asStr(l.address) || 'נהריה', phone: asStr(l.phone) || '052-5867077', email: asStr(l.email) || 'support@lifemovie.co.il', osek: asStr(l.bizId).replace(/[^\d]/g, '') },
    orderNo: asStr(o.code), paidAt: payment.at, name: asStr(c.name).slice(0, 80), phone: asStr(c.phone).slice(0, 20), email: asStr(c.email).slice(0, 120),
    total: payment.amount, method: payment.method,
    pkgName: asStr(pk.name), minutes: asStr(pk.minutes), photos: +pk.photos || 0, revisions: +pk.revisions || 1,
    days: C && C.timeLabel ? C.timeLabel(pk.days) : asStr(pk.days), extras: pr.extras.map((e) => asStr(e.label)),
    narration: (pk.features || []).some((f) => f.includes('קריינות')), song: pr.extras.some((e) => e.id === 'song'),
    base: pr.base, items: pr.extras.map((e) => ({ label: asStr(e.label), price: +e.price || 0 })),
    marketing: !!(isObj(cs.marketing) && cs.marketing.v === true),
  };
}
// after a real payment: the transaction document by email, to the order's address (terms 3.3; the receipt comes from Cardcom)
async function txDocMail(env, req, path, o) {
  const to = String((o.contact && o.contact.email) || '').trim().toLowerCase(); if (!isMail(to)) return;
  const host = siteHost(req); const oid = path.split('/')[3];
  const link = /^[a-z0-9.-]+$/.test(host) && /^[A-Za-z0-9_-]{1,80}$/.test(oid) ? `https://${host}/#track-${oid}` : '';
  if (await sendEmail(env, to, `פרטי העסקה שלך ב-LifeMovie · הזמנה ${asStr(o.txDoc && o.txDoc.orderNo)}`, dealMail(o.txDoc || {}, host, link), 'txdoc-' + oid + '-' + asStr(o.txDoc && o.txDoc.orderNo), dealText(o.txDoc || {}, host, link))) {
    o.txDoc = { ...o.txDoc, mailAt: iso() }; await putDoc(env, path, o);
  }
}
// studio check (admins): a sample transaction document to support@lifemovie.co.il only, never to a customer
async function mailTest(env, req, me) {
  if (!me.admin) return bad('forbidden', 403);
  const cfgDoc = await getDoc(env, 'config/main');
  const t = txDocOf({ code: 'TEST-0000', pkg: 'classic', extras: [], contact: { name: 'בדיקה', phone: '050-0000000', email: AT_FROM }, consents: {} }, { at: iso(), amount: 1390, method: 'בדיקה (ללא חיוב)' }, cfgDoc ? cfgDoc.data : {});
  const ok = await sendEmail(env, AT_FROM, 'בדיקה: פרטי העסקה שלך ב-LifeMovie', dealMail(t, siteHost(req), ''), '', dealText(t, siteHost(req), ''));
  return J({ ok, to: AT_FROM, via: 'resend', key: !!env.RESEND_API_KEY });
}

/* ---------- Cardcom: the payment page and the receipt ----------
   PAY_MODE "cardcom". The server opens a Cardcom payment page (LowProfile, API v11) for the price it computes itself, and
   the customer pays on Cardcom's page; card details never reach this site. Neither the customer coming back
   (/api/cardcom/back, then /api/pay/check) nor Cardcom's webhook (/api/cardcom/hook) is proof of payment: each only makes
   the server ask Cardcom (GetLpResult) about a page this server opened, and the order is marked paid on Cardcom's answer
   alone, for the amount the page was opened for, once. meta 'cc:<LowProfileId>' keeps each page (what it pays for, the
   price, the page's timeline/outbox lines) and whether it was settled; meta 'ccl:<kind>:<order path>' lists an order's last pages.
   The receipt: Cardcom issues it on the same page (Document, type CARDCOM_DOC_TYPE, default "Receipt", without VAT, since
   LifeMovie is an exempt dealer) and emails it to the order's address. The deal-details email still goes from this site.
   Secrets (Cloudflare, never in the code): CARDCOM_TERMINAL, CARDCOM_API_NAME. Without them payment stays closed
   (503 provider_setup), unless CARDCOM_TEST is "1" (test copies only): Cardcom's public test terminal, nothing is charged. */
const CC = 'https://secure.cardcom.solutions/api/v11/';
const CC_TEST = { terminal: 1000, api: 'test2025' }; // Cardcom's public test terminal (their API guide)
const LP_RE = /^[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}$/;
const CC_KINDS = ['order', 'round'];
function ccCreds(env, test) {
  if (test) return env.CARDCOM_TEST === '1' ? { ...CC_TEST, test: true } : null;
  const t = String(env.CARDCOM_TERMINAL || '').trim(), a = String(env.CARDCOM_API_NAME || '').trim();
  if (/^\d{1,10}$/.test(t) && a) return { terminal: +t, api: a, test: false };
  return env.CARDCOM_TEST === '1' ? { ...CC_TEST, test: true } : null;
}
async function ccCall(method, body) {
  try {
    const r = await fetch(CC + method, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(body) });
    const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) {}
    if (!r.ok || !isObj(j)) { console.error('cardcom', method, r.status, ccText(j && (j.Description || j.title || j.Message) || t, 200)); return null; } // never the request: it holds the API name
    return j;
  } catch (e) { console.error('cardcom', method, e && e.message); return null; }
}
const ccText = (s, n) => asStr(s).replace(/[<>"\\\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const ccJson = (raw) => { try { const v = JSON.parse(raw || 'null'); return isObj(v) ? v : null; } catch (e) { return null; } };
const money2 = (n) => Math.round((+n || 0) * 100) / 100;
// what the page's pay patch may add once the payment is approved: its timeline / outbox lines and the deadline; the rest is the server's
function payPatch(src, total) {
  src = isObj(src) ? src : {}; const out = {};
  for (const k of ['timeline', 'outbox']) if (isObj(src[k])) out[k] = src[k];
  if (typeof src.deadline === 'string' && /^\d{4}-\d{2}-\d{2}/.test(src.deadline)) out.deadline = src.deadline.slice(0, 30);
  if (out.timeline) { const t = {}; for (const [id, e] of Object.entries(out.timeline)) t[id] = isObj(e) && e.type === 'paid' ? { ...e, text: `תשלום התקבל: ₪${total.toLocaleString('en-US')}` } : e; out.timeline = t; }
  cleanTypes(out);
  return out;
}

// opens a payment page: { kind, path, amount, lines: [{label, price}], contact, code, patch?, pricing? } -> { ok, url }
async function ccOpen(env, req, x) {
  const cr = ccCreds(env); if (!cr) return bad('provider_setup', 503);
  const origin = new URL(req.url).origin; const oid = x.path.split('/')[3];
  const amount = money2(x.amount);
  const c = isObj(x.contact) ? x.contact : {};
  const name = ccText(c.name, 50) || 'לקוח LifeMovie';
  const email = String(c.email || '').trim().toLowerCase(); const phone = normPhone(c.phone);
  let products = x.lines.filter((l) => +l.price > 0).map((l) => ({ Description: ccText(l.label, 100) || 'LifeMovie', Quantity: 1, UnitCost: money2(l.price), TotalLineCost: money2(l.price), IsVatFree: true }));
  if (Math.abs(products.reduce((a, p) => a + p.TotalLineCost, 0) - amount) > 0.001) products = [{ Description: ccText(x.lines[0] && x.lines[0].label, 100) || 'LifeMovie', Quantity: 1, UnitCost: amount, TotalLineCost: amount, IsVatFree: true }]; // the lines must add up to the charge
  const rv = `${x.kind}:${oid}:${rand(9).replace(/[-_]/g, 'x')}`; // comes back in Cardcom's answer and must match
  const back = (r) => `${origin}/api/cardcom/back?k=${x.kind}&o=${encodeURIComponent(oid)}&r=${r}`;
  const j = await ccCall('LowProfile/Create', {
    TerminalNumber: cr.terminal, ApiName: cr.api, Operation: 'ChargeOnly', Amount: amount, ISOCoinId: 1, Language: 'he',
    ReturnValue: rv, SuccessRedirectUrl: back('ok'), FailedRedirectUrl: back('fail'), WebHookUrl: `${origin}/api/cardcom/hook`,
    ProductName: ccText(x.kind === 'round' ? 'LifeMovie · סבב תיקונים נוסף' : `LifeMovie · הזמנה ${asStr(x.code)}`, 50),
    UIDefinition: { CardOwnerNameValue: name, ...(email ? { CardOwnerEmailValue: email } : {}), ...(phone ? { CardOwnerPhoneValue: phone } : {}) },
    AdvancedDefinition: { MinNumOfPayments: 1, MaxNumOfPayments: 1 }, // one payment (terms 3.2)
    Document: { DocumentTypeToCreate: ccText(env.CARDCOM_DOC_TYPE, 40) || 'Receipt', Name: name, Email: email, IsSendByEmail: true, IsVatFree: true, Language: 'he',
      Comments: ccText(`הזמנה ${asStr(x.code)}`, 250), Products: products },
  });
  const url = j && +j.ResponseCode === 0 ? asStr(j.Url) : '';
  let host = ''; try { host = new URL(url).hostname; } catch (e) {}
  if (!j || +j.ResponseCode !== 0 || !LP_RE.test(asStr(j.LowProfileId)) || !/^https:/.test(url) || !/(^|\.)cardcom\.(solutions|co\.il)$/.test(host)) {
    console.error('cardcom create', j ? `${j.ResponseCode} ${ccText(j.Description, 200)}` : 'no answer');
    return bad('provider_error', 502);
  }
  const lp = j.LowProfileId.toLowerCase();
  const rec = { kind: x.kind, path: x.path, amount, rv, terminal: cr.terminal, test: cr.test, at: iso(), ...(x.patch ? { patch: x.patch } : {}), ...(x.pricing ? { pricing: x.pricing } : {}), ...(x.mc ? { mc: x.mc } : {}) };
  const lk = `ccl:${x.kind}:${x.path}`; let list = []; try { list = JSON.parse((await meta(env, lk)) || '[]'); } catch (e) {}
  list = [lp, ...(Array.isArray(list) ? list : []).filter((v) => v !== lp)].slice(0, 5);
  await env.DB.batch([
    env.DB.prepare('INSERT INTO meta(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').bind('cc:' + lp, JSON.stringify(rec)),
    env.DB.prepare('INSERT INTO meta(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').bind(lk, JSON.stringify(list)),
  ]);
  return J({ ok: true, url });
}

// asks Cardcom what happened to a page this server opened, and records a payment once. -> { paid, known, retry? }
async function ccSettle(env, req, lp) {
  lp = String(lp || '').toLowerCase(); if (!LP_RE.test(lp)) return { known: false };
  const rec = ccJson(await meta(env, 'cc:' + lp)); if (!rec) return { known: false };
  if (rec.done) return { known: true, paid: !!rec.paid };
  const cr = ccCreds(env, rec.test);
  if (!cr || cr.terminal !== rec.terminal) { console.error('cardcom settle: no credentials for terminal', rec.terminal); return { known: true, paid: false, retry: true }; }
  const j = await ccCall('LowProfile/GetLpResult', { TerminalNumber: cr.terminal, ApiName: cr.api, LowProfileId: lp });
  if (!j) return { known: true, paid: false, retry: true };
  const t = isObj(j.TranzactionInfo) ? j.TranzactionInfo : null;
  const tid = String((t && (t.TranzactionId || t.TransactionId)) || j.TranzactionId || j.TransactionId || '').replace(/[^\d]/g, '');
  if (+j.ResponseCode !== 0 || !t || !tid || +tid === 0 || (t.ResponseCode != null && +t.ResponseCode !== 0)) return { known: true, paid: false }; // not paid (yet), or declined
  if (asStr(j.ReturnValue) !== rec.rv || (j.LowProfileId && asStr(j.LowProfileId).toLowerCase() !== lp) || (j.TerminalNumber && +j.TerminalNumber !== rec.terminal)) {
    console.error('cardcom settle: answer does not match the page', lp); return { known: true, paid: false };
  }
  const amount = money2(t.Amount != null ? t.Amount : j.Amount);
  const d0 = isObj(j.DocumentInfo) ? j.DocumentInfo : null;
  const docOk = d0 && (d0.ResponseCode == null || +d0.ResponseCode === 0) && (d0.DocumentNumber || d0.DocumentNo);
  const docUrl = d0 && /^https:\/\/[a-z0-9.-]*cardcom\.(solutions|co\.il)\//i.test(asStr(d0.DocumentUrl)) ? asStr(d0.DocumentUrl).slice(0, 400) : '';
  const receipt = docOk ? { type: ccText(d0.DocumentType, 40), number: ccText(d0.DocumentNumber || d0.DocumentNo, 30), ...(docUrl ? { url: docUrl } : {}) }
    : { error: ccText(d0 ? d0.Description || d0.ResponseCode : 'no document', 120) };
  if (!docOk) console.error('cardcom receipt not issued', lp, receipt.error);
  const last4 = ccText(t.Last4CardDigitsString || t.Last4CardDigits, 4).replace(/[^\d]/g, '');
  const brand = ccText(t.Brand || t.CardName || t.CardInfo, 30);
  const method = ['כרטיס אשראי', brand && !/^\d+$/.test(brand) ? brand : '', last4 ? '••' + last4 : ''].filter(Boolean).join(' ');
  const payment = { status: 'paid', provider: 'cardcom', amount, ref: ccText(t.ApprovalNumber, 20) || tid, tx: tid, lp, method, at: iso(), receipt, ...(rec.test ? { test: true } : {}) };
  const low = amount + 0.001 < rec.amount; // paid less than the page was opened for: the studio checks it
  if (low) console.error('cardcom: paid below the price', lp, amount, rec.amount);
  let mail = null, sold = null;
  for (let i = 0; i < 4 && rec.kind !== 'test'; i++) {
    const d = await getDoc(env, rec.path);
    if (!d) { console.error('cardcom: paid for a missing order', rec.path); break; }
    const o = d.data; let next;
    if (rec.kind === 'test') break; // the studio's ₪1 check: nothing on any order, the result stays in meta
    if (rec.kind === 'order') {
      if (o.payment && o.payment.lp === lp) break; // already recorded (the webhook and the page came at once)
      if (o.payment && o.payment.status === 'paid') {
        if (isObj(o.payment.duplicates) && o.payment.duplicates[lp]) break;
        next = merge(o, { payment: { duplicates: { [lp]: { amount, ref: payment.ref, tx: tid, at: iso() } } }, timeline: { ['tdup' + tid]: { id: 'tdup' + tid, at: iso(), type: 'paid', by: 'system', text: `התקבל תשלום כפול (${amount} ₪): להחזיר ללקוח` } } }); // a second page paid: kept for a refund
      } else if (low) next = merge(o, { payment: { ...payment, status: 'check', expected: rec.amount } });
      else {
        next = merge(o, { ...(rec.patch || {}), ...(o.status === 'draft' ? { status: 'materials' } : {}), ...(rec.pricing ? { pricing: rec.pricing } : {}), paidAt: iso(), payment });
        const cfgDoc = await getDoc(env, 'config/main');
        next.txDoc = txDocOf(next, payment, cfgDoc ? cfgDoc.data : {});
        if (rec.pricing && rec.pricing.coupon) { // the document shows the coupon as its own line, so the lines add up to what was paid
          const off = money2((rec.pricing.listTotal || 0) - amount);
          next.txDoc.items = [...(next.txDoc.items || []), { label: 'הנחת קופון ' + ccText(rec.pricing.coupon, 30), price: -off }];
        } else if (rec.pricing && isObj(rec.pricing.launch)) { // the launch discount, its own line, so the lines add up to what was paid
          const off = money2((rec.pricing.listTotal || 0) - amount);
          next.txDoc.items = [...(next.txDoc.items || []), { label: `הנחת השקה ${+rec.pricing.launch.pct || 10}%`, price: -off }];
        }
        mail = next; sold = { kind: 'order', o: next };
      }
    } else {
      const id = 'cc' + tid;
      if (isObj(o.roundPayments) && o.roundPayments[id]) break;
      const rp = { id, amount, ref: payment.ref, tx: tid, lp, at: iso(), method, receipt, ...(rec.test ? { test: true } : {}), ...(low ? { status: 'check', expected: rec.amount } : {}) };
      next = merge(o, {
        ...(low ? {} : { extraRounds: Math.max(0, Math.floor(+o.extraRounds || 0)) + 1 }), roundPayments: { [id]: rp },
        timeline: { ['t' + id]: { id: 't' + id, at: iso(), type: 'paid', by: 'client', text: low ? `תשלום על סבב תיקונים (${amount} ₪) נמוך מהמחיר: לבדיקה` : `נקנה סבב תיקונים נוסף (${amount} ₪)` } },
      });
      if (!low) sold = { kind: 'round', o: next };
    }
    if (await putDoc(env, rec.path, next, d)) break;
    mail = null; sold = null; // changed meanwhile: read again
  }
  if (!low && rec.pricing && rec.pricing.coupon) await couponUse(env, rec.pricing.coupon, rec.path, lp);
  await setMeta(env, 'cc:' + lp, JSON.stringify({ ...rec, patch: null, mc: null, done: iso(), paid: !low, tx: tid, ...(rec.kind === 'test' ? { amountPaid: amount, receipt, method } : {}) }));
  if (mail) await txDocMail(env, req, rec.path, mail);
  if (sold) await saleAlert(env, req, rec.path, sold.kind, sold.o, amount, !!rec.test);
  if (sold && sold.kind === 'order' && rec.mc) await capiSend(env, 'Purchase', 'order-' + String(sold.o.code || rec.path.split('/')[3]), rec.mc,
    { value: Math.max(0, Math.round(amount)), currency: 'ILS', content_type: 'product', content_ids: [String(sold.o.pkg || 'film')] }); // Meta, only after "מאשר/ת"
  return { known: true, paid: !low };
}

// Cardcom's server after a payment (it repeats the call until it gets 200). Body or query carry the page's LowProfileId.
async function ccHook(env, req, url) {
  if (env.PAY_MODE !== 'cardcom') return bad('provider', 501);
  let f = {};
  const ct = req.headers.get('content-type') || '';
  try {
    if (req.method === 'POST') {
      if (ct.includes('json')) f = (await req.json()) || {};
      else { const t = await req.text(); f = Object.fromEntries(new URLSearchParams(t)); if (!Object.keys(f).length) f = ccJson(t) || {}; }
    }
  } catch (e) { f = {}; }
  for (const [k, v] of url.searchParams) if (!(k in f)) f[k] = v;
  const key = Object.keys(isObj(f) ? f : {}).find((k) => /^(lowprofileid|lowprofilecode)$/i.test(k));
  const lp = key ? String(f[key]) : '';
  if (!LP_RE.test(lp)) return J({ ok: true, known: false });
  const r = await ccSettle(env, req, lp);
  return r.retry ? bad('retry', 502) : J({ ok: true });
}
// the customer's browser back from Cardcom's page: to the order page, which asks the server to check (no proof here)
function ccBack(url) {
  const oid = url.searchParams.get('o') || ''; const k = url.searchParams.get('k'); const ok = url.searchParams.get('r') === 'ok';
  if (k === 'test') return redirect('/#studio-settings'); // the studio's ₪1 check
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(oid) || !CC_KINDS.includes(k)) return redirect('/#my');
  return redirect(k === 'round' ? `/#${ok ? 'rpaid' : 'rpayfail'}-${oid}` : `/#${ok ? 'paid' : 'payfail'}-${oid}`);
}
// Coupons: meta 'coupon:<CODE>' = { price, admins?: true, usedAt? }, written by hand in D1 (no studio screen yet).
// A coupon sets the order's price; with admins it works only for an account the studio lists as an admin. Used once:
// it is marked used when Cardcom approves the payment, and checked again when a page is opened.
const couponCode = (c) => String(c || '').trim().toUpperCase().replace(/\s+/g, '');
async function couponOf(env, me, raw) {
  if (!globalThis.LM.C.couponsOn) return null; // coupons are off for now (js/catalog.js C.couponsOn)
  const code = couponCode(raw); if (!/^[A-Z0-9-]{3,30}$/.test(code) || !me.to) return null;
  const rec = ccJson(await meta(env, 'coupon:' + code)); if (!rec || rec.usedAt) return null;
  const price = money2(rec.price); if (!(price > 0) || price > 100000) return null;
  if (rec.admins && !(await admins(env)).includes(normTo(me.to))) return null;
  return { code, price };
}
async function couponUse(env, code, path, lp) {
  const rec = ccJson(await meta(env, 'coupon:' + code)) || {};
  await setMeta(env, 'coupon:' + code, JSON.stringify({ ...rec, usedAt: iso(), usedBy: path, lp }));
}
// the pay step asks whether a coupon works for this order, and the price it sets
async function couponCheck(env, req, me) {
  const b = await req.json().catch(() => null);
  if (!b || !/^[A-Za-z0-9_-]{1,80}$/.test(b.order || '')) return bad('body');
  if (!me.uid || !me.to) return bad('login', 401);
  const d = await getDoc(env, `clients/${me.uid}/orders/${b.order}`); if (!d) return bad('missing', 404);
  const c = await couponOf(env, me, b.code); if (!c) return J({ ok: true, valid: false });
  const cfgDoc = await getDoc(env, 'config/main'); const list = priceOf(d.data, cfgDoc ? cfgDoc.data : {}).total;
  const total = list - globalThis.LM.C.launchOff(list, now()); // with the launch discount the lower price wins (pay above)
  if (!(c.price < total)) return J({ ok: true, valid: false, launch: true }); // it would not lower the price
  return J({ ok: true, valid: true, code: c.code, total: c.price });
}
// The studio's ₪1 check of the real terminal (admins only): POST opens a ₪1 page whose receipt goes to support@ only;
// GET answers how the last check ended (asking Cardcom if it is still open). Nothing touches any order.
/* ---------- an alert to the studio when someone buys ----------
   Sent once Cardcom has approved a payment (ccSettle), for an order or an extra revision round: an email (Resend) and an
   SMS (ActiveTrail). The settings live in meta 'sale_alert' { on, email, phone } (studio only; config/main is public):
   with no address set, the email goes to the address behind support@ (meta support_to), and the SMS to the first mobile
   among the studio's admins. The alert holds the order number, package, amount, time and the customer's first name only. */
async function alertCfg(env) {
  const s = ccJson(await meta(env, 'sale_alert')) || {};
  const email = isMail(String(s.email || '').trim().toLowerCase()) ? String(s.email).trim().toLowerCase() : String((await meta(env, 'support_to')) || '').trim().toLowerCase();
  let phone = normPhone(s.phone || ''); if (!isMobile(phone)) phone = (await admins(env)).find((a) => isMobile(a)) || '';
  return { on: s.on !== false, sms: s.sms !== false, mail: s.mail !== false, email: isMail(email) ? email : '', phone, custom: { email: !!s.email, phone: !!s.phone } };
}
const ilTime = (d) => new Date(d).toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });
async function saleAlert(env, req, path, kind, o, amount, test, force) {
  try {
    const a = await alertCfg(env); if (!a.on && !force) return { sms: false, mail: false };
    const cfgDoc = await getDoc(env, 'config/main'); const pk = pkgOf(o.pkg, cfgDoc ? cfgDoc.data : {}) || {};
    const first = String((o.contact && o.contact.name) || '').trim().split(/\s+/)[0].replace(/[<>&"]/g, '').slice(0, 20);
    const what = kind === 'round' ? 'סבב תיקונים נוסף' : `חבילת ${asStr(pk.name) || 'סרט'}`;
    const sum = `₪${Number(amount).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
    const head = `${test ? 'בדיקה: ' : ''}${kind === 'round' ? 'נקנה סבב תיקונים' : 'הזמנה חדשה שולמה'} ב-LifeMovie`;
    const host = siteHost(req); const oid = path.split('/')[3];
    const link = /^[a-z0-9.-]+$/.test(host) && /^[A-Za-z0-9_-]{1,80}$/.test(oid || '') ? `https://${host}/#studio-order-${oid}` : '';
    const line = `${asStr(o.code)} · ${what} · ${sum} · ${ilTime(Date.now())}${first ? ' · ' + first : ''}`;
    const out = { sms: false, mail: false };
    if (a.sms && a.phone) out.sms = await atSms(env, a.phone, `${head}!\n${line}`, 'LifeMovie sale alert');
    if (a.mail && a.email) {
      const esc2 = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
      const html = `<div dir="rtl" style="font-family:Arial,sans-serif;font-size:16px;line-height:1.6;color:#152039"><p style="font-size:20px;font-weight:bold;margin:0 0 8px">${esc2(head)}</p>
        <p style="margin:0">מספר הזמנה: <b>${esc2(asStr(o.code))}</b><br>${esc2(what)}<br>סכום: <b>${esc2(sum)}</b><br>שעה: ${esc2(ilTime(Date.now()))}${first ? `<br>לקוח: ${esc2(first)}` : ''}</p>
        ${link ? `<p style="margin:16px 0 0"><a href="${esc2(link)}" style="color:#86600F">לפתוח את ההזמנה בסטודיו</a></p>` : ''}</div>`;
      out.mail = await sendEmail(env, a.email, `${head}: ${asStr(o.code)} · ${sum}`, html, force ? '' : `sale-${kind}-${oid}-${asStr(o.code)}-${amount}`, `${head}\n${line}${link ? '\n' + link : ''}`);
    }
    return out;
  } catch (e) { console.error('sale alert', e && e.message); return { sms: false, mail: false }; }
}
// the studio's settings for the alert (admins only): GET shows them (addresses partly hidden), POST saves, POST {test:true} sends a sample
const maskMail = (m) => (m ? m.replace(/^(.).*?(@.*)$/, '$1•••$2') : '');
const maskPhone = (p) => (p ? p.slice(0, 3) + '•••' + p.slice(-2) : '');
async function alertRoute(env, req, me) {
  if (!me.admin) return bad('forbidden', 403);
  if (req.method === 'POST') {
    const b = await req.json().catch(() => null); if (!isObj(b)) return bad('body');
    if (b.test) { const r = await saleAlert(env, req, 'clients/x/orders/test', 'order', { code: 'LM-TEST', pkg: 'classic', contact: { name: 'בדיקה' } }, 1390, true, true); return J({ ok: true, ...r }); }
    const cur = ccJson(await meta(env, 'sale_alert')) || {};
    const email = String(b.email == null ? cur.email || '' : b.email).trim().toLowerCase(); const phone = normPhone(b.phone == null ? cur.phone || '' : b.phone);
    if (email && !isMail(email)) return bad('email'); if (phone && !isMobile(phone)) return bad('phone');
    await setMeta(env, 'sale_alert', JSON.stringify({ on: b.on !== false, sms: b.sms !== false, mail: b.mail !== false, email, phone }));
  }
  const a = await alertCfg(env);
  return J({ ok: true, on: a.on, sms: a.sms, mail: a.mail, email: maskMail(a.email), phone: maskPhone(a.phone), custom: a.custom });
}

const CC_TEST_PATH = 'studio/x/cardcom/cctest';
async function payTest(env, req, me) {
  if (!me.admin) return bad('forbidden', 403);
  if (env.PAY_MODE !== 'cardcom') return bad('provider', 501);
  if (req.method === 'POST') return ccOpen(env, req, { kind: 'test', path: CC_TEST_PATH, amount: 1, lines: [{ label: 'בדיקת מערכת התשלום', price: 1 }], contact: { name: 'בדיקת מערכת LifeMovie', email: AT_FROM }, code: 'TEST' });
  let list = []; try { list = JSON.parse((await meta(env, `ccl:test:${CC_TEST_PATH}`)) || '[]'); } catch (e) {}
  const lp = Array.isArray(list) && list[0]; if (!lp) return J({ ok: true, state: 'none', terminal: !!ccCreds(env) });
  const r = await ccSettle(env, req, lp); const rec = ccJson(await meta(env, 'cc:' + lp)) || {};
  return J({ ok: true, state: r.paid ? 'paid' : r.retry ? 'unknown' : 'open', at: rec.at, amount: rec.amountPaid, receipt: rec.receipt || null, method: rec.method || '', test: !!rec.test });
}
// the page after coming back: settle this order's open pages, answer whether it is paid
async function payCheck(env, req, me) {
  const b = await req.json().catch(() => null);
  if (!b || !/^[A-Za-z0-9_-]{1,80}$/.test(b.order || '') || !CC_KINDS.includes(b.kind || 'order')) return bad('body');
  if (!me.uid || !me.to) return bad('login', 401);
  const kind = b.kind || 'order'; const path = `clients/${me.uid}/orders/${b.order}`;
  let list = []; try { list = JSON.parse((await meta(env, `ccl:${kind}:${path}`)) || '[]'); } catch (e) {}
  let paid = false, retry = false;
  if (env.PAY_MODE === 'cardcom') for (const lp of Array.isArray(list) ? list.slice(0, 5) : []) { const r = await ccSettle(env, req, lp); if (r.paid) paid = true; if (r.retry) retry = true; }
  if (kind === 'order') { const d = await getDoc(env, path); paid = !!(d && d.data.payment && d.data.payment.status === 'paid'); }
  return J({ ok: true, paid, ...(retry ? { retry: true } : {}) });
}

// An extra revision round, bought when the package's rounds are used up. The price is the studio's setting in
// config/main, never the page's; with no price set there is nothing to buy. Mock: marked paid without charging anyone.
async function payRound(env, req, me) {
  if (!payOpen(env)) return bad('provider', 501); // payment closed until a provider is connected, before anything else
  const b = await req.json().catch(() => null);
  if (!b || !/^[A-Za-z0-9_-]{1,80}$/.test(b.order || '')) return bad('body');
  if (!me.uid || !me.to) return bad('login', 401);
  const path = `clients/${me.uid}/orders/${b.order}`;
  const d = await getDoc(env, path);
  if (!d) return bad('missing', 404);
  const o = d.data;
  if (!(o.payment && o.payment.status === 'paid') || o.status !== 'review') return bad('state', 409);
  const cfgDoc = await getDoc(env, 'config/main'); const cfg = cfgDoc ? cfgDoc.data : {};
  const amount = roundPrice(o, cfg);
  if (!amount) return bad('price', 409);
  if (roundsOf(o, cfg).left > 0) return bad('left', 409);
  if (env.PAY_MODE === 'cardcom') return ccOpen(env, req, { kind: 'round', path, amount, lines: [{ label: `סבב תיקונים נוסף · הזמנה ${asStr(o.code)}`, price: amount }], contact: o.contact, code: o.code });
  if (env.PAY_MODE !== 'mock') return bad('provider', 501);
  const id = 'rp' + rand(6).replace(/[-_]/g, 'x');
  const ref = 'LM-' + rand(4).replace(/[-_]/g, 'X').toUpperCase().slice(0, 5);
  const n = Math.max(0, Math.floor(+o.extraRounds || 0)) + 1;
  const saved = await putDoc(env, path, merge(o, {
    extraRounds: n,
    roundPayments: { [id]: { id, amount, ref, at: iso(), method: 'בדיקה (ללא חיוב)', mock: true } },
    timeline: { ['t' + id]: { id: 't' + id, at: iso(), type: 'paid', by: 'client', text: `נקנה סבב תיקונים נוסף (${amount} ₪)` } },
  }), d);
  if (!saved) return busy(); // a double press buys one round, not two
  return J({ ok: true, extraRounds: n, amount });
}

/* ---------- retention: what is deleted, and when ----------
   Stored materials of an order: the order doc's own fields (story, hero texts, photo list, voice, greetings, uploads)
   and the binary files it points to. On this server a file is a doc of its own, clients/<uid>/img/<id>, referenced
   from the order as "lmdb:clients/<uid>/img/<id>". studio/<oid> holds the studio's script/notes made from the story.
     - unpaid drafts, 30 days after the last change: the whole order, its files and its studio doc are deleted;
     - delivered orders, retentionDays after delivery (tribute: always 14 days more, as the terms, the privacy policy and the
       deal document promise, also when the family was offered a download earlier): files, story, voice, greetings, uploads, studio doc and the film link are deleted; the order record stays
       (code, package, price, payment, dates, contact) for accounting, with materialsDeletedAt and a timeline event;
     - files nobody points to any more (removed from an order), 30 days old: deleted. */
const DAY = 86400000;
const DRAFT_DAYS = 30, TRIBUTE_GRACE = 14, RET_DEFAULT = 30, BATCH = 40, PER_RUN = 200;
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
  for (let i = 0; i < keys.length; i += 1000) { await env.FILES.delete(keys.slice(i, i + 1000)); if (env.BACKUP) await env.BACKUP.delete(keys.slice(i, i + 1000)); } // a deleted file leaves the backup too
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
    if (isObj(o.delivery.versions)) { n.delivery.versions = {}; for (const [k, v] of Object.entries(o.delivery.versions)) if (isObj(v)) n.delivery.versions[k] = { ...v, url: '', assetId: null, expired: true }; }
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
  if (secretKey(env) && at > LEGACY_KEY_UNTIL) await env.DB.prepare("DELETE FROM meta WHERE k='sign_key'").run(); // SIGN_KEY has taken over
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
  // b, c) delivered orders past the retention period (tribute: 14 more days, whether or not a download was offered)
  const rCut = new Date(at - ret * DAY).toISOString(), tCut = new Date(at - (ret + TRIBUTE_GRACE) * DAY).toISOString();
  const due = (await env.DB.prepare(`SELECT path, data FROM docs WHERE parent LIKE 'clients/%/orders'
      AND json_extract(data,'$.status') IN ('delivered','archived') AND json_extract(data,'$.materialsDeletedAt') IS NULL
      AND json_extract(data,'$.deliveredAt') IS NOT NULL AND json_extract(data,'$.deliveredAt')<?
      AND (IFNULL(json_extract(data,'$.event.type'),'')<>'tribute' OR json_extract(data,'$.deliveredAt')<?) LIMIT ?`).bind(rCut, tCut, PER_RUN).all()).results;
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
  if (env.FILES && env.BACKUP) sum.backedUp = await backupFiles(env, at);
  // payment pages never paid: the Meta details kept for their Purchase (rec.mc) go after 7 days (Meta takes no older event)
  const ccOld = (await env.DB.prepare(`SELECT k, v FROM meta WHERE k LIKE 'cc:%' AND v LIKE '%"mc":{%' LIMIT ?`).bind(PER_RUN).all()).results;
  for (const r of ccOld) { const rec = ccJson(r.v); if (rec && rec.mc && Date.parse(rec.at || '') < at - 7 * DAY) await setMeta(env, r.k, JSON.stringify({ ...rec, mc: null })); }
  // visit statistics: kept STATS_DAYS; the hourly counters expire after an hour
  sum.stats = (await env.DB.prepare('DELETE FROM ev WHERE at<?').bind(at - STATS_DAYS * DAY).run()).meta?.changes || 0;
  await env.DB.prepare('DELETE FROM evq WHERE exp<?').bind(at).run();
  console.log('retention', JSON.stringify({ retentionDays: ret, ...sum }));
  return sum;
}

/* Backup of customer files (audit F25). Only when a second bucket is bound as BACKUP (wrangler.jsonc); without it nothing runs.
   Each night copies finished files in upload order from where the last run stopped (meta 'backup_upto', the boundary file is copied again, which is harmless); files still being
   uploaded (under 2 hours old) wait for the next night. Deletions reach the backup through removeObjects, so the retention
   rules hold there too. */
const BACKUP_BATCH = 300, BACKUP_WALL = 8 * 60 * 1000;
async function backupFiles(env, at = now()) {
  const t0 = Date.now();
  const cur = +((await env.DB.prepare("SELECT v FROM meta WHERE k='backup_upto'").first()) || {}).v || 0;
  const rows = (await env.DB.prepare('SELECT id, created FROM files WHERE done=1 AND created>=? AND created<? ORDER BY created LIMIT ?').bind(cur, at - 2 * 3600000, BACKUP_BATCH).all()).results;
  let n = 0, upto = cur;
  for (const r of rows) {
    if (Date.now() - t0 > BACKUP_WALL) break;
    const obj = await env.FILES.get(r.id);
    if (obj) { await env.BACKUP.put(r.id, obj.body, { httpMetadata: obj.httpMetadata, customMetadata: obj.customMetadata }); n++; }
    upto = r.created;
  }
  if (upto > cur) await env.DB.prepare("INSERT INTO meta(k,v) VALUES('backup_upto',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").bind(String(upto)).run();
  return n;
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
import { pkgOf, priceOf } from './pricing.js';
import { dealMail } from './dealmail.js';
import { agentsRoute, isAgentPath } from './agents.js';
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
// What a file's first bytes say it is: 'image', 'av' (video or recording) or 'pdf'. Only the kind is checked against the declared
// type: phones label the same picture or clip differently (a .mov as video/mp4, an m4a as audio/mp4), and the kind is what matters.
const typeKind = (t) => (t.startsWith('image/') ? 'image' : t === 'application/pdf' ? 'pdf' : 'av');
function sniffKind(b) {
  const at = (o, str) => [...str].every((c, i) => b[o + i] === c.charCodeAt(0));
  if (b.length < 12) return '';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image';
  if (b[0] === 0x89 && at(1, 'PNG')) return 'image';
  if (at(0, 'RIFF') && at(8, 'WEBP')) return 'image';
  if (at(0, '%PDF-')) return 'pdf';
  if (['ftyp', 'moov', 'mdat', 'wide', 'free', 'skip', 'pnot'].some((t) => at(4, t))) return 'av'; // mp4, mov, m4a
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return 'av'; // webm
  if (at(0, 'OggS') || at(0, 'ID3') || at(0, 'ADIF') || (at(0, 'RIFF') && at(8, 'WAVE'))) return 'av';
  if (b[0] === 0xff && (b[1] & 0xe0) === 0xe0) return 'av'; // mp3 / aac frames
  return '';
}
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
    // the first bytes must be a picture, a video / recording or a PDF of the kind that was declared, so a page or script
    // dressed up as a photo is never stored (it would be served from this site's own address)
    const head = await env.FILES.get(id, { range: { offset: 0, length: 64 } });
    const kind = head ? sniffKind(new Uint8Array(await new Response(head.body).arrayBuffer())) : '';
    if (kind !== typeKind(row.type)) { await env.FILES.delete(id); await env.DB.prepare('DELETE FROM files WHERE id=?').bind(id).run(); await secLog('upload_type', { declared: row.type, found: kind || 'unknown' }); return bad('type', 415); }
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
    'strict-transport-security': 'max-age=31536000; includeSubDomains', 'cross-origin-resource-policy': 'same-origin',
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
  // the check pages carry their script inline (the site-wide CSP in _headers allows only script files)
  res.headers.set('content-security-policy', "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' data: blob:; connect-src 'self' data: blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"); res.headers.set('x-frame-options', 'DENY');
  return res;
}

/* ---------- Meta Conversions API: the browser pixel's events, also sent from this server ----------
 * Only for visitors who tapped "מאשר/ת" in the cookie banner (the page sends nothing here otherwise), and only what the privacy
 * policy lists for the pixel: the event (page view, order form opened, payment amount), the page without its #, the IP address,
 * the browser type, and Meta's own cookies _fbp / _fbc. Never names, phone, email, the story, photos or order details.
 * Each event carries the same event id as the browser pixel, so Meta counts it once. A paid order's Purchase goes from here once
 * Cardcom approves it (ccSettle), even if the customer's browser never comes back, with what the page sent at "pay" (pay(), rec.mc).
 * Off until the secret META_CAPI_TOKEN is set. META_CAPI_TEST (Events Manager > Test events) marks the events as test events. */
const META_DATASET = '1909761373603371'; // the same Meta Pixel (dataset) as js/consent.js
const CAPI_PAGE = new Set(['PageView', 'InitiateCheckout']);
const FBP_RE = /^fb\.[0-2]\.\d{10,14}\.\d{3,24}$/; const FBC_RE = /^fb\.[0-2]\.\d{10,14}\.[A-Za-z0-9_.-]{8,500}$/;
const capiUrl = (u) => { try { const x = new URL(String(u || '')); if (x.protocol !== 'https:' || !/^(www\.)?lifemovie\.co\.il$/.test(x.hostname)) return ''; x.hash = ''; return x.toString().slice(0, 1000); } catch (e) { return ''; } };
// what the page sent (its Meta cookies and the page), with this request's IP and browser type; null when nothing usable came
function capiMeta(req, m) {
  if (!isObj(m) || m.c !== 1) return null; // c:1 = the visitor tapped "מאשר/ת" (js/consent.js sends this only then)
  const ua = (req.headers.get('user-agent') || '').slice(0, 400); if (!ua || BOT_UA.test(ua)) return null;
  const ip = (req.headers.get('cf-connecting-ip') || '').slice(0, 64);
  return { ip, ua, url: capiUrl(m.url) || 'https://lifemovie.co.il/', ...(FBP_RE.test(m.fbp || '') ? { fbp: m.fbp } : {}), ...(FBC_RE.test(m.fbc || '') ? { fbc: m.fbc } : {}) };
}
async function capiSend(env, name, id, mc, custom) {
  if (!env.META_CAPI_TOKEN || !mc) return false;
  const ver = /^v\d{2}\.\d$/.test(env.META_CAPI_VER || '') ? env.META_CAPI_VER : 'v26.0';
  const ds = /^\d{6,20}$/.test(env.META_DATASET || '') ? env.META_DATASET : META_DATASET;
  const user_data = { client_user_agent: mc.ua, ...(mc.ip ? { client_ip_address: mc.ip } : {}), ...(mc.fbp ? { fbp: mc.fbp } : {}), ...(mc.fbc ? { fbc: mc.fbc } : {}) };
  const body = { data: [{ event_name: name, event_time: Math.floor(now() / 1000), event_id: id, action_source: 'website', event_source_url: mc.url, user_data, ...(custom ? { custom_data: custom } : {}) }],
    ...(/^TEST\w{1,20}$/.test(env.META_CAPI_TEST || '') ? { test_event_code: env.META_CAPI_TEST } : {}), access_token: env.META_CAPI_TOKEN };
  try {
    const r = await fetch(`https://graph.facebook.com/${ver}/${ds}/events`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(5000) });
    if (r.ok) return true;
    const t = await r.text().catch(() => ''); let e = null; try { e = JSON.parse(t).error; } catch (x) {}
    console.error('meta capi', name, r.status, e ? `${e.code} ${String(e.message || '').slice(0, 200)}` : t.slice(0, 200));
  } catch (e) { console.error('meta capi', name, e && e.message); }
  return false;
}
// POST /api/m from the page, after "מאשר/ת": { c:1, n: PageView|InitiateCheckout, id, url, fbp, fbc }
async function capiRoute(env, req) {
  const raw = await req.text(); if (raw.length > 2048) return bad('too_big', 413);
  let b; try { b = JSON.parse(raw); } catch (e) { return bad('json'); }
  if (!isObj(b) || !CAPI_PAGE.has(b.n) || !/^(pv|ic)-[A-Za-z0-9]{10,24}$/.test(b.id || '')) return new Response(null, { status: 204 });
  const u = capiUrl(b.url); if (!u) return new Response(null, { status: 204 });
  const r = new URL(u); if (r.pathname !== '/') return new Response(null, { status: 204 });
  const mc = capiMeta(req, b); if (!mc || !env.META_CAPI_TOKEN) return new Response(null, { status: 204 });
  // at most 60 an hour from one address (kept only as a one-way hash, for this count, for an hour)
  const t = now(); const k = 'mq:' + (await sha256('lm-mq:' + mc.ip + ':' + Math.floor(t / 3600000))).slice(0, 22);
  const q = await env.DB.prepare('INSERT INTO evq(k,n,exp) VALUES(?,?,?) ON CONFLICT(k) DO UPDATE SET n=n+excluded.n RETURNING n').bind(k, 1, t + 3600000).first();
  if (q && q.n > 60) return new Response(null, { status: 204 });
  await capiSend(env, b.n, b.id, mc);
  return new Response(null, { status: 204 });
}

/* ---------- the site's own statistics ----------
 * POST /api/t: the page sends a few named events (which page, which order step, which key click). Stored: the event name, the time,
 * where the visit came from (facebook / instagram / google / direct …, and the ad campaign name), the device type and the country.
 * Never the IP, names, phone, email, story, photos or order ids. A visit id (random, one per browser tab, nothing else in it) comes
 * only from visitors who tapped "מאשר/ת" in the cookie banner, so their path can be read in order; everyone else is counted only.
 * GET /api/stats?days=N: the studio's statistics page (admins only). Rows older than STATS_DAYS are deleted by the nightly job. */
const STATS_DAYS = 180;
const EV_NAMES = new Set(['visit', 'pv_home', 'pv_legal', 'pv_my', 'pv_track', 'cta_order', 'cta_pkg', 'cta_my', 'video_play', 'scroll_10', 'scroll_25', 'scroll_50', 'scroll_90',
  'stay_3', 'stay_10', 'stay_30', 'stay_60', 'stay_180', // seconds the site was open and in view
  'see_compare', 'see_clips', 'see_chapters', 'see_how', 'see_films', 'see_features', 'see_packages', 'see_faq', 'see_end', // the home page's sections, in their order
  'step_0_event', 'step_1_package_details', 'code_sent', 'code_ok', 'code_wrong', 'form_error_event', 'form_error_start', 'form_error_story', 'form_error_photos',
  'step_2_story', 'step_3_photos', 'photos_added', 'saved_for_later', 'step_4_payment', 'pay_clicked', 'pay_not_open', 'pay_failed', 'payment_done', 'help_open', 'help_sent']);
const EV_SRC = new Set(['facebook', 'instagram', 'google', 'whatsapp', 'tiktok', 'email', 'sms', 'other', 'direct']);
const FUNNEL = ['visit', 'order_start', 'step_1_package_details', 'code_sent', 'code_ok', 'step_2_story', 'step_3_photos', 'step_4_payment', 'pay_clicked', 'payment_done'];
// "started an order" is the form's first step: the event step, and before that step existed (Dec 2026) the package step
const EV_N = "CASE WHEN n='step_0_event' OR (n='step_1_package_details' AND at<(SELECT COALESCE(MIN(at),9e15) FROM ev WHERE n='step_0_event')) THEN 'order_start' ELSE n END AS n";
const ilDay = (t) => new Date(t).toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' }); // YYYY-MM-DD, Israel time
const devOf = (ua) => (/ipad|tablet|kindle|silk|(android(?!.*mobile))/i.test(ua) ? 'tablet' : /mobi|iphone|android/i.test(ua) ? 'mobile' : 'desktop');
const BOT_UA = /bot|crawl|spider|slurp|preview|facebookexternalhit|headless|lighthouse|python|curl|wget|node-fetch|axios/i;
async function track(env, req) {
  const ua = req.headers.get('user-agent') || '';
  if (!ua || BOT_UA.test(ua)) return new Response(null, { status: 204 });
  const raw = await req.text();
  if (raw.length > 4096) return bad('too_big', 413);
  let b; try { b = JSON.parse(raw); } catch (e) { return bad('json'); }
  const list = (Array.isArray(b && b.e) ? b.e : []).slice(0, 20).filter((x) => x && EV_NAMES.has(x.n));
  if (!list.length) return new Response(null, { status: 204 });
  // at most 900 events an hour from one address, about 50 visits: many phones share one address on a mobile network (the address is kept only as a one-way hash, for this count, for an hour)
  const t = now(); const ip = req.headers.get('cf-connecting-ip') || 'x';
  const k = 'ev:' + (await sha256('lm-ev:' + ip + ':' + Math.floor(t / 3600000))).slice(0, 22);
  const q = await env.DB.prepare('INSERT INTO evq(k,n,exp) VALUES(?,?,?) ON CONFLICT(k) DO UPDATE SET n=n+excluded.n RETURNING n').bind(k, list.length, t + 3600000).first();
  if (q && q.n > 900) return new Response(null, { status: 204 });
  const v = /^[A-Za-z0-9]{16}$/.test(b.v || '') ? b.v : '';
  const src = EV_SRC.has(b.src) ? b.src : 'other';
  const camp = String(b.camp || '').replace(/[^\w\u0590-\u05FF .-]/g, '').slice(0, 40);
  const cc = String((req.cf && req.cf.country) || '').replace(/[^A-Z]/g, '').slice(0, 2);
  const dev = devOf(ua); const day = ilDay(t);
  await env.DB.batch(list.map((x) => env.DB.prepare('INSERT INTO ev(at,day,n,v,src,camp,dev,cc,ms) VALUES(?,?,?,?,?,?,?,?,?)')
    .bind(t, day, x.n, v, src, camp, dev, cc, Math.max(0, Math.min(86400000, Math.round(+x.ms || 0))))));
  return new Response(null, { status: 204 });
}
const median = (a) => { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2); };
async function stats(env, me, url) {
  if (!me.admin) return bad('forbidden', 403);
  const days = Math.max(1, Math.min(STATS_DAYS, Math.round(+url.searchParams.get('days') || 30)));
  const from = now() - days * DAY;
  const all = (q, ...a) => env.DB.prepare(q).bind(from, ...a).all().then((r) => r.results);
  const [byName, bySrc, byDev, byCc, byCamp, daily, msRows, pathRows] = await Promise.all([
    all('SELECT n, COUNT(*) c FROM ev WHERE at>=? GROUP BY n'),
    all(`SELECT src, ${EV_N}, COUNT(*) c FROM ev WHERE at>=? AND ev.n IN ('visit','step_0_event','step_1_package_details','step_4_payment','payment_done') GROUP BY 1, 2`),
    all(`SELECT dev, ${EV_N}, COUNT(*) c FROM ev WHERE at>=? AND ev.n IN ('visit','step_0_event','step_1_package_details','payment_done') GROUP BY 1, 2`),
    all("SELECT cc, COUNT(*) c FROM ev WHERE at>=? AND n='visit' GROUP BY cc ORDER BY c DESC LIMIT 8"),
    all(`SELECT camp, src, ${EV_N}, COUNT(*) c FROM ev WHERE at>=? AND camp<>'' AND ev.n IN ('visit','step_0_event','step_1_package_details','payment_done') GROUP BY 1, 2, 3`),
    all(`SELECT day, ${EV_N}, COUNT(*) c FROM ev WHERE at>=? AND ev.n IN ('visit','step_0_event','step_1_package_details','payment_done') GROUP BY 1, 2 ORDER BY 1`),
    all("SELECT n, ms FROM ev WHERE at>=? AND ms>0 AND n IN ('step_0_event','step_1_package_details','code_ok','step_2_story','step_3_photos','step_4_payment','payment_done') ORDER BY at DESC LIMIT 20000"),
    all("SELECT rowid r, v, at, n, src, camp, dev, cc FROM ev WHERE at>=? AND v<>'' ORDER BY at DESC, rowid DESC LIMIT 3000"),
  ]);
  const ms = {}; for (const r of msRows) (ms[r.n] = ms[r.n] || []).push(r.ms);
  const visits = []; const seen = new Map();
  for (const r of pathRows) { let x = seen.get(r.v); if (!x) { if (seen.size >= 60) continue; x = { src: r.src, camp: r.camp, dev: r.dev, cc: r.cc, start: r.at, end: r.at, ev: [] }; seen.set(r.v, x); visits.push(x); } x.start = Math.min(x.start, r.at); x.ev.push([r.at, r.n, r.r]); }
  for (const x of visits) { x.ev.sort((a, b) => a[0] - b[0] || a[2] - b[2]); x.ev = x.ev.map(([at, n]) => [at, n]); }
  // today and yesterday by the Israel calendar day, whatever period is picked: visits (all, from Israel), orders started, payments,
  // yesterday up to this time of day too, and when the last visit came
  const t = now(); const dToday = ilDay(t); const dYest = ilDay(t - DAY);
  const tdRows = (await env.DB.prepare(`SELECT day, ${EV_N}, cc='IL' il, at<=? early, COUNT(*) c, MAX(at) last FROM ev WHERE at>=? AND day IN (?,?) AND ev.n IN ('visit','step_0_event','step_1_package_details','payment_done') GROUP BY 1, 2, 3, 4`)
    .bind(t - DAY, t - 3 * DAY, dToday, dYest).all()).results;
  const today = { day: dToday, visit: 0, il: 0, start: 0, paid: 0, last: 0 }; const yesterday = { day: dYest, visit: 0, il: 0, start: 0, paid: 0, sameTime: 0 };
  const KEY = { visit: 'visit', order_start: 'start', payment_done: 'paid' };
  for (const r of tdRows) {
    const o = r.day === dToday ? today : yesterday; const k = KEY[r.n]; if (!k) continue;
    o[k] += r.c; if (k === 'visit' && r.il) o.il += r.c;
    if (o === yesterday && k === 'visit' && r.early) o.sameTime += r.c;
    if (o === today && k === 'visit') today.last = Math.max(today.last, r.last || 0);
  }
  // today by source (visits, orders started, payments)
  today.src = {};
  for (const r of (await env.DB.prepare(`SELECT src, ${EV_N}, COUNT(*) c FROM ev WHERE at>=? AND day=? AND ev.n IN ('visit','step_0_event','step_1_package_details','payment_done') GROUP BY 1, 2`).bind(t - 2 * DAY, dToday).all()).results) {
    if (!KEY[r.n]) continue;
    const o = today.src[r.src] = today.src[r.src] || { visit: 0, start: 0, paid: 0 }; o[KEY[r.n]] += r.c;
  }
  const counts = Object.fromEntries(byName.map((r) => [r.n, r.c]));
  counts.order_start = daily.reduce((a, r) => a + (r.n === 'order_start' ? r.c : 0), 0);
  // the visits since the time and the sections are counted (Dec 2026): what their percentages are out of
  const seen0 = (await env.DB.prepare("SELECT MIN(at) t FROM ev WHERE n='stay_3'").first() || {}).t;
  const measured = seen0 ? (await env.DB.prepare("SELECT COUNT(*) c FROM ev WHERE n='visit' AND at>=?").bind(Math.max(from, seen0 - 60000)).first()).c : 0;
  return J({ ok: true, days, today, yesterday, measured, funnel: FUNNEL, counts, bySrc, byDev, byCc, byCamp, daily,
    stepMs: Object.fromEntries(Object.entries(ms).map(([n, a]) => [n, median(a)])), visits });
}

/* ---------- short links for posts and bios ----------
   lifemovie.co.il/ig, /fb, /tt open the home page with the network's utm tag, so js/stats.js counts the visit under it.
   Other query parameters ride along (/ig?utm_campaign=xmas). */
const SHORT = { '/ig': 'instagram', '/fb': 'facebook', '/tt': 'tiktok' };
function shortLink(url, source) {
  const q = new URLSearchParams(url.search); q.set('utm_source', source); if (!q.get('utm_medium')) q.set('utm_medium', 'social');
  return new Response(null, { status: 302, headers: { location: '/?' + q.toString(), 'cache-control': 'no-store' } });
}

/* ---------- router ---------- */
export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname.startsWith('/f/')) { try { return await fileGet(req, env, url); } catch (e) { console.error(e); return bad('server', 500); } }
    if (url.pathname.startsWith('/qa/')) { try { return await qaPage(req, env); } catch (e) { console.error(e); return bad('server', 500); } }
    { const sl = SHORT[url.pathname.toLowerCase().replace(/\/$/, '')]; if (sl) return shortLink(url, sl); }
    // the read-only interface for AI agents (worker/agents.js): the home page with its hints, /llms.txt, /mcp, /agents/v1, /.well-known.
    // If anything there fails, the home page is served as it always was.
    if (isAgentPath(url.pathname)) {
      try { await ensureSchema(env); const ag = await agentsRoute(req, env, url, { getDoc, now }); if (ag) return ag; }
      catch (e) { console.error('agents', e && e.message); if (url.pathname === '/' || url.pathname === '/index.html') return env.ASSETS.fetch(req); return bad('server', 500); }
    }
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
      if (r === 'hello') return J({ ok: true, app: 'lifemovie', files: !!env.FILES, now: now(), ...(gOn(env) ? { google: true } : {}) }); // only what the page needs to start (now: the launch banner's clock)
      if (r === 'anon' && req.method === 'POST') { const uid = 'a-' + rand(12).replace(/[-_]/g, 'x'); const token = await makeToken(env, { uid }); return withCookies(J({ ok: true, uid, token }), [setCookie(token, null), qaCookie('')]); }
      if (r === 't' && req.method === 'POST') return track(env, req);
      if (r === 'm' && req.method === 'POST') return capiRoute(env, req); // Meta Conversions API, only after "מאשר/ת"
      if (r === 'otp/send' && req.method === 'POST') return sendOtp(env, req);
      if (r === 'otp/verify' && req.method === 'POST') return verifyOtp(env, req);
      if (r.startsWith('auth/google/')) return googleRoute(env, req, url, r.slice(12));
      if (r === 'mfa/setup' && req.method === 'POST') return mfaSetup(env, req);
      if (r === 'mfa' && req.method === 'POST') return mfaVerify(env, req);
      if (r === 'cardcom/hook' && (req.method === 'POST' || req.method === 'GET')) return ccHook(env, req, url); // Cardcom's server, no login
      if (r === 'cardcom/back' && req.method === 'GET') return ccBack(url); // the customer's browser back from Cardcom's page
      const me = await who(env, req);
      if (r === 'me') {
        const c = me.uid ? await readToken(env, req) : null;
        // renew once a day (and at once for a login signed with the older key); the studio step is kept only while it is still open
        const keep = c ? { uid: c.uid, to: c.to, ...(c.lt ? { lt: c.lt } : {}), ...(me.admin ? { adm: c.adm } : {}) } : null;
        const fresh = c && (c.legacy || (c.to && now() - c.iat > 86400000)) ? await makeToken(env, keep) : null;
        // the cookie that opens files follows the token (pages loaded before files existed get it here)
        const res = J({ ok: true, ...me, ...(fresh ? { token: fresh } : {}) });
        return withCookies(res, c ? [setCookie(fresh || bearer(req), c.to), qaCookie(me.admin ? fresh || bearer(req) : '')] : [qaCookie('')]);
      }
      if (r === 'doc') return docRoute(env, req, me, url);
      if (r === 'list') return listRoute(env, me, url);
      if (r === 'orders') return allOrders(env, me);
      if (r === 'stats') return stats(env, me, url);
      if (r === 'support' && req.method === 'POST') return supportRoute(env, req, me, { J, bad, sha256, normPhone, isMobile, isMail, getDoc, iso, setting: (k) => atSetting(env, k) }); // the helper's message form (worker/support.js)
      if (r === 'mail/test' && req.method === 'POST') return mailTest(env, req, me);
      if (r === 'pay' && req.method === 'POST') return pay(env, req, me);
      if (r === 'pay/check' && req.method === 'POST') return payCheck(env, req, me);
      if (r === 'pay/test' && (req.method === 'POST' || req.method === 'GET')) return payTest(env, req, me);
      if (r === 'coupon' && req.method === 'POST') return couponCheck(env, req, me);
      if (r === 'alert' && (req.method === 'GET' || req.method === 'POST')) return alertRoute(env, req, me); // the studio's sale alert
      if (r === 'pay/round' && req.method === 'POST') return payRound(env, req, me);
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
