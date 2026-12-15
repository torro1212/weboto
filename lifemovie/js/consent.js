/* LifeMovie — visit statistics and ad measurement, with a cookie choice
   - Cloudflare Web Analytics: counts visits, where they came from, country and device. No cookies, nothing that identifies a visitor, so it needs no consent.
   - Meta Pixel (Facebook / Instagram ads): sets Meta cookies and tells Meta about the visit, so it loads ONLY after the visitor taps "מאשר/ת".
     Until META_PIXEL is filled in there is nothing that needs consent, so no banner is shown and the footer link stays hidden.
   The choice is kept in localStorage (lm_consent) with its date and text version; changing CONSENT_VER asks everyone again. */
window.LM = window.LM || {};
(() => {
  const CF_TOKEN = '6dc2db9ef3d944b0b49e44c005bafec3'; // Cloudflare Web Analytics site token for lifemovie.co.il (public by design)
  const META_PIXEL = '1909761373603371'; // the Meta Pixel (dataset) ID from Events Manager, digits only. Empty = no pixel and no banner.
  const CONSENT_VER = '1';
  const KEY = 'lm_consent';
  const live = /^(www\.)?lifemovie\.co\.il$|\.workers\.dev$/.test(location.hostname) && location.protocol === 'https:';
  const pixelOn = /^\d{6,20}$/.test(META_PIXEL);

  // routes whose address carries an order id, a login target or the studio: no ad events there
  const PUBLIC = /^(home|start|terms|privacy|accessibility|declaration|music|takedown)?$/;
  const route = () => (location.hash || '#home').slice(1);

  const read = () => { try { const c = JSON.parse(localStorage.getItem(KEY) || 'null'); return c && c.ver === CONSENT_VER ? c : null; } catch (e) { return null; } };
  const write = (ads) => { try { localStorage.setItem(KEY, JSON.stringify({ ads: !!ads, at: new Date().toISOString(), ver: CONSENT_VER })); } catch (e) { /* private mode: the choice lasts this visit */ } };
  let choice = read();
  const adsOk = () => pixelOn && !!(choice && choice.ads);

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
    window.fbq('track', 'PageView');
    // once per visit: someone opened the order form
    if (r === 'start') { let seen = false; try { seen = sessionStorage.getItem('lm_ic') === '1'; sessionStorage.setItem('lm_ic', '1'); } catch (e) { /* ignore */ } if (!seen) window.fbq('track', 'InitiateCheckout'); }
  }
  window.addEventListener('hashchange', pageView);

  // a paid order: amount and currency only, never names, phone, email or the story
  function purchase(o, amount) {
    if (!fbLoaded || !o) return;
    const v = Math.max(0, Math.round(+amount || 0));
    window.fbq('track', 'Purchase', { value: v, currency: 'ILS', content_type: 'product', content_ids: [String(o.pkg || 'film')] }, { eventID: 'order-' + String(o.code || o.id) });
  }

  // ---- the banner ----
  function hideBanner() { document.getElementById('ckBanner')?.remove(); }
  function showBanner() {
    if (!pixelOn) return;
    hideBanner();
    const b = document.createElement('section');
    b.id = 'ckBanner'; b.className = 'ck-banner'; b.setAttribute('role', 'region'); b.setAttribute('aria-label', 'בחירת עוגיות');
    b.innerHTML = `<div class="ck-in">
      <p class="ck-t"><b>עוגיות למדידת מודעות</b></p>
      <p class="ck-p">נשמח להשתמש בעוגיות של Meta (פייסבוק ואינסטגרם) כדי לדעת אילו מהמודעות שלנו עובדות. רק אם תאשרו, והאתר עובד אותו דבר גם בלי. <a href="#privacy">פרטים במדיניות הפרטיות</a></p>
      <div class="ck-btns"><button type="button" class="btn" data-ck="1">מאשר/ת</button><button type="button" class="btn ghost" data-ck="0">רק עוגיות הכרחיות</button></div>
    </div>`;
    b.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-ck]'); if (!btn) return;
      const ads = btn.dataset.ck === '1';
      const was = adsOk();
      write(ads); choice = read() || { ads };
      hideBanner();
      if (ads) loadPixel(); else if (was) revokePixel();
      if (LM.ui && LM.ui.toast) LM.ui.toast(ads ? 'תודה, הבחירה נשמרה' : 'נשמר: רק עוגיות הכרחיות');
    });
    document.body.appendChild(b);
  }

  LM.consent = {
    enabled: () => pixelOn,
    ads: adsOk,
    open: showBanner, // the footer's "הגדרות עוגיות"
    // a footer link only when there is something to choose
    footerLink: () => (pixelOn ? ' · <a href="#" data-cookie-settings>הגדרות עוגיות</a>' : ''),
  };
  LM.track = { purchase };
  document.addEventListener('click', (e) => { const a = e.target.closest('[data-cookie-settings]'); if (a) { e.preventDefault(); showBanner(); } });

  loadCf();
  if (adsOk()) loadPixel();
  else if (pixelOn && !choice) {
    // the studio (owners and editors) is not asked
    const ask = () => { if (!route().startsWith('studio')) showBanner(); };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ask); else ask();
  }
})();
