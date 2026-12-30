/* LifeMovie — bootstrap, subscriptions and routing */
(() => {
  const { U, ui } = LM; const S = LM.state; const ic = ui.ic;
  const app = () => document.getElementById('app');
  let started = false, slowTimer = null;

  function route() {
    const h = (location.hash || '#home').slice(1);
    if (LM.client.gBusy) return; // a Google login is being claimed (client.js googleDone)
    // back from the Google sign-in (worker/index.js googleRoute)
    if (h.startsWith('google-fail-')) { history.replaceState(null, '', '#' + h.slice(12)); return LM.client.login(h.slice(12), 'הכניסה עם Google לא הושלמה. אפשר לנסות שוב או להיכנס עם קוד'); }
    if (h.startsWith('google-')) return LM.client.googleDone(h.slice(7));
    const studio = h.startsWith('studio');
    if (!studio && LM.st && LM.st.unsub) { LM.st.unsub(); LM.st.unsub = null; LM.st.docFor = null; }
    if (studio) {
      if (!LM.data.isStudio) {
        if (LM.data.backend === 'cf' && (!LM.auth.session() || LM.data.mfa === 'login')) return LM.client.login(h);
        return LM.data.mfa ? LM.client.mfa(h) : noAccess();
      }
      if (h === 'studio') return LM.studio.dash();
      if (h === 'studio-orders') return LM.studio.orders();
      if (h === 'studio-archive') return LM.studio.archive();
      if (h === 'studio-settings') return LM.studio.settings();
      if (h === 'studio-stats') return LM.studio.stats();
      if (h.startsWith('studio-order-')) return LM.studio.order(h.slice('studio-order-'.length));
      return LM.studio.dash();
    }
    // a package's own link (#start-classic, from the cards or shared): the same as picking that card, then the order page
    if (h.startsWith('start-')) { const pk = h.slice(6); if (LM.C.packages.some((p) => p.id === pk)) { try { sessionStorage.setItem('lm-pkg', pk); } catch (e) {} } location.replace('#start'); return; }
    if (h === 'start') { if (!canOrder()) return; return LM.client.wizard(null); }
    if (h.startsWith('draft-')) { if (!canOrder()) return; return LM.client.wizard(h.slice(6)); }
    // the personal area needs a login: a one-time code by SMS, or Google
    if ((h === 'my' || h.startsWith('track-') || h.startsWith('edit-') || /^r?pa(id|yfail)-/.test(h)) && !LM.auth.session()) return LM.client.login(h);
    // back from Cardcom's payment page (worker/index.js ccBack): the order, or an extra revision round
    if (h.startsWith('paid-')) return LM.client.paid(h.slice(5), 'order');
    if (h.startsWith('rpaid-')) return LM.client.paid(h.slice(6), 'round');
    if (h.startsWith('payfail-')) return LM.client.payFail(h.slice(8), 'order');
    if (h.startsWith('rpayfail-')) return LM.client.payFail(h.slice(9), 'round');
    if (h.startsWith('edit-')) { const m = h.match(/^edit-(.+)-(\d)$/); if (m) return LM.client.wizard(m[1], +m[2], true); }
    if (h === 'terms') return LM.client.terms();
    if (h === 'privacy') return LM.client.privacy();
    if (h === 'accessibility') return LM.client.accessibility();
    if (['declaration', 'music', 'takedown'].includes(h)) return LM.client.legal(h);
    if (h === 'my') return LM.client.mine();
    if (h.startsWith('track-')) return LM.client.track(h.slice(6));
    return LM.client.home();
  }
  // form semantics shared by every view (runs right after each render, before the browser paints):
  // - a label.f right before a field labels it; right before a group of buttons it names the group
  // - a field shown as invalid (.in.err) gets aria-invalid and is described by the error under it
  let lblSeq = 0;
  const uid = (e, p) => e.id || (e.id = p + '-' + (++lblSeq));
  const wireForms = () => {
    document.querySelectorAll('label.f:not([for])').forEach((l) => {
      const f = l.nextElementSibling; if (!f) return;
      if (/^(INPUT|SELECT|TEXTAREA)$/.test(f.tagName)) { l.htmlFor = uid(f, 'lf'); return; }
      if (f.matches('.seg,.chips,.pick-grid,.ev-grid,.pk-pick') && !f.hasAttribute('aria-labelledby')) { if (!f.getAttribute('role')) f.setAttribute('role', 'group'); f.setAttribute('aria-labelledby', uid(l, 'lg')); }
    });
    document.querySelectorAll('.in').forEach((f) => {
      const bad = f.classList.contains('err');
      if (bad) f.setAttribute('aria-invalid', 'true'); else if (f.getAttribute('aria-invalid') === 'true') f.removeAttribute('aria-invalid');
      const m = f.parentElement && Array.from(f.parentElement.querySelectorAll(':scope > .err-msg')).find((x) => x.textContent.trim());
      const ids = (f.getAttribute('aria-describedby') || '').split(/\s+/).filter((x) => x && !x.startsWith('em-'));
      if (bad && m) { if (!m.id) m.id = 'em-' + (++lblSeq); ids.push(m.id); }
      if (ids.length) f.setAttribute('aria-describedby', ids.join(' ')); else f.removeAttribute('aria-describedby');
    });
    // the skip link points at this view's <main> (a real, focusable target)
    const m = document.querySelector('#app main'), sk = document.querySelector('.skip-link');
    if (m && sk) { if (!m.id) m.id = 'main-content'; if (!m.hasAttribute('tabindex')) m.setAttribute('tabindex', '-1'); if (sk.getAttribute('href') !== '#' + m.id) sk.setAttribute('href', '#' + m.id); }
  };
  new MutationObserver(wireForms).observe(document.getElementById('app') || document.body, { childList: true, subtree: true });
  // every view gets its own title (2.4.2)
  const TITLES = { home: '', terms: 'תקנון', privacy: 'מדיניות פרטיות', accessibility: 'הצהרת נגישות', declaration: 'הצהרת המזמין', music: 'מדיניות מוזיקה', takedown: 'בקשה להסרת תוכן', my: 'ההזמנות שלי', start: 'הזמנת סרט', studio: 'סטודיו · לוח בקרה', 'studio-stats': 'סטודיו · נתוני גלישה', 'studio-orders': 'סטודיו · הזמנות', 'studio-archive': 'סטודיו · ארכיון', 'studio-settings': 'סטודיו · הגדרות' };
  const setTitle = () => {
    const h = (location.hash || '#home').slice(1);
    let t = TITLES[h];
    if (t == null) t = h.startsWith('track-') ? 'מעקב הזמנה' : h.startsWith('studio-order-') ? 'סטודיו · הזמנה' : h.startsWith('draft-') || h.startsWith('edit-') ? 'הזמנת סרט' : '';
    if ((h === 'my' || h.startsWith('track-') || h.startsWith('studio')) && document.getElementById('lgTo') || document.getElementById('otpCode') && !document.querySelector('.wz')) t = 'כניסה לאזור האישי';
    const step = document.querySelector('.wz-stepno');
    if (step) t = 'הזמנת סרט · ' + step.textContent.trim();
    document.title = t ? t + ' · LifeMovie' : 'LifeMovie · כשהחיים הופכים לסרט';
  };
  LM.ui.setTitle = setTitle;
  new MutationObserver(setTitle).observe(document.getElementById('app') || document.body, { childList: true });
  LM.client.route = route;
  function canOrder() {
    if (LM.data.mode === 'cloud' && !LM.data.uid) { // anyone signed in with the link may order; the data rules keep each order private to its customer
      app().innerHTML = `<main class="loading"><div class="card" style="max-width:520px;text-align:center"><div class="empty" style="padding:0 0 10px"><div class="ic">${ic('lock', 'l')}</div></div><h1 class="as-h3">לא הצלחנו לפתוח הזמנה כרגע</h1><p class="muted" style="margin:8px 0 16px">זו תקלה זמנית אצלנו. נסו שוב בעוד רגע, או כתבו לנו: <span class="ltr" dir="ltr">support@lifemovie.co.il</span></p><a class="btn" href="#home">חזרה לדף הבית</a></div></main>`;
      return false;
    }
    return true;
  }
  function noAccess() {
    app().innerHTML = `<main class="loading"><div class="card" style="max-width:480px;text-align:center"><div class="empty" style="padding:0 0 10px"><div class="ic">${ic('lock', 'l')}</div></div><h1 class="as-h3">ממשק הסטודיו פרטי</h1><p class="muted" style="margin:8px 0 16px">רק בעלי העסק והעורכים יכולים לראות את ממשק הניהול.</p><a class="btn" href="#home">לאתר הלקוחות</a></div></main>`;
  }
  // rerender current view when data changes (without clobbering typing)
  const rerender = () => ui.schedule(() => {
    const h = (location.hash || '#home').slice(1);
    if (h === 'start' || h.startsWith('draft-') || h.startsWith('edit-')) { LM.client.syncWizard(); if (LM.wz && !LM.wz.o) route(); return; }
    if (h === 'home' || h === '') return; // static page; avoid resetting scroll
    route();
  });

  async function boot() {
    app().innerHTML = `<div class="loading"><img src="media/brand/logo.png" alt="LifeMovie" style="width:180px"><div class="spin dark"></div></div>`;
    slowTimer = setTimeout(() => { if (!started) { const l = document.querySelector('.loading'); if (l) l.insertAdjacentHTML('beforeend', '<p class="small muted">החיבור לנתונים לוקח יותר זמן מהרגיל…</p>'); } }, 10000);
    try { await LM.data.init(); } catch (e) { console.error('init', e); }
    if (LM.data.down) { // the server did not answer: no demo on the live site, just a way to try again
      clearTimeout(slowTimer);
      app().innerHTML = `<main class="loading"><div class="card" style="max-width:480px;text-align:center"><h1 class="as-h3">האתר לא זמין כרגע</h1><p class="sub">לא הצלחנו להתחבר. נסו שוב בעוד רגע.</p><button class="btn" id="retry" style="margin-top:12px">ניסיון נוסף</button></div></main>`;
      document.getElementById('retry').addEventListener('click', () => location.reload());
      return;
    }
    const onErr = (e) => { console.warn('db', e); if (e && (e.code === 'revoked' || e.code === 'unavailable')) ui.toast('החיבור לנתונים נקטע. רעננו את הדף', 'err'); };
    // the first paint waits for the site's settings and the visitor's own orders (or 600 ms at most), not a fixed pause
    const got = { cfg: false, mine: false }; let firstIn = null; const first = new Promise((r) => { firstIn = r; });
    const arrived = (k) => { got[k] = true; if (got.cfg && got.mine && !LM.data.isStudio) firstIn(); };
    LM.data.watchConfig((c) => { S.cfg = c || {}; arrived('cfg'); if (started) rerender(); });
    LM.data.watchMine((list) => { S.mine = list; S.mineLoaded = true; arrived('mine'); if (started) rerender(); }, (e) => { S.mineLoaded = true; arrived('mine'); onErr(e); });
    if (LM.data.isStudio) LM.data.watchAll((list) => { S.all = list; S.allLoaded = true; if (started) rerender(); }, onErr);
    await Promise.race([first, new Promise((r) => setTimeout(r, LM.data.mode === 'cloud' ? 600 : 30))]);
    started = true; clearTimeout(slowTimer);
    // on a route change the page heading takes focus, so keyboard and screen-reader users start at the new content
    window.addEventListener('hashchange', () => { route(); window.scrollTo(0, 0); const h = ui.mainHeading(); if (h && !document.querySelector('[role=dialog]')) h.focus({ preventScroll: true }); });
    route();
  }
  boot();
})();
