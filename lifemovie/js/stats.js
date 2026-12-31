/* LifeMovie — the site's own visit statistics (read in the studio: סטטיסטיקה)
   Sends named events to /api/t: which page, which order step, a few key clicks, where the visit came from.
   Never names, phone, email, the story, photos or order ids, and never anything typed.
   - Everyone is counted, with no identifier: each tab remembers in sessionStorage only which one-time events it already sent,
     where the visit came from and how many seconds the site was in view, so a refresh is not a second visit.
   - Only visitors who tapped "מאשר/ת" in the cookie banner also send a visit id (random, one per tab, gone when the tab closes),
     so the studio can read their path in order. Withdrawing deletes it.
   Not sent from the studio, by a logged-in admin, or off the live site. */
window.LM = window.LM || {};
(() => {
  const live = /^(www\.)?lifemovie\.co\.il$/.test(location.hostname) && location.protocol === 'https:';
  const route = () => (location.hash || '#home').slice(1);
  const ss = { get(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { sessionStorage.setItem(k, v); } catch (e) { /* private mode */ } }, del(k) { try { sessionStorage.removeItem(k); } catch (e) { /* ignore */ } } };

  // where the visit came from: the ad's utm tags first, then the referring site
  function source() {
    const p = new URLSearchParams(location.search);
    const u = (p.get('utm_source') || '').toLowerCase(); const ref = (() => { try { return new URL(document.referrer).hostname.toLowerCase(); } catch (e) { return ''; } })();
    const s = u || (p.get('fbclid') ? 'facebook' : p.get('gclid') ? 'google' : ref);
    const src = /^(ig|instagram)|instagram\./.test(s) ? 'instagram' : /^(fb|facebook|meta)|facebook\.|fb\.me/.test(s) ? 'facebook' : /google/.test(s) ? 'google'
      : /whatsapp|wa\.me/.test(s) ? 'whatsapp' : /tiktok/.test(s) ? 'tiktok' : /^(email|mail|newsletter)/.test(s) ? 'email' : /^sms/.test(s) ? 'sms'
      : !s || (ref && ref.endsWith(location.hostname.replace(/^www\./, ''))) ? 'direct' : 'other';
    // Instagram's, Facebook's and TikTok's own in-app browsers often send no referrer, so a tap on a link there would read as direct
    const ua = navigator.userAgent || ''; const app = /Instagram/.test(ua) ? 'instagram' : /FBAN|FBAV|FB_IAB|FBIOS/.test(ua) ? 'facebook' : /musical_ly|BytedanceWebview|TikTok/i.test(ua) ? 'tiktok' : '';
    return { src: app && (src === 'direct' || src === 'other') && !u ? app : src, camp: (p.get('utm_campaign') || '').slice(0, 40) };
  }
  let visit = null; try { visit = JSON.parse(ss.get('lm_st') || 'null'); } catch (e) { visit = null; }
  const first = !visit;
  if (!visit) { visit = { ...source(), sent: [], last: Date.now() }; }
  const keep = () => ss.set('lm_st', JSON.stringify(visit));

  const consented = () => !!(LM.consent && LM.consent.agreed && LM.consent.agreed());
  function vid() {
    if (!consented()) { ss.del('lm_v'); return ''; }
    let v = ss.get('lm_v');
    if (!/^[A-Za-z0-9]{16}$/.test(v || '')) { const a = crypto.getRandomValues(new Uint8Array(16)); v = Array.from(a, (x) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'[x % 62]).join(''); ss.set('lm_v', v); }
    return v;
  }
  const off = () => !live || route().startsWith('studio') || !!(LM.data && LM.data.isStudio);

  let queue = []; let timer = null;
  function flush() {
    clearTimeout(timer); timer = null;
    if (!queue.length || off()) { queue = []; return; }
    const body = JSON.stringify({ v: vid(), src: visit.src, camp: visit.camp, e: queue.splice(0, 20) });
    const blob = new Blob([body], { type: 'text/plain' });
    let sent = false; try { sent = navigator.sendBeacon && navigator.sendBeacon('/api/t', blob); } catch (e) { sent = false; }
    if (!sent) { try { fetch('/api/t', { method: 'POST', body, keepalive: true, headers: { 'content-type': 'text/plain' } }).catch(() => {}); } catch (e) { /* ignore */ } }
    if (queue.length) flush();
  }
  // once: counted once per tab (a visit, each order step, a payment). timed: carries the time since the previous order step.
  const ONCE = /^(visit|step_\d_.+|code_ok|payment_done|cta_order|scroll_\d+|stay_\d+|see_.+)$/;
  const TIMED = /^(step_\d_.+|code_ok|payment_done)$/;
  function add(n) {
    if (off()) return;
    if (ONCE.test(n)) { if (visit.sent.includes(n)) return; visit.sent.push(n); }
    const e = { n };
    if (TIMED.test(n)) { e.ms = Date.now() - visit.last; visit.last = Date.now(); }
    keep(); queue.push(e);
    if (queue.length >= 10) flush(); else if (!timer) timer = setTimeout(flush, 4000);
  }

  // pages (the order form reports its own steps)
  const PAGE = (r) => (r === 'home' || r === '' ? 'pv_home' : /^(terms|privacy|accessibility|declaration|music|takedown)$/.test(r) ? 'pv_legal' : r === 'my' ? 'pv_my' : r.startsWith('track-') ? 'pv_track' : '');
  let lastPage = '';
  function page() { const p = PAGE(route()); if (p && p !== lastPage) add(p); lastPage = p; if (p === 'pv_home') scrolled.clear(); }
  // key clicks on the public pages
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[href]'); if (!a) return;
    const h = a.getAttribute('href');
    if (h === '#start' || h.startsWith('#start-')) add(a.hasAttribute('data-pkg') ? 'cta_pkg' : 'cta_order');
    if (h === '#my' && PAGE(route()) === 'pv_home') add('cta_my');
  }, true);
  document.addEventListener('play', (e) => { if (e.target && e.target.tagName === 'VIDEO' && e.target.controls && PAGE(route()) === 'pv_home') add('video_play'); }, true);
  // how far down the home page people read: by percent, and which sections came into view (data-see in js/client.js), once per visit
  const scrolled = new Set(); let secAt = 0;
  function sections() {
    const line = window.innerHeight * 0.65; // the section's top passed the lower third of the screen
    document.querySelectorAll('[data-see]').forEach((s) => { const n = 'see_' + s.dataset.see; if (!visit.sent.includes(n) && s.getBoundingClientRect().top < line) add(n); });
  }
  window.addEventListener('scroll', () => {
    if (PAGE(route()) !== 'pv_home') return;
    if (Date.now() - secAt > 200) { secAt = Date.now(); sections(); setTimeout(sections, 260); }
    const d = document.documentElement; const max = d.scrollHeight - window.innerHeight; if (max < 400) return;
    const pct = (window.scrollY / max) * 100;
    for (const m of [10, 25, 50, 90]) if (pct >= m && !scrolled.has(m)) { scrolled.add(m); add('scroll_' + m); }
  }, { passive: true });
  window.addEventListener('hashchange', page);
  // how long the site stays open and in view: marks at 3, 10, 30, 60 and 180 seconds, no exact times and no identifier
  const STAY = [3, 10, 30, 60, 180]; visit.on = +visit.on || 0;
  const stay = setInterval(() => {
    if (document.visibilityState === 'hidden' || off()) return;
    visit.on += 1; if (STAY.includes(visit.on)) add('stay_' + visit.on);
    if (visit.on >= STAY[STAY.length - 1]) clearInterval(stay);
  }, 1000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { keep(); flush(); } });
  window.addEventListener('pagehide', flush);

  LM.stats = { add, forget: () => ss.del('lm_v') };
  if (first) add('visit');
  // wait for the app to know whether this is an admin, then count the first page
  setTimeout(page, 0);
})();
