/* LifeMovie — visit statistics, ad measurement and visit recordings, with a cookie choice
   - Cloudflare Web Analytics: counts visits, where they came from, country and device. No cookies, nothing that identifies a visitor, so it needs no consent.
   - Meta Pixel (Facebook / Instagram ads): sets Meta cookies and tells Meta about the visit, so it loads ONLY after the visitor taps "מאשר/ת".
     After that tap the site's server sends Meta the same events too (Conversions API, /api/m and the Purchase on Cardcom's approval), with the same event ids.
   - Microsoft Clarity: records how a visitor moves through the site (pages, clicks, scrolling) and shows heatmaps, so it also loads ONLY after "מאשר/ת".
     What is typed, the customer's photos and everything inside the order form are masked (data-clarity-mask) and never leave the browser;
     the personal area, order pages and the studio are masked whole. The order form reports its steps as Clarity events, for a drop-off funnel.
   Until META_PIXEL or CLARITY_ID is filled in there is nothing that needs consent, so no banner is shown and the footer link stays hidden.
   The choice is kept in localStorage (lm_consent) with its date and text version; a new CONSENT_VER asks everyone again. */
window.LM = window.LM || {};
(() => {
  const CF_TOKEN = '6dc2db9ef3d944b0b49e44c005bafec3'; // Cloudflare Web Analytics site token for lifemovie.co.il (public by design)
  const META_PIXEL = '1909761373603371'; // the Meta Pixel (dataset) ID from Events Manager, digits only. Empty = no pixel and no banner.
  const CLARITY_ID = 'ztiu6cifnk'; // the Microsoft Clarity project ID (Settings > Overview), letters and digits. Empty = no recordings.
  const clarityOn = /^[a-z0-9]{6,20}$/i.test(CLARITY_ID);
  const CONSENT_VER = clarityOn ? '2' : '1'; // Clarity widens what "מאשר/ת" covers, so everyone is asked again once it is on
  const KEY = 'lm_consent';
  const live = /^(www\.)?lifemovie\.co\.il$|\.workers\.dev$/.test(location.hostname) && location.protocol === 'https:';
  const pixelOn = /^\d{6,20}$/.test(META_PIXEL);
  const askOn = pixelOn || clarityOn; // is there anything that needs a choice

  // routes whose address carries an order id, a login target or the studio: no ad events there
  const PUBLIC = /^(home|start|terms|privacy|accessibility|declaration|music|takedown)?$/;
  const route = () => (location.hash || '#home').slice(1);

  const read = () => { try { const c = JSON.parse(localStorage.getItem(KEY) || 'null'); return c && c.ver === CONSENT_VER ? c : null; } catch (e) { return null; } };
  const write = (ads) => { try { localStorage.setItem(KEY, JSON.stringify({ ads: !!ads, at: new Date().toISOString(), ver: CONSENT_VER })); } catch (e) { /* private mode: the choice lasts this visit */ } };
  let choice = read();
  const agreed = () => !!(choice && choice.ads); // "ads" is the stored name of the one "מאשר/ת" choice
  const adsOk = () => pixelOn && agreed();
  const recOk = () => clarityOn && agreed();

  // ---- Cloudflare Web Analytics (cookieless) ----
  function loadCf() {
    if (!live || !CF_TOKEN || document.querySelector('script[data-cf-beacon]')) return;
    const s = document.createElement('script');
    s.defer = true; s.src = 'https://static.cloudflareinsights.com/beacon.min.js';
    s.setAttribute('data-cf-beacon', JSON.stringify({ token: CF_TOKEN }));
    document.head.appendChild(s);
  }

  // ---- Meta Pixel (after consent only) ----
  let fbLoaded = false;
  function loadPixel() {
    if (fbLoaded || !adsOk() || !live) return;
    fbLoaded = true;
    /* Meta's standard loader, as a file (the site's CSP allows no inline scripts) */
    const n = window.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments); };
    if (!window._fbq) window._fbq = n;
    n.push = n; n.loaded = true; n.version = '2.0'; n.queue = [];
    n.disablePushState = true; // the site sends its own page views, only on pages without order details
    const s = document.createElement('script'); s.async = true; s.src = 'https://connect.facebook.net/en_US/fbevents.js';
    document.head.appendChild(s);
    window.fbq('set', 'autoConfig', false, META_PIXEL); // no automatic button and form scanning
    window.fbq('consent', 'grant');
    window.fbq('init', META_PIXEL);
    pageView();
  }
  function revokePixel() {
    if (window.fbq) { try { window.fbq('consent', 'revoke'); } catch (e) { /* ignore */ } }
    // remove Meta's first-party cookies from this site
    const host = location.hostname.replace(/^www\./, '');
    for (const name of ['_fbp', '_fbc']) for (const d of ['', '; domain=' + host, '; domain=.' + host]) document.cookie = `${name}=; Max-Age=0; path=/${d}`;
  }

  function pageView() {
    const r = route();
    if (!fbLoaded || !PUBLIC.test(r)) return;
    const pv = 'pv-' + rid(); window.fbq('track', 'PageView', {}, { eventID: pv }); server('PageView', pv);
    // once per visit: someone opened the order form
    if (r === 'start') { let seen = false; try { seen = sessionStorage.getItem('lm_ic') === '1'; sessionStorage.setItem('lm_ic', '1'); } catch (e) { /* ignore */ } if (!seen) { const ic = 'ic-' + rid(); window.fbq('track', 'InitiateCheckout', {}, { eventID: ic }); server('InitiateCheckout', ic); } }
  }

  /* the same events from the site's server too (Meta Conversions API, worker/index.js capiRoute), after "מאשר/ת" only: an ad blocker
     or a short-lived Meta cookie on the phone then loses nothing. The same event id lets Meta count each one once. Sent: the event,
     the page without its #, and Meta's own cookies _fbp / _fbc; the server adds the IP and the browser type. */
  const rid = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (x) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'[x % 62]).join('');
  const cookie = (n) => { const m = document.cookie.match(new RegExp('(?:^|; )' + n + '=([^;]*)')); return m ? decodeURIComponent(m[1]) : ''; };
  function adMeta() {
    if (!adsOk() || !live) return null;
    let fbc = cookie('_fbc');
    if (!fbc) { const id = new URLSearchParams(location.search).get('fbclid'); if (id && /^[\w.-]{8,500}$/.test(id)) fbc = 'fb.1.' + Date.now() + '.' + id; } // came from an ad before the pixel set its cookie
    return { c: 1, url: location.origin + location.pathname + location.search, fbp: cookie('_fbp'), fbc };
  }
  function server(n, id) {
    const m = adMeta(); if (!m) return;
    // a moment later, so the pixel has set _fbp first
    setTimeout(() => { const x = adMeta(); if (!x) return; try { fetch('/api/m', { method: 'POST', keepalive: true, headers: { 'content-type': 'text/plain' }, body: JSON.stringify({ ...x, n, id }) }).catch(() => {}); } catch (e) { /* ignore */ } }, 1500);
  }
  window.addEventListener('hashchange', pageView);

  // a paid order: amount and currency only, never names, phone, email or the story
  function purchase(o, amount) {
    if (o) event('payment_done');
    if (!fbLoaded || !o) return;
    const v = Math.max(0, Math.round(+amount || 0));
    window.fbq('track', 'Purchase', { value: v, currency: 'ILS', content_type: 'product', content_ids: [String(o.pkg || 'film')] }, { eventID: 'order-' + String(o.code || o.id) });
  }

  // ---- Microsoft Clarity (after consent only) ----
  // pages that hold a customer's own details are masked whole; the order form masks its own body
  const OPEN = /^(home|start|draft-[\w-]+|terms|privacy|accessibility|declaration|music|takedown)?$/;
  function maskRoute() {
    const app = document.getElementById('app'); if (!app) return;
    if (OPEN.test(route())) app.removeAttribute('data-clarity-mask'); else app.setAttribute('data-clarity-mask', 'true');
  }
  let clLoaded = false;
  const cl = (...a) => { if (clLoaded && window.clarity) { try { window.clarity(...a); } catch (e) { /* ignore */ } } };
  function loadClarity() {
    if (clLoaded || !recOk() || !live) return;
    clLoaded = true;
    /* Clarity's standard loader, as a file (the site's CSP allows no inline scripts) */
    window.clarity = window.clarity || function () { (window.clarity.q = window.clarity.q || []).push(arguments); };
    const s = document.createElement('script'); s.async = true; s.src = 'https://www.clarity.ms/tag/' + CLARITY_ID;
    document.head.appendChild(s);
    // analytics only: no Microsoft Advertising cookie
    cl('consentv2', { ad_Storage: 'denied', analytics_Storage: 'granted' });
    if (/^(start|draft-)/.test(route())) step(null); // the order form was already open
  }
  function revokeClarity() {
    cl('consentv2', { ad_Storage: 'denied', analytics_Storage: 'denied' });
    cl('consent', false); // Clarity erases its own cookies
    const host = location.hostname.replace(/^www\./, '');
    for (const name of ['_clck', '_clsk']) for (const d of ['', '; domain=' + host, '; domain=.' + host]) document.cookie = `${name}=; Max-Age=0; path=/${d}`;
  }

  // the order form's steps, as Clarity events (for a funnel). No names, phone, email, story or photos, only which step.
  const STEP_EVENT = { event: 'step_0_event', start: 'step_1_package_details', story: 'step_2_story', photos: 'step_3_photos', pay: 'step_4_payment' };
  let lastStep = '';
  function step(id) {
    if (id && STEP_EVENT[id] && LM.stats) LM.stats.add(STEP_EVENT[id]); // the site's own statistics (js/stats.js), for everyone, counted once per tab
    if (id) lastStep = id;
    if (!clLoaded || !lastStep) return;
    const key = lastStep + '|' + location.hash;
    if (step.sent === key) return; // a redraw of the same step is not a new step
    step.sent = key;
    if (lastStep === 'event' || lastStep === 'start') cl('upgrade', 'order form'); // keep the recording of every visit that opens the order form
    cl('event', STEP_EVENT[lastStep]);
  }
  const EVENTS = new Set(['code_sent', 'code_ok', 'code_wrong', 'form_error_event', 'form_error_start', 'form_error_story', 'form_error_photos', 'saved_for_later', 'photos_added', 'pay_clicked', 'pay_not_open', 'pay_failed', 'payment_done', 'help_open', 'help_sent']);
  const event = (name) => { if (!EVENTS.has(name)) return; if (LM.stats) LM.stats.add(name); cl('event', name); };

  // ---- the banner ----
  // one short line (who and what for); the full detail is one tap away in the privacy policy
  function bannerText() {
    const who = pixelOn && clarityOn ? 'Meta ו־Microsoft' : clarityOn ? 'Microsoft Clarity' : 'Meta';
    const why = pixelOn && clarityOn ? 'למדידת המודעות ולשיפור האתר' : clarityOn ? 'לשיפור האתר' : 'למדידת המודעות';
    return `נשמח להשתמש בעוגיות של ${who} ${why}, רק אם תאשרו.`;
  }
  function hideBanner() { document.getElementById('ckBanner')?.remove(); }
  /* the X closes the bar without a choice: that is a no, so nothing that needs consent loads. Nothing is saved as a choice;
     the bar stays away for this visit (sessionStorage, ends when the tab closes) and asks again on a later visit. */
  const X_KEY = 'lm_ck_x';
  const closedNow = () => { try { return sessionStorage.getItem(X_KEY) === '1'; } catch (e) { return false; } };
  const closeNow = () => { try { sessionStorage.setItem(X_KEY, '1'); } catch (e) { /* private mode: closed until the next page load */ } };
  function showBanner() {
    if (!askOn) return;
    hideBanner();
    const b = document.createElement('section');
    b.id = 'ckBanner'; b.className = 'ck-banner'; b.setAttribute('role', 'region'); b.setAttribute('aria-label', 'בחירת עוגיות');
    b.innerHTML = `<div class="ck-in">
      <button type="button" class="ck-x" data-ck-x aria-label="סגירה בלי לבחור. שום דבר לא נטען"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" fill="none"/></svg></button>
      <p class="ck-p">${bannerText()} <a href="#privacy">פרטים</a></p>
      <div class="ck-btns"><button type="button" class="btn" data-ck="1">מאשר/ת</button><button type="button" class="btn" data-ck="0">רק עוגיות הכרחיות</button></div>
    </div>`;
    b.addEventListener('click', (e) => {
      if (e.target.closest('[data-ck-x]')) { closeNow(); hideBanner(); return; }
      const btn = e.target.closest('[data-ck]'); if (!btn) return;
      const ads = btn.dataset.ck === '1';
      const was = agreed();
      write(ads); choice = read() || { ads };
      hideBanner();
      if (ads) { loadPixel(); loadClarity(); } else if (was) { revokePixel(); if (LM.stats) LM.stats.forget(); if (clLoaded) { revokeClarity(); reloadSoon(); } }
      if (LM.ui && LM.ui.toast) LM.ui.toast(ads ? 'תודה, הבחירה נשמרה' : 'נשמר: רק עוגיות הכרחיות');
    });
    document.body.appendChild(b);
  }

  // after a withdrawal Clarity would go on counting without cookies; a fresh page stops it for good
  function reloadSoon() { setTimeout(() => { try { location.reload(); } catch (e) { /* ignore */ } }, 1200); }

  LM.consent = {
    enabled: () => askOn,
    recordings: recOk,
    agreed: () => askOn && agreed(), // tapped "מאשר/ת" (the site's own statistics then keep the visit's path in order)
    ads: adsOk,
    open: showBanner, // the footer's "הגדרות עוגיות"
    // a footer link only when there is something to choose
    footerLink: () => (askOn ? ' · <a href="#" data-cookie-settings>הגדרות עוגיות</a>' : ''),
  };
  LM.track = { purchase, step, event, adMeta }; // adMeta: sent with "pay", so the server can report the payment to Meta (only after "מאשר/ת")
  document.addEventListener('click', (e) => { const a = e.target.closest('[data-cookie-settings]'); if (a) { e.preventDefault(); showBanner(); } });

  if (clarityOn) { maskRoute(); window.addEventListener('hashchange', maskRoute); } // runs before the app draws the new page
  loadCf();
  if (agreed()) { loadPixel(); loadClarity(); }
  else if (askOn && !choice) {
    // the studio (owners and editors) is not asked
    const ask = () => { if (!route().startsWith('studio') && !closedNow()) showBanner(); };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ask); else ask();
  }
})();
