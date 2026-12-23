/* LifeMovie — service layer.
 * Every external dependency sits behind an adapter so the demo pieces can be swapped
 * for real providers without touching the UI:
 *   LM.data      shared database   (artifact db  |  local browser store)   → later: Supabase/Firestore + server API
 *   LM.storage   private files     (artifact assets | R2 via /api/upload, opened at /f/<id> | local data URLs)
 *   LM.pay       payments          (mock)                                  → later: Cardcom / Tranzila / Stripe
 *   LM.notify    updates shown in the personal area (order.outbox); only "film ready" also goes out, as an SMS from the server
 *   LM.ai        script writer     (local template engine | Claude)        → later: server-side LLM
 *   LM.files     downloads         (artifact downloads | <a download>)
 */
window.LM = window.LM || {};
(() => {
  const C = LM.C;
  const U = {};
  U.id = (p = '') => p + Date.now().toString(36).slice(-5) + Math.random().toString(36).slice(2, 7);
  U.now = () => new Date().toISOString();
  U.todayStr = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  U.parseDay = (s) => { if (!s) return null; const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  U.addDays = (s, n) => { const d = U.parseDay(s) || new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  // business days (terms 4.1): Sunday to Thursday, without the holidays and their eves. The holidays come from the Hebrew calendar:
  // Rosh Hashana, Yom Kippur, Sukkot, Shemini Atzeret, the first and last day of Pesach, Shavuot.
  const HOLY = { Tishri: [1, 2, 10, 15, 22], Nisan: [15, 21], Sivan: [6] };
  let hebFmt = null; try { hebFmt = new Intl.DateTimeFormat('en-u-ca-hebrew', { day: 'numeric', month: 'long', timeZone: 'UTC' }); } catch (e) { hebFmt = null; }
  const holy = (d) => { if (!hebFmt) return false; const p = hebFmt.formatToParts(new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), 12))); const m = (p.find((x) => x.type === 'month') || {}).value; const day = +(p.find((x) => x.type === 'day') || {}).value; return !!(HOLY[m] && HOLY[m].includes(day)); };
  U.isBizDay = (d) => { const w = d.getDay(); if (w === 5 || w === 6) return false; if (holy(d)) return false; const n = new Date(d); n.setDate(n.getDate() + 1); return !holy(n); };
  U.addBizDays = (s, n) => { const d = U.parseDay(s) || new Date(); let left = Math.max(0, n | 0); while (left > 0) { d.setDate(d.getDate() + 1); if (U.isBizDay(d)) left--; } return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  U.daysUntil = (s) => { const d = U.parseDay(s); if (!d) return null; const t = U.parseDay(U.todayStr()); return Math.round((d - t) / 86400000); };
  U.fmtDay = (s) => { const d = U.parseDay(s); return d ? d.toLocaleDateString('he-IL', { day: 'numeric', month: 'long', year: 'numeric' }) : '—'; };
  U.fmtShort = (s) => { const d = U.parseDay(s); return d ? d.toLocaleDateString('he-IL', { day: 'numeric', month: 'short' }) : '—'; };
  U.fmtTime = (iso) => { if (!iso) return ''; const d = new Date(iso); return d.toLocaleDateString('he-IL', { day: 'numeric', month: 'short' }) + ' · ' + d.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' }); };
  U.money = (n) => '₪' + Math.round(n || 0).toLocaleString('he-IL');
  U.ltr = (s) => `<bdi dir="ltr">${U.esc(s)}</bdi>`;
  // Hebrew text with Latin words in it (a name, an email, a brand): escape every part and isolate each Latin run,
  // so the Hebrew around it keeps its order and a final period stays at the end of the line
  U.bidi = (s) => String(s == null ? '' : s).split(/([A-Za-z](?:[A-Za-z0-9@._'’+/-]*[A-Za-z0-9])?(?:[ \t]+[A-Za-z0-9](?:[A-Za-z0-9@._'’+/-]*[A-Za-z0-9])?)*)/)
    .map((x, i) => (i % 2 ? `<bdi class="lt" dir="ltr">${U.esc(x)}</bdi>` : U.esc(x))).join('');
  U.esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  U.clone = (o) => JSON.parse(JSON.stringify(o ?? null));
  U.isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
  U.merge = (a, b) => { const out = U.isObj(a) ? { ...a } : {}; for (const k of Object.keys(b || {})) out[k] = U.isObj(b[k]) && U.isObj(out[k]) ? U.merge(out[k], b[k]) : b[k]; return out; };
  U.g = (hero, tpl) => String(tpl).replace(/\{([^|}]*)\|([^|}]*)(?:\|([^}]*))?\}/g, (_, m, f, pl) => (hero && hero.gender === 'f' ? f : hero && hero.gender === 'p' && pl != null ? pl : m));
  U.vals = (o) => Object.values(o || {}).filter((x) => x && !x.removed);
  U.sortBy = (arr, k, dir = 1) => arr.slice().sort((a, b) => ((a[k] || '') > (b[k] || '') ? dir : (a[k] || '') < (b[k] || '') ? -dir : 0));
  U.code = () => 'LM-' + String(new Date().getFullYear()).slice(2) + Math.random().toString(36).slice(2, 6).toUpperCase();
  // photos of visitors who may not upload files are kept as database docs: "lmdb:clients/<uid>/img/<id>"
  const GIF = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
  const imgCache = {}, imgWait = {};
  const DBIMG = /^lmdb:(clients\/[\w-]+\/img\/[\w-]+)$/;
  U.dbImgLoad = (path) => {
    if (imgCache[path]) return Promise.resolve(imgCache[path]);
    if (!imgWait[path]) imgWait[path] = (async () => {
      const s = await LM.data.db.doc(path).get(); const d = s.exists && s.data().data;
      if (!(typeof d === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(d))) throw new Error('noimg');
      imgCache[path] = d;
      document.querySelectorAll('img').forEach((i) => { if (i.getAttribute('src') === GIF + '#' + path) i.src = d; });
      return d;
    })().catch((e) => { delete imgWait[path]; throw e; });
    return imgWait[path];
  };
  U.dbImgPut = (path, data) => { imgCache[path] = data; };
  // async form for downloads / zip: always the real bytes
  U.fileUrl = async (u) => { const m = typeof u === 'string' && u.match(DBIMG); return m ? U.dbImgLoad(m[1]) : U.safeUrl(u); };
  U.safeUrl = (u) => { const m = typeof u === 'string' && u.match(DBIMG); if (m) { if (imgCache[m[1]]) return imgCache[m[1]]; if (LM.data && LM.data.db) U.dbImgLoad(m[1]).catch(() => {}); return GIF + '#' + m[1]; } return safeUrl0(u); };
  // only addresses the site itself makes: its own files, its own media, images/videos kept in the page. No outside hosts
  // (a customer could put any link in their order, and the studio opens orders), no "..", no javascript:/html data.
  const safeUrl0 = (u) => (typeof u === 'string' && !/\.\.|[\\\s]/.test(u) && (/^\/_blob\/[A-Za-z0-9_-]+$/.test(u) || /^\/f\/[A-Za-z0-9_-]{22}$/.test(u) || /^media\/[A-Za-z0-9_\/.-]+$/.test(u) || /^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+\/=]+$/.test(u) || /^data:video\/(mp4|webm);base64,[A-Za-z0-9+\/=]+$/.test(u) || /^blob:/.test(u)) ? u : '');
  LM.U = U;

  /* ---------------- local store (fallback + QA). Same surface as the artifact db subset we use. ---------------- */
  function LocalDB() {
    const KEY = 'lm-demo-db-v1';
    let mem = {};
    try { mem = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { mem = {}; }
    const listeners = new Set();
    let bc = null;
    try { bc = new BroadcastChannel('lm-demo'); bc.onmessage = () => { reload(); fire(); }; } catch (e) {}
    window.addEventListener('storage', (e) => { if (e.key === KEY) { reload(); fire(); } });
    function reload() { try { mem = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) {} }
    function persist() {
      try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch (e) { throw { code: 'quota_exceeded', message: 'local storage full' }; }
      try { bc && bc.postMessage(1); } catch (e) {}
      setTimeout(fire, 0);
    }
    function fire() { listeners.forEach((l) => { try { l(); } catch (e) { console.error(e); } }); }
    const snap = (path) => ({ id: path.split('/').pop(), exists: !!mem[path], data: () => (mem[path] ? U.clone(mem[path]) : undefined), metadata: { fromCache: false, hasPendingWrites: false } });
    function doc(path) {
      return {
        id: path.split('/').pop(), path,
        get: async () => snap(path),
        set: async (d) => { mem[path] = U.clone(d); persist(); },
        update: async (d) => { if (!mem[path]) throw { code: 'invalid_argument', message: 'missing' }; mem[path] = U.merge(mem[path], U.clone(d)); persist(); },
        delete: async () => { delete mem[path]; persist(); },
        onSnapshot: (next) => { const l = () => next(snap(path)); listeners.add(l); setTimeout(l, 0); return () => listeners.delete(l); },
        collection: (sub) => coll(path + '/' + sub),
      };
    }
    function coll(path) {
      const depth = path.split('/').length + 1;
      const docs = () => Object.keys(mem).filter((k) => k.startsWith(path + '/') && k.split('/').length === depth).sort().map(snap);
      const qs = () => { const d = docs(); return { docs: d, size: d.length, empty: !d.length, metadata: { fromCache: false, hasPendingWrites: false }, docChanges: () => [] }; };
      return {
        path, doc: (id) => doc(path + '/' + (id || U.id())),
        get: async () => qs(),
        onSnapshot: (next) => { const l = () => next(qs()); listeners.add(l); setTimeout(l, 0); return () => listeners.delete(l); },
        add: async (d) => { const r = doc(path + '/' + U.id()); await r.set(d); return r; },
      };
    }
    return { doc, collection: coll, _raw: () => mem, _reset: () => { mem = {}; persist(); } };
  }

  /* ---------------- Cloudflare store: the same surface, over /api (worker/index.js). Changes arrive by polling. ---------------- */
  const TOK = 'lm-token';
  const tokGet = () => { try { return localStorage.getItem(TOK) || CloudDB.mem || ''; } catch (e) { return CloudDB.mem || ''; } };
  const tokSet = (t) => { CloudDB.mem = t || ''; try { if (t) localStorage.setItem(TOK, t); else localStorage.removeItem(TOK); } catch (e) {} };
  function CloudDB() {
    async function call(method, url, body) {
      const r = await fetch('/api/' + url, { method, headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tokGet() }, body: body ? JSON.stringify(body) : undefined });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.ok === false) throw { code: j.error || 'unavailable', status: r.status, message: j.error || 'http ' + r.status };
      return j;
    }
    const watchers = new Set(); let timer = null;
    const kick = () => watchers.forEach((w) => w.poll());
    document.addEventListener('visibilitychange', () => { if (!document.hidden) kick(); });
    function watch(fetcher, next, err) {
      const w = { last: null, alive: true, busy: false };
      w.poll = async () => {
        if (w.busy) return; w.busy = true;
        try { const [key, val] = await fetcher(); if (w.alive && key !== w.last) { w.last = key; next(val); } }
        catch (e) { if (w.alive && err) err(e); }
        finally { w.busy = false; }
      };
      watchers.add(w); w.poll();
      if (!timer) timer = setInterval(() => { if (!document.hidden) kick(); }, 4000);
      return () => { w.alive = false; watchers.delete(w); };
    }
    const after = (p) => p.then((v) => { setTimeout(kick, 0); return v; });
    const q = (path) => encodeURIComponent(path);
    const snap = (path, exists, d) => ({ id: path.split('/').pop(), exists: !!exists, data: () => (exists ? U.clone(d) : undefined), metadata: { fromCache: false, hasPendingWrites: false } });
    const qs = (docs) => ({ docs, size: docs.length, empty: !docs.length, metadata: { fromCache: false, hasPendingWrites: false }, docChanges: () => [] });
    function doc(path) {
      const read = () => call('GET', 'doc?path=' + q(path));
      return {
        id: path.split('/').pop(), path,
        get: async () => { const j = await read(); return snap(path, j.exists, j.data); },
        set: (d) => after(call('PUT', 'doc?path=' + q(path), { data: d })),
        update: (d) => after(call('PATCH', 'doc?path=' + q(path), { data: d })),
        delete: () => after(call('DELETE', 'doc?path=' + q(path))),
        onSnapshot: (next, err) => watch(async () => { const j = await read(); return [j.exists + ':' + j.updated, snap(path, j.exists, j.data)]; }, next, err),
        collection: (sub) => coll(path + '/' + sub),
      };
    }
    function coll(path) {
      const list = async () => (await call('GET', 'list?path=' + q(path))).docs;
      const toQs = (ds) => qs(ds.map((d) => snap(d.path, true, d.data)));
      return {
        path, doc: (id) => doc(path + '/' + (id || U.id())),
        get: async () => toQs(await list()),
        onSnapshot: (next, err) => watch(async () => { const ds = await list(); return [ds.map((d) => d.path + ':' + d.updated).join('|'), toQs(ds)]; }, next, err),
        add: async (d) => { const r = doc(path + '/' + U.id()); await r.set(d); return r; },
      };
    }
    return { doc, collection: coll, call, kick, watch };
  }

  /* ---------------- data facade ---------------- */
  const data = {
    mode: 'local', db: null, uid: null, canWrite: true, isStudio: false, isOwner: false, assets: null, downloads: null, sample: null,
    ready: null, readyNote: '',
  };

  data.init = async () => {
    const devHost = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) && location.port !== '8787'; // 8787 = wrangler dev
    if (location.protocol !== 'file:' && !devHost && !(window.claude && typeof window.claude.use === 'function')) {
      let hello = null;
      // a first visit has no login yet: ask for a guest one at the same time as /api/hello, so the page waits one round trip, not two
      const early = tokGet() ? null : fetch('/api/anon', { method: 'POST', headers: { 'content-type': 'application/json' } }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
      try { const ac = new AbortController(); setTimeout(() => ac.abort(), 4000); const r = await fetch('/api/hello', { signal: ac.signal, cache: 'no-store' }); hello = r.ok ? await r.json() : null; } catch (e) {}
      if (hello && hello.app === 'lifemovie') return initCloudflare(hello, early);
      // on the live site the demo below would look like the real thing but keep orders only in this browser: say the site is unreachable instead
      if (/(\.workers\.dev|(^|\.)lifemovie\.co\.il)$/.test(location.hostname)) { data.mode = 'down'; data.down = true; return; }
    }
    let db = null, user = null;
    const local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) || location.protocol === 'file:';
    const t0 = Date.now();
    while (!local && !(window.claude && typeof window.claude.use === 'function') && Date.now() - t0 < 2500) await new Promise((r) => setTimeout(r, 50));
    const hasHost = !!(window.claude && typeof window.claude.use === 'function');
    if (hasHost) {
      try { [db, user] = await Promise.all([window.claude.use('db'), window.claude.use('user')]); } catch (e) { db = null; }
    }
    if (db) {
      data.mode = 'cloud'; data.db = db;
      try { data.uid = user ? await user.id() : null; } catch (e) { data.uid = null; }
      try { data.isStudio = !!(user && (await user.canEdit())); } catch (e) {}
      try { data.isOwner = !!(user && (await user.isOwner())); } catch (e) {}
      try { const cw = user ? await user.can('data.write') : null; data.canWrite = cw !== false; } catch (e) {}
      try { data.assets = await window.claude.use('assets'); } catch (e) {}
      try { data.downloads = await window.claude.use('downloads'); } catch (e) {}
      try { data.sample = await window.claude.use('sample'); } catch (e) {}
      if (!data.uid) { data.readyNote = 'noid'; }
    }
    // a visitor who may not write to the shared store (link only, or signed out) still gets the whole site:
    // everything runs and is saved in their own browser
    if (db && (!data.uid || !data.canWrite)) { db = null; data.readyNote = 'browser'; data.assets = null; }
    if (!db) {
      data.mode = 'local'; data.db = LocalDB();
      let id = null; try { id = localStorage.getItem('lm-demo-uid'); if (!id) { id = 'c-' + U.id(); localStorage.setItem('lm-demo-uid', id); } } catch (e) { id = 'c-session'; }
      data.uid = id; data.isStudio = true; data.canWrite = true;
      if (LM.seedLocal) await LM.seedLocal(data.db);
    }
  };

  async function initCloudflare(hello, early) {
    const db = CloudDB();
    data.mode = 'cloud'; data.backend = 'cf'; data.db = db; data.server = hello; data.canWrite = true;
    if (+hello.now > 0) data.clockOff = +hello.now - Date.now(); // the launch banner and price follow the server's clock, not the device's
    let me = null;
    if (tokGet()) { try { me = await db.call('GET', 'me'); } catch (e) { me = null; } }
    if (!me || !me.uid) { let a = early ? await early : null; if (!a || !a.ok || !a.token) a = await db.call('POST', 'anon'); tokSet(a.token); me = { uid: a.uid, to: null, admin: false }; }
    data.uid = me.uid; data.isStudio = !!me.admin; data.isOwner = !!me.admin;
    data.mfa = me.mfa || null; // a studio phone before its second step: 'login' (a fresh code first), 'need' (the app's code) or 'enroll' (set the app up)
    // the login shown on the page follows the server's token
    const s = LM.auth.session();
    if (me.token) tokSet(me.token); // the server renews a login that is in use
    if (me.to) LM.auth.setSession({ to: me.to, via: me.to.includes('@') ? 'email' : 'sms', at: U.now() });
    if (!me.to && s) LM.auth.setSession(null);
    LM.auth.provider = 'server'; LM.auth.endpoint = '/api';
    // the studio reads every order in one request
    data.watchAll = (cb, err) => db.watch(async () => { const j = await db.call('GET', 'orders'); return [j.docs.map((d) => d.path + ':' + d.updated).join('|'), j.docs.map((d) => { const s = d.path.split('/'); return { ...d.data, id: s[3], clientId: s[1] }; })]; }, cb, err);
    // the studio's second step (an authenticator app); on success the page reloads as the studio
    data.mfaSetup = () => db.call('POST', 'mfa/setup');
    data.stats = (days) => db.call('GET', 'stats?days=' + (+days || 30)); // the studio's statistics page (admins only)
    data.mailTest = () => db.call('POST', 'mail/test');
    data.alert = (body) => db.call(body ? 'POST' : 'GET', 'alert', body); // the studio's alert when someone buys (admins only)
    data.payTest = (open) => db.call(open ? 'POST' : 'GET', 'pay/test'); // the studio's ₪1 check of the Cardcom terminal (admins only) // a sample transaction email to support@lifemovie.co.il (admins only)
    data.mfaVerify = async (code) => {
      const r = await fetch('/api/mfa', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tokGet() }, body: JSON.stringify({ code }) });
      const j = await r.json().catch(() => ({}));
      if (j.ok && j.token) { tokSet(j.token); setTimeout(() => location.reload(), 30); }
      return { ok: !!j.ok, reason: j.reason || (r.status === 403 ? 'login' : 'server') };
    };
    // payment is recorded by the server, never by the page
    data.pay = async (oid, patch, coupon) => { const m = LM.track && LM.track.adMeta ? LM.track.adMeta() : null; const j = await db.call('POST', 'pay', { order: oid, patch, ...(coupon ? { coupon } : {}), ...(m ? { m } : {}) }); setTimeout(db.kick, 0); return j.url ? { redirect: j.url } : j.payment; }; // Cardcom answers with its payment page
    data.coupon = (oid, code) => db.call('POST', 'coupon', { order: oid, code }); // does a coupon work for this order, and its price
    // back from the payment page: the server asks Cardcom what happened and records the payment (never the page)
    data.payCheck = async (oid, kind) => { const j = await db.call('POST', 'pay/check', { order: oid, kind: kind || 'order' }); setTimeout(db.kick, 0); return j; };
    data.buyRound = async (oid) => { const j = await db.call('POST', 'pay/round', { order: oid }); setTimeout(db.kick, 0); return j.url ? { redirect: j.url } : j; };
    // stored files (R2): only when the server has the bucket; without it photos stay as docs and big files are not offered
    if (hello.files) data.assets = { upload: (blob, opts) => uploadFile(db, blob, opts), delete: (id) => db.call('POST', 'upload/delete', { id }) };
  }
  // a file goes up in parts of the size the server names; a part that fails is sent again (up to 3 times)
  const TYPE_BY_EXT = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', ogg: 'audio/ogg', pdf: 'application/pdf' };
  async function uploadFile(db, blob, opts = {}) {
    const name = String(opts.name || blob.name || 'file').slice(0, 120);
    const type = blob.type || TYPE_BY_EXT[(name.split('.').pop() || '').toLowerCase()] || '';
    const s = await db.call('POST', 'upload/start', { name, type, size: blob.size, for: opts.for || undefined });
    const parts = [];
    try {
      for (let n = 1; n <= s.parts; n++) {
        const chunk = blob.slice((n - 1) * s.partSize, Math.min(blob.size, n * s.partSize));
        let j = null;
        for (let tries = 1; !j; tries++) {
          try {
            const r = await fetch(`/api/upload/part?id=${s.id}&n=${n}`, { method: 'PUT', headers: { authorization: 'Bearer ' + tokGet() }, body: chunk });
            const b = await r.json().catch(() => ({}));
            if (r.ok && b.etag) j = b; else if (r.status < 500 || tries >= 3) throw new Error(b.error || 'part');
          } catch (e) { if (tries >= 3) throw e; await new Promise((ok) => setTimeout(ok, 1500 * tries)); }
        }
        parts.push({ n, etag: j.etag });
        if (opts.onProgress) opts.onProgress(Math.min(1, (n * s.partSize) / blob.size));
      }
      const f = await db.call('POST', 'upload/finish', { id: s.id, parts });
      return { id: s.id, sizeBytes: f.size, url: f.url };
    } catch (e) { db.call('POST', 'upload/delete', { id: s.id }).catch(() => {}); throw e; }
  }
  // after a login with a code: the account's id and token replace the anonymous ones
  data.setAccount = (a) => {
    if (data.backend !== 'cf' || !a || !a.token) return;
    const wasAdmin = data.isStudio;
    tokSet(a.token); data.uid = a.uid; data.mfa = a.mfa || null;
    if (!!a.admin !== wasAdmin) { setTimeout(() => location.reload(), 30); return; }
    mineSubs.forEach((m) => { m.unsub && m.unsub(); m.start(); });
  };
  data.signOut = () => { tokSet(''); };
  const mineSubs = [];

  const orderPath = (clientId, oid) => `clients/${clientId}/orders/${oid}`;
  data.orderPath = orderPath;

  // customer: my orders
  data.watchMine = (cb, err) => {
    if (!data.uid) { cb([]); return () => {}; }
    const m = { start: () => { m.unsub = data.db.collection(`clients/${data.uid}/orders`).onSnapshot((s) => cb(s.docs.filter((d) => d.exists).map((d) => ({ ...d.data(), id: d.id, clientId: data.uid }))), err); } };
    m.start(); mineSubs.push(m);
    return () => { m.unsub && m.unsub(); mineSubs.splice(mineSubs.indexOf(m), 1); };
  };
  data.createOrder = async (o) => {
    o.clientId = data.uid;
    await data.db.doc(`clients/${data.uid}`).set({ id: data.uid, lastOrderAt: U.now(), lastOrderId: o.id });
    await data.db.doc(orderPath(data.uid, o.id)).set(o);
    return o;
  };
  // serialize writes per doc (platform rule: one write at a time per document)
  const queues = {};
  data.patch = (clientId, oid, patch) => {
    const p = orderPath(clientId, oid);
    patch.updatedAt = U.now();
    const run = () => data.db.doc(p).update(patch);
    queues[p] = (queues[p] || Promise.resolve()).then(run, run);
    return queues[p];
  };

  // studio: all orders = every client doc's orders subcollection
  data.watchAll = (cb, err) => {
    const subs = {}; const byClient = {}; let unsubClients;
    const emit = () => cb([].concat(...Object.values(byClient)));
    unsubClients = data.db.collection('clients').onSnapshot((s) => {
      const ids = s.docs.filter((d) => d.exists).map((d) => d.id);
      ids.forEach((cid) => {
        if (subs[cid]) return;
        subs[cid] = data.db.collection(`clients/${cid}/orders`).onSnapshot((os) => { byClient[cid] = os.docs.filter((d) => d.exists).map((d) => d.data()); emit(); }, err);
      });
      Object.keys(subs).forEach((cid) => { if (!ids.includes(cid)) { subs[cid](); delete subs[cid]; delete byClient[cid]; } });
      emit();
    }, err);
    return () => { unsubClients && unsubClients(); Object.values(subs).forEach((u) => u()); };
  };
  data.watchStudio = (oid, cb) => data.db.doc(`studio/${oid}`).onSnapshot((s) => cb(s.exists ? s.data() : null), () => cb(null));
  const squeue = {};
  data.saveStudio = (oid, patch, whole) => {
    const ref = data.db.doc(`studio/${oid}`);
    const run = async () => { if (whole) return ref.set(patch); const s = await ref.get(); return s.exists ? ref.update(patch) : ref.set(patch); };
    squeue[oid] = (squeue[oid] || Promise.resolve()).then(run, run);
    return squeue[oid];
  };
  data.deleteOrder = async (o) => { await data.db.doc(orderPath(o.clientId, o.id)).delete(); try { await data.db.doc(`studio/${o.id}`).delete(); } catch (e) {} };
  data.watchConfig = (cb) => data.db.doc('config/main').onSnapshot((s) => cb(s.exists ? s.data() : {}), () => cb({}));
  data.saveConfig = async (cfg) => data.db.doc('config/main').set(cfg);
  LM.data = data;

  /* ---------------- storage ---------------- */
  async function downscale(file, maxEdge = 2200, q = 0.86) {
    const bmp = await createImageBitmap(file).catch(() => null);
    if (!bmp) throw new Error('decode');
    const s = Math.min(1, maxEdge / Math.max(bmp.width, bmp.height));
    const w = Math.round(bmp.width * s), h = Math.round(bmp.height * s);
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    cv.getContext('2d').drawImage(bmp, 0, 0, w, h);
    const blob = await new Promise((r) => cv.toBlob(r, 'image/jpeg', q));
    return { blob, w, h, cv };
  }
  LM.storage = {
    async putImage(file) {
      if (LM.data.mode === 'cloud') {
        if (LM.data.assets && !LM.data.noUpload) {
          try {
            const { blob, w, h } = await downscale(file, 2400, 0.88);
            const r = await LM.data.assets.upload(blob, { name: 'photo.jpg' });
            return { url: r.url || '/_blob/' + r.id, assetId: r.id, w, h, size: r.sizeBytes };
          } catch (e) { if (!LM.data.uid) throw e; LM.data.noUpload = true; } // file uploads are for Contributors and up: fall back below
        }
        if (!LM.data.uid) throw new Error('noassets');
        // anyone with the link: keep the photo as a doc of its own under the customer's private path
        const path = `clients/${LM.data.uid}/img/${U.id('i')}`;
        for (const [side, q] of [[1600, 0.82], [1200, 0.75], [900, 0.7]]) {
          const { cv, w, h } = await downscale(file, side, q);
          const data = cv.toDataURL('image/jpeg', q);
          try { await LM.data.db.doc(path).set({ data, at: U.now(), name: String(file.name || '').slice(0, 80) }); U.dbImgPut(path, data); return { url: 'lmdb:' + path, w, h, size: file.size }; }
          catch (e) { if (side === 900) throw e; } // too big for one doc: try smaller
        }
      }
      const { cv, w, h } = await downscale(file, 900, 0.78); // local demo: small copies to fit browser storage
      return { url: cv.toDataURL('image/jpeg', 0.78), w, h, size: file.size };
    },
    // opts (on the Cloudflare server): for = the customer who owns the file (the studio uploads a film for them), onProgress(0..1)
    async putFile(file, opts) {
      if (LM.data.mode === 'cloud') {
        if (!LM.data.assets) throw new Error('noassets');
        const r = await LM.data.assets.upload(file, opts);
        return { url: r.url || '/_blob/' + r.id, assetId: r.id, size: r.sizeBytes };
      }
      return { url: URL.createObjectURL(file), size: file.size, sessionOnly: true };
    },
    async remove(assetId) { if (assetId && LM.data.mode === 'cloud' && LM.data.assets) { try { await LM.data.assets.delete(assetId); } catch (e) {} } },
  };

  /* ---------------- downloads ---------------- */
  LM.files = {
    async save(filename, blobOrUrl) {
      let blob = blobOrUrl;
      // a stored file (R2) downloads straight from the server: a film of a gigabyte never sits in the phone's memory
      if (typeof blobOrUrl === 'string' && /^\/f\/[A-Za-z0-9_-]{22}$/.test(blobOrUrl) && !LM.data.downloads) {
        const a = document.createElement('a'); a.href = blobOrUrl + '?dl=1'; a.download = filename; document.body.appendChild(a); a.click(); setTimeout(() => a.remove(), 500);
        return true;
      }
      if (typeof blobOrUrl === 'string') { const r = await fetch(await U.fileUrl(blobOrUrl)); blob = await r.blob(); }
      if (LM.data.downloads) { await LM.data.downloads.save({ filename, data: blob }); return true; }
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename; document.body.appendChild(a); a.click(); setTimeout(() => a.remove(), 500);
      return true;
    },
  };

  /* ---------------- payments ----------------
     No card details are taken on the site. Submitting registers the order as awaiting payment;
     the studio sends a secure payment link. Swap charge() for a real provider (hosted page) later. */
  LM.pay = {
    provider: 'link',
    async charge({ amount }) {
      await new Promise((r) => setTimeout(r, 600));
      return { ok: true, status: 'paid', ref: 'LM-' + Math.random().toString(36).slice(2, 7).toUpperCase(), amount, method: 'קישור לתשלום', at: U.now() };
    },
  };

  /* ---------------- login with a one-time code (SMS / email) ----------------
   * provider 'server': POST {endpoint}/otp/send {channel:'sms'|'email', to} → {ok}
   *                    POST {endpoint}/otp/verify {to, code}            → {ok, token}
   * The server holds the ActiveTrail key, sends the SMS, and checks the code. Nothing secret lives here.
   * provider 'mock' (until a server is connected): the code is made here and shown on screen; nothing is sent. */
  U.normPhone = (p) => String(p || '').replace(/[^\d]/g, '').replace(/^972/, '0');
  U.isMobile = (p) => /^05\d{8}$/.test(U.normPhone(p));
  U.isMail = (m) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(m || '').trim());
  const authKey = 'lm-session';
  LM.auth = {
    provider: 'mock', endpoint: '',
    _codes: {}, last: null,
    async send({ channel, to, sms }) {
      if (this.provider === 'server') {
        const r = await fetch(this.endpoint + '/otp/send', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ channel, to, ...(sms ? { sms: true } : {}) }) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok || !j.ok) { const e = new Error(j.error || 'send'); e.code = j.error || 'send'; throw e; }
        // a studio phone with its authenticator app set up: no SMS, the app's code goes in the same box (channel 'app')
        this.last = { to, channel: j.channel || channel, code: j.dev || null };
        return { ok: true, mockCode: j.dev || '', channel: j.channel || channel };
      }
      await new Promise((r) => setTimeout(r, 400));
      const code = String(Math.floor(100000 + Math.random() * 900000));
      this._codes[to] = { code, exp: Date.now() + 10 * 60000, tries: 0 }; this.last = { to, channel, code };
      return { ok: true, mockCode: code };
    },
    async verify({ to, code, order }) {
      code = String(code || '').replace(/\D/g, '');
      if (this.provider === 'server') {
        const r = await fetch(this.endpoint + '/otp/verify', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tokGet() }, body: JSON.stringify({ to, code, order: order || null }) });
        const j = r.ok ? await r.json() : {};
        if (j.ok) LM.data.setAccount(j);
        return { ok: !!j.ok, reason: j.reason || (r.ok ? 'wrong' : 'server'), token: j.token || null, verified: j.verified || null };
      }
      await new Promise((r) => setTimeout(r, 300));
      const c = this._codes[to];
      if (!c || Date.now() > c.exp) return { ok: false, reason: 'expired' };
      if (++c.tries > 5) return { ok: false, reason: 'tries' };
      if (c.code !== code) return { ok: false, reason: 'wrong' };
      delete this._codes[to]; return { ok: true, token: null };
    },
    session() { try { const s = JSON.parse(localStorage.getItem(authKey) || 'null'); return s && s.to && Date.now() - new Date(s.at).getTime() < 180 * 86400000 ? s : null; } catch (e) { return this._mem || null; } },
    setSession(s) { this._mem = s; try { if (s) localStorage.setItem(authKey, JSON.stringify(s)); else localStorage.removeItem(authKey); } catch (e) {} },
    logout() {
      this._mem = null; try { localStorage.removeItem(authKey); } catch (e) {}
      try { Object.keys(localStorage).filter((k) => /^lm-(rvd|seen)-/.test(k)).forEach((k) => localStorage.removeItem(k)); } catch (e) {} // drafts and read marks of this account stay off a shared browser
      if (LM.data.backend === 'cf') { LM.data.signOut(); setTimeout(() => location.reload(), 60); } // a fresh anonymous id
    },
  };
  // login with Google, next to the code: the server does the whole round trip (worker/index.js, /api/auth/google/*) and then
  // sends the browser to #google-<page>, where claim() turns it into the same login a code gives. Shown only when the server has it set up.
  LM.auth.google = {
    on() { return !!(LM.data.backend === 'cf' && LM.data.server && LM.data.server.google); },
    start(target) { location.href = '/api/auth/google/start?to=' + encodeURIComponent(target || 'my'); },
    async claim(order) {
      try {
        const r = await fetch('/api/auth/google/claim', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tokGet() }, body: JSON.stringify({ order: order || null }) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok || !j.ok || !j.token) return { ok: false };
        LM.data.setAccount(j);
        LM.auth.setSession({ to: j.to, via: 'google', at: U.now(), token: j.token });
        return { ok: true, to: j.to };
      } catch (e) { return { ok: false }; }
    },
  };
  // Android Chrome reads the code from the SMS (its last line is "@<this site> #<code>") and fills the box; iPhones offer it above the keyboard (autocomplete="one-time-code")
  let smsWait = null;
  LM.auth.listenSms = () => {
    if (!('OTPCredential' in window) || !navigator.credentials) return;
    if (smsWait) smsWait.abort();
    const ac = (smsWait = new AbortController());
    setTimeout(() => ac.abort(), 10 * 60000); // the code is good for 10 minutes
    navigator.credentials.get({ otp: { transport: ['sms'] }, signal: ac.signal }).then((c) => {
      const el = document.getElementById('otpCode');
      if (ac.signal.aborted || !c || !/^\d{6}$/.test(c.code || '') || !el) return;
      el.value = c.code; el.dispatchEvent(new Event('input', { bubbles: true })); // the box's own handler checks the code
    }).catch(() => {});
  };
  // a code box used by the wizard and the login page: returns HTML; wire with LM.auth.bindBox
  LM.auth.box = (st) => {
    const esc = U.esc; const mail = st.channel === 'email'; const appCode = st.channel === 'app';
    return `<div class="otp">
      ${appCode ? `<p class="sub" style="margin:0 0 12px">הקלידו את הקוד בן 6 הספרות מאפליקציית האימות</p>` : `<p class="sub" style="margin:0 0 12px">שלחנו קוד בן 6 ספרות ${mail ? 'למייל' : 'ב־SMS ל־'} <b class="ltr" dir="ltr">${esc(st.to)}</b></p>`}
      <input class="in otp-in ltr ${st.err ? 'err' : ''}" id="otpCode" inputmode="numeric" autocomplete="one-time-code" placeholder="••••••" value="${esc(st.code || '')}" aria-label="קוד אימות, 6 ספרות" aria-required="true" aria-describedby="otpHint">
      <p class="small muted" id="otpHint" style="margin:8px 0 0">אפשר להדביק את הקוד. אחרי 6 ספרות הבדיקה מתבצעת אוטומטית.</p>
      ${st.err ? `<p class="err-msg" role="alert">${esc(st.err)}</p>` : ''}
      ${st.mock ? `<p class="small muted otp-mock">שליחת SMS עוד לא חוברה. הקוד: <b class="ltr">${esc(st.mock)}</b></p>` : ''}
      <div class="otp-links">${appCode ? `<button type="button" class="link" data-otp="sms">קבלת קוד ב־SMS במקום</button>` : `<button type="button" class="link" data-otp="resend">שליחה שוב</button>`}${st.alt ? `<button type="button" class="link" data-otp="alt">${mail ? 'קבלה ב־SMS' : 'קבלה במייל'}</button>` : ''}<button type="button" class="link" data-otp="change">שינוי פרטים</button></div>
    </div>`;
  };

  /* ---------------- notifications (mock outbox; nothing leaves the browser) ---------------- */
  LM.notify = {
    compose(kind, order, cfg) {
      const T = C.isTribute(order);
      const t = T ? ((cfg && cfg.templatesTribute && cfg.templatesTribute[kind]) || C.templatesTribute[kind] || '') : ((cfg && cfg.templates && cfg.templates[kind]) || C.templates[kind] || '');
      return U.g(order.hero, t).replace(/\{name\}/g, (order.contact && order.contact.name || '').split(' ')[0] || 'שלום')
        .replace(/\{hero\}/g, (order.hero && (order.hero.nickname || order.hero.name)) || 'גיבור הסרט')
        .replace(/\{code\}/g, order.code || '').replace(/\{link\}/g, 'lifemovie.co.il/t/' + (order.code || ''));
    },
    // returns a patch fragment for order.outbox
    messages(kind, order, cfg) {
      const text = LM.notify.compose(kind, order, cfg);
      if (!text) return {};
      const id = U.id('m');
      return { [id]: { id, at: U.now(), channel: 'site', kind, text: LM.notify.plain(text) } };
    },
    // updates are read inside the personal area: drop the "{link}" back to the same page (older messages carry it too)
    plain: (t) => String(t || '').replace(/\s*:?\s*(?:https?:\/\/)?lifemovie\.co\.il\/t\/[A-Za-z0-9-]*/g, '').replace(/\s*:?\s*\{link\}/g, '').replace(/\s+([.!,])/g, '$1').trim().replace(/([^.!?])$/, '$1.'),
  };

  // the updates list, shared by the customer's personal area and the studio
  LM.updates = {
    meta: {
      paid: ['check', 'ההזמנה התקבלה', 'ok'], materials: ['photo', 'בקשת חומרים', 'warn'], reminder: ['clock', 'תזכורת', 'warn'],
      started: ['film', 'העבודה התחילה', 'blue'], script: ['wand', 'תסריט', 'blue'], production: ['film', 'בהפקה', 'blue'], review: ['play', 'גרסה לצפייה', 'gold'],
      revision: ['edit', 'תיקונים', 'blue'], delivered: ['star', 'הסרט מוכן', 'gold'], offer: ['spark', 'הצעה מהסטודיו', 'gold'], custom: ['chat', 'הודעה מהסטודיו', 'blue'], song: ['music', 'השיר לסרט', 'gold'],
    },
    item(m, isNew) {
      const ic = LM.ui.ic; const [icon, label, tone] = LM.updates.meta[m.kind] || ['bell', 'עדכון', 'blue'];
      return `<article class="upd t-${tone}${isNew ? ' new' : ''}"><span class="upd-ic">${ic(icon, 's')}</span><div class="upd-body">
        <div class="upd-top"><b>${label}</b>${isNew ? '<span class="badge gold">חדש</span>' : ''}<time datetime="${U.esc(m.at || '')}">${U.fmtTime(m.at)}</time></div>
        <p dir="rtl">${U.bidi(LM.notify.plain(m.text))}</p>${m.sms ? `<span class="upd-sms">${ic('send', 's')} נשלח גם ב-SMS</span>` : ''}</div></article>`;
    },
    // msgs newest first; the first `show` stay open and the rest fold under one line
    list(msgs, { show = 4, seenAt = null, empty = 'אין עדכונים עדיין.' } = {}) {
      if (!msgs.length) return `<p class="small muted">${empty}</p>`;
      const it = (m) => LM.updates.item(m, seenAt != null && String(m.at || '') > seenAt);
      const head = msgs.slice(0, show).map(it).join(''); const rest = msgs.slice(show);
      return `<div class="upd-list">${head}${rest.length ? `<details class="upd-more"><summary>${rest.length === 1 ? 'עוד עדכון אחד קודם' : `עוד ${rest.length} עדכונים קודמים`}</summary><div class="upd-list">${rest.map(it).join('')}</div></details>` : ''}</div>`;
    },
  };

  /* ---------------- pricing ---------------- */
  // the launch discount as the page shows it (C.launch in js/catalog.js), by the server's clock; the server decides what is charged
  LM.now = () => Date.now() + (+(LM.data && LM.data.clockOff) || 0);
  LM.launchOff = (total) => C.launchOff(total, LM.now());
  LM.launchLeft = () => (C.launchOn(LM.now()) ? C.launch.end - LM.now() : 0);
  LM.pricing = (order, cfg) => {
    const pk = LM.pkg(order.pkg, cfg);
    const base = pk ? pk.price : 0;
    const allowed = C.extrasFor(order);
    const extras = (order.extras || []).map((id) => {
      const e = allowed.find((x) => x.id === id); if (!e) return null;
      const unit = LM.extraUnit(e, order, cfg);
      if (!e.max) return { id, label: e.label, price: unit };
      const qty = C.qtyOf(order, id); // counted extras: priced per unit
      return qty ? { id, label: e.qtyLabel(qty), price: unit * qty, qty, unit } : null;
    }).filter(Boolean);
    return { base, extras, total: base + extras.reduce((a, e) => a + e.price, 0) };
  };
  // price of one unit of an extra: the studio's override, or the list price
  // the customer's words for dream n (older orders kept one text in style.dreamBrief)
  LM.dreamText = (o, i) => { const d = (o.style && o.style.dreams) || {}; return String(d[i] != null ? d[i] : i === 0 ? (o.style && o.style.dreamBrief) || '' : '').trim(); };
  LM.extraUnit = (e, order, cfg) => {
    const p = cfg && cfg.extraPrices && cfg.extraPrices[e.id]; if (p != null) return +p;
    return e.price;
  };
  LM.pkg = (id, cfg) => { const p = C.packages.find((x) => x.id === id); if (!p) return null; const o = cfg && cfg.packages && cfg.packages[id]; return o ? { ...p, ...o } : p; };

  /* ---------------- completeness / missing-materials detector ---------------- */
  LM.completeness = (o) => {
    const photos = U.vals(o.photos);
    const pk = LM.pkg(o.pkg) || { photos: 40 };
    const minPhotos = Math.min(20, Math.round(pk.photos * 0.35));
    const st = (o.story && o.story.stations) || {};
    const str = (v) => (typeof v === 'string' ? v : '');
    const storyLen = str(o.story && o.story.free).length + Object.values(st).map(str).join(' ').length + Object.values((o.story && o.story.people) || {}).map(str).join(' ').length + str(o.story && o.story.doc && o.story.doc.text).length;
    const hasDoc = !!(o.story && o.story.doc && o.story.doc.name);
    const secs = C.storyFor(o, true);
    const filled = Object.keys(st).filter((k) => str(st[k]).trim().length > 20);
    const catsWithPhotos = new Set(photos.map((p) => p.cat).filter((c) => c && c !== 'other'));
    const items = [
      { id: 'hero', label: 'פרטי גיבור הסרט', ok: !!(o.hero && o.hero.name) },
      { id: 'story', label: 'סיפור החיים', ok: storyLen > 400 || hasDoc, hint: storyLen ? 'כדאי להרחיב עוד קצת' : 'עוד לא נכתב סיפור' },
      { id: 'photos', label: `לפחות ${minPhotos} תמונות`, ok: photos.length >= minPhotos, hint: `הועלו ${photos.length}` },
      { id: 'cats', label: 'שיוך תמונות לנושאים', ok: photos.length > 0 && photos.filter((p) => p.cat).length / photos.length >= 0.7, hint: `${photos.filter((p) => !p.cat).length} תמונות ללא שיוך` },
      { id: 'style', label: 'אווירה וסגנון', ok: !!(o.style && o.style.mood) },
      { id: 'contact', label: 'פרטי קשר ותאריך', ok: !!(o.contact && o.contact.phone && o.event && (o.event.date || o.event.unknownDate || o.event.type === 'tribute')) },
    ];
    // gaps: stations with story but no photos, or photos but no story
    const gaps = [];
    if (o.story && o.story.mode === 'stations') {
      secs.forEach((s) => { if (filled.includes(s.id) && !catsWithPhotos.has(s.id)) gaps.push({ station: s.id, kind: 'photos', text: `יש סיפור על "${s.label}" אבל אין תמונות מהתקופה` }); });
      secs.filter((s) => s.id !== 'other').forEach((s) => { if (catsWithPhotos.has(s.id) && !filled.includes(s.id)) gaps.push({ station: s.id, kind: 'story', text: `יש תמונות מ"${s.label}" אבל עוד לא סופר מה קרה שם` }); });
    }
    const done = items.filter((i) => i.ok).length;
    return { items, gaps, score: Math.round((done / items.length) * 100), photos: photos.length, minPhotos, storyLen, filled };
  };

  /* ---------------- script engine (local, deterministic) ---------------- */
  const moodNotes = {
    nostalgic: { look: 'warm golden-hour light, soft film grain, 35mm look, gentle lens flare', music: 'פסנתר ומיתרים רכים', pace: 'רגוע' },
    joyful: { look: 'bright saturated colors, playful camera moves, sunny daylight', music: 'קצבי ושמח', pace: 'קופצני' },
    calm: { look: 'soft muted tones, still frames, gentle slow fades, quiet natural light', music: 'פסנתר שקט ומיתרים', pace: 'שקט' },
    moving: { look: 'soft natural window light, shallow depth of field, intimate close-ups', music: 'צ׳לו ופסנתר', pace: 'איטי ונושם' },
    epic: { look: 'cinematic anamorphic widescreen, dramatic sky, sweeping crane shots', music: 'תזמורתי מתעצם', pace: 'בונה ומתגבר' },
  };
  const eraOf = (hero, station) => {
    const by = +((hero && hero.birthYear) || 1950);
    const now = new Date().getFullYear() - by;
    const off = { parents: 3, childhood: 6, school: 10, friends: 15, youth: 16, army: 19, service: 20, love: 24, loves: 24, before1: 18, before2: 18, met: 23, wedding: 25, home1: 26, rstart: 25, kids: 32, family: 32, career: 40, path: 40, colleagues: 45, workmoments: 45, passions: 45, trips: 45, grandkids: 60, today: now, next: now, lateyears: now - 3 }[station] || 30;
    return by + off;
  };
  function firstSentences(t, n = 2) { const s = (String(t || '').replace(/\s+/g, ' ').trim().match(/[^.!?]+[.!?]*/g) || []).map((x) => x.trim()).filter(Boolean); return s.slice(0, n).join(' '); }
  LM.ai = {
    local(o) {
      const hero = o.hero || {}; const nm = hero.nickname || hero.name || 'גיבור הסרט';
      const mood = moodNotes[(o.style && o.style.mood) || 'nostalgic'];
      const humor = +((o.style && o.style.humor) ?? 1);
      const st = (o.story && o.story.stations) || {};
      const free = (o.story && (o.story.free || (o.story.doc && o.story.doc.text))) || '';
      const photos = U.vals(o.photos);
      const ev = C.events.find((e) => e.id === (o.event && o.event.type));
      const scenes = [];
      const sc = (x) => scenes.push({ id: U.id('s'), done: false, ...x });
      sc({ title: 'פתיחה', station: 'open', duration: 12, visual: `שחור. אור זהוב מתגלה לאט. השם "${nm}" נכתב על המסך.`, narration: `יש אנשים שהחיים שלהם הם סרט. הנה הסיפור של ${nm}.`, music: mood.music + ', פתיחה שקטה', photoIds: [],
        prompts: { image: `Elegant cinematic title card, dark navy background, warm golden light rays, floating film strip, the Hebrew name "${nm}" in gold serif lettering, ${mood.look}`, video: 'Slow push-in on the title, golden dust particles drifting, light leak sweeps across frame, 6 seconds' } });
      const T = C.isTribute(o);
      const secs = C.storyFor(o, true);
      const order = secs.map((s) => s.id);
      const used = new Set();
      order.forEach((sid) => {
        const text = (st[sid] || '').trim();
        const ph = photos.filter((p) => p.cat === sid);
        if (!text && !ph.length) return;
        const S = secs.find((x) => x.id === sid);
        const year = eraOf(hero, sid);
        ph.forEach((p) => used.add(p.id));
        const line = text ? firstSentences(text, 2) : U.g(hero, `תמונות מתקופת ${S.label}, כשהעולם היה קצת יותר שחור־לבן.`);
        const joke = !T && humor >= 2 && sid !== 'today' ? ' (רגע הומוריסטי: הקריין מגיב בקריצה לתמונה)' : '';
        sc({
          title: S.label, station: sid, duration: Math.max(18, Math.min(60, 12 + ph.length * 5 + Math.round(text.length / 40))),
          visual: `${ph.length ? `${ph.length} תמונות מ${S.label}: שחזור, צביעה והנפשה עדינה.` : 'סצנת שחזור מבוססת סיפור (אין תמונות).'} כתובית: "${S.label}, ~${year}".${joke}`,
          narration: line, music: mood.music, photoIds: ph.slice(0, 8).map((p) => p.id),
          prompts: {
            image: `Restore and colorize this vintage photograph from around ${year}. Keep every face, expression and pose identical. Remove scratches, folds and stains, natural skin tones, period-accurate clothing colors, ${mood.look}, photorealistic, high detail`,
            video: `Animate the restored photo: subtle natural motion (breathing, a soft smile, hair moving in the breeze), slow camera dolly-in, ${mood.look}, 5 seconds, no face distortion`,
            reenact: text ? `Cinematic re-enactment, Israel around ${year}: ${firstSentences(text, 1)} — period-accurate setting and wardrobe, ${mood.look}, shot on 35mm` : '',
          },
        });
      });
      const rest = photos.filter((p) => !used.has(p.id));
      if (free && !Object.values(st).some((t) => (t || '').trim())) {
        const parts = String(free).split(/\n{2,}/).map((x) => x.trim()).filter(Boolean).slice(0, 6);
        parts.forEach((ptxt, i) => sc({ title: `פרק ${i + 1}`, station: 'story', duration: 30, visual: 'סצנה מבוססת סיפור + תמונות מתאימות מהגלריה.', narration: firstSentences(ptxt, 2), music: mood.music, photoIds: rest.slice(i * 4, i * 4 + 4).map((p) => p.id),
          prompts: { image: `Restore and colorize vintage family photo, keep faces identical, ${mood.look}`, video: `Gentle parallax animation of the photo, slow push-in, ${mood.look}, 5 seconds`, reenact: `Cinematic re-enactment: ${firstSentences(ptxt, 1)}, ${mood.look}` } }));
      } else if (rest.length) {
        sc({ title: 'מונטאז׳ רגעים', station: 'montage', duration: Math.min(45, 10 + rest.length * 2), visual: `מונטאז׳ מהיר של ${rest.length} תמונות נוספות על הקצב.`, narration: '', music: mood.music + ', עליה בקצב', photoIds: rest.slice(0, 12).map((p) => p.id),
          prompts: { image: 'Batch restore: remove damage, colorize naturally, keep faces identical', video: 'Ken Burns montage, quick cuts on the beat, 2 seconds per photo' } });
      }
      sc({ title: 'סיום וברכה', station: 'close', duration: 20, visual: `התמונה העדכנית ביותר של ${nm} מתחלפת בחזרה לתמונת הילדות. לוגו LifeMovie.`, narration: (o.style && o.style.ending) || (T ? `${nm}, נזכור תמיד. באהבה מכולנו.` : U.g(hero, `${nm}, תודה {שאתה|שאת|שאתם} כאן. מזל טוב, באהבה מכולנו.`)), music: mood.music + ', אקורד סיום', photoIds: [],
        prompts: { image: `Warm closing frame, family album pages turning, golden light, ${mood.look}`, video: 'Slow pull-back from the final photo into a starry warm sky, 6 seconds' } });
      const total = scenes.reduce((a, s) => a + s.duration, 0);
      return { by: 'template', generatedAt: U.now(), approved: false, logline: `סרט ${mood.pace} על ${nm}${ev ? ' ל' + (o.event.type === 'other' ? (o.event.custom || 'אירוע') : ev.label) : ''}, ${Math.round(total / 60)} דקות בערך.`, scenes };
    },
    // optional: Claude via the artifact `sample` capability. Falls back to local on any failure.
    async claude(o, onText) {
      const s = LM.data.sample;
      if (!s) throw new Error('unavailable');
      const base = LM.ai.local(o);
      const brief = {
        hero: o.hero, event: o.event, style: o.style,
        story: { stations: (o.story && o.story.stations) || {}, free: ((o.story && (o.story.free || (o.story.doc && o.story.doc.text))) || '').slice(0, 6000) },
        photos: U.vals(o.photos).map((p) => ({ id: p.id, cat: p.cat, note: p.note || '' })),
        draftScenes: base.scenes.map((x) => ({ title: x.title, station: x.station, photoIds: x.photoIds, duration: x.duration })),
      };
      const prompt = `You are the head writer of LifeMovie, a studio that turns a real person's life story into a short cinematic film.
Write the film script in natural, warm, idiomatic Hebrew (narration lines, visuals, titles). Image/video prompts must be in English for AI tools.
Respect the requested mood and humor level (0-3). Keep facts strictly to the brief; never invent names, places or events not in it.
Return ONLY JSON: {"logline": string, "scenes":[{"title":string,"station":string,"duration":number(seconds),"visual":string,"narration":string,"music":string,"photoIds":[string],"prompts":{"image":string,"video":string,"reenact":string}}]}
Use the draft scenes order as a skeleton; you may merge or split. Brief:
${JSON.stringify(brief)}`;
      const out = await s.json(prompt, { modelTier: 'default', onText });
      if (!out || !Array.isArray(out.scenes) || !out.scenes.length) throw new Error('bad');
      return { by: 'ai', generatedAt: U.now(), approved: false, logline: String(out.logline || base.logline), scenes: out.scenes.slice(0, 30).map((x) => ({ id: U.id('s'), done: false, title: String(x.title || ''), station: String(x.station || ''), duration: +x.duration || 20, visual: String(x.visual || ''), narration: String(x.narration || ''), music: String(x.music || ''), photoIds: (x.photoIds || []).map(String), prompts: { image: String((x.prompts && x.prompts.image) || ''), video: String((x.prompts && x.prompts.video) || ''), reenact: String((x.prompts && x.prompts.reenact) || '') } })) };
    },
  };

  /* ---------------- production tasks derived from package + script ---------------- */
  LM.makeTasks = (o, script) => {
    const t = [];
    const add = (group, text) => { const id = U.id('t'); t.push({ id, group, text, done: false }); };
    add('הכנה', 'מעבר על כל החומרים ובדיקת איכות תמונות');
    add('הכנה', 'אישור תסריט סופי');
    (script && script.scenes || []).forEach((s, i) => {
      if (s.photoIds && s.photoIds.length) add('סצנות', `סצנה ${i + 1} · ${s.title}: שחזור וצביעה של ${s.photoIds.length} תמונות`);
      if (s.prompts && s.prompts.video) add('סצנות', `סצנה ${i + 1} · ${s.title}: הנפשה / יצירת וידאו`);
      if (s.prompts && s.prompts.reenact) add('סצנות', `סצנה ${i + 1} · ${s.title}: סצנת שחזור`);
    });
    const nar = o.style && o.style.narration;
    if (nar && nar !== 'none') add('סאונד', nar === 'family' ? 'קבלת הקלטת קריינות מבן המשפחה וניקוי סאונד' : 'הפקת קריינות');
    add('סאונד', o.style && o.style.music === 'special' ? 'מוזיקת רקע מקורית ב-Suno בסגנון' + (o.style.song ? ': ' + o.style.song.slice(0, 80) : ' שהלקוח אוהב') + ' (לא השיר עצמו)' : 'בחירת מוזיקה וסנכרון לקצב');
    add('עריכה', 'עריכה ראשית ותזמון כתוביות');
    if ((o.extras || []).includes('minute') && C.extraMinutes(o)) add('עריכה', `הארכת הסרט: ${C.minutesLabel(C.extraMinutes(o))}`);
    if ((o.extras || []).includes('song')) add('סאונד', 'כתיבה והלחנה של שיר מקורי' + (o.style && o.style.songBrief ? ': ' + o.style.songBrief.slice(0, 80) : ''));
    if (LM.flow && LM.flow.hasSong(o) && LM.flow.songBrief(o).style) add('סאונד', 'סגנון ל-Suno: ' + LM.flow.songBrief(o).style);
    if (LM.flow && LM.flow.hasSong(o)) add('סאונד', 'שליחת השיר ללקוח לשמיעה (לשונית מסירה) וקבלת אישור לפני השילוב בסרט');
    if ((o.extras || []).includes('dream')) for (let i = 0; i < C.qtyOf(o, 'dream'); i++) { const t = LM.dreamText(o, i); add('סצנות', `סצנת חלום ${i + 1}` + (t ? ': ' + t.slice(0, 80) : ' (לברר עם הלקוח מה החלום)')); }
    if ((o.extras || []).includes('trailer')) add('עריכה', 'גרסת טריילר 30 שניות');
    add('מסירה', 'בקרת איכות: צבע, סאונד, איות');
    add('מסירה', 'יצוא והעלאה ללקוח');
    return t;
  };
})();
