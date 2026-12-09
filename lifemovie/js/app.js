/* LifeMovie — bootstrap, subscriptions and routing */
(() => {
  const { U, ui } = LM; const S = LM.state; const ic = ui.ic;
  const app = () => document.getElementById('app');
  let started = false, slowTimer = null;

  function route() {
    const h = (location.hash || '#home').slice(1);
    const studio = h.startsWith('studio');
    if (!studio && LM.st && LM.st.unsub) { LM.st.unsub(); LM.st.unsub = null; LM.st.docFor = null; }
    if (studio) {
      if (!LM.data.isStudio) return LM.data.backend === 'cf' && !LM.auth.session() ? LM.client.login(h) : noAccess();
      if (h === 'studio') return LM.studio.dash();
      if (h === 'studio-orders') return LM.studio.orders();
      if (h === 'studio-archive') return LM.studio.archive();
      if (h === 'studio-settings') return LM.studio.settings();
      if (h.startsWith('studio-order-')) return LM.studio.order(h.slice('studio-order-'.length));
      return LM.studio.dash();
    }
    if (h === 'start') { if (!canOrder()) return; return LM.client.wizard(null); }
    if (h.startsWith('draft-')) { if (!canOrder()) return; return LM.client.wizard(h.slice(6)); }
    // the personal area needs a login with a one-time code (SMS / email)
    if ((h === 'my' || h.startsWith('track-') || h.startsWith('edit-')) && !LM.auth.session()) return LM.client.login(h);
    if (h.startsWith('edit-')) { const m = h.match(/^edit-(.+)-(\d)$/); if (m) return LM.client.wizard(m[1], +m[2], true); }
    if (h === 'terms') return LM.client.terms();
    if (h === 'privacy') return LM.client.privacy();
    if (h === 'accessibility') return LM.client.accessibility();
    if (h === 'my') return LM.client.mine();
    if (h.startsWith('track-')) return LM.client.track(h.slice(6));
    return LM.client.home();
  }
  // any label.f that sits right before a field without its own label gets wired to it (screen readers)
  let lblSeq = 0;
  const wireLabels = () => document.querySelectorAll('label.f:not([for])').forEach((l) => {
    const f = l.nextElementSibling; if (!f || !/^(INPUT|SELECT|TEXTAREA)$/.test(f.tagName)) return;
    if (!f.id) f.id = 'lf-' + (++lblSeq); l.htmlFor = f.id;
  });
  new MutationObserver(wireLabels).observe(document.getElementById('app') || document.body, { childList: true, subtree: true });
  LM.client.route = route;
  function canOrder() {
    if (LM.data.mode === 'cloud' && !LM.data.uid) { // anyone signed in with the link may order; the data rules keep each order private to its customer
      app().innerHTML = `<div class="loading"><div class="card" style="max-width:520px;text-align:center"><div class="empty" style="padding:0 0 10px"><div class="ic">${ic('lock', 'l')}</div></div><h3>כדי להזמין צריך להתחבר</h3><p class="muted" style="margin:8px 0 16px">התחברו לחשבון Claude ופתחו שוב את הקישור.</p><a class="btn" href="#home">חזרה לדף הבית</a></div></div>`;
      return false;
    }
    return true;
  }
  function noAccess() {
    app().innerHTML = `<div class="loading"><div class="card" style="max-width:480px;text-align:center"><div class="empty" style="padding:0 0 10px"><div class="ic">${ic('lock', 'l')}</div></div><h3>ממשק הסטודיו פרטי</h3><p class="muted" style="margin:8px 0 16px">רק בעלי העסק והעורכים יכולים לראות את ממשק הניהול.</p><a class="btn" href="#home">לאתר הלקוחות</a></div></div>`;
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
    const onErr = (e) => { console.warn('db', e); if (e && (e.code === 'revoked' || e.code === 'unavailable')) ui.toast('החיבור לנתונים נקטע. רעננו את הדף', 'err'); };
    LM.data.watchConfig((c) => { S.cfg = c || {}; if (started) rerender(); });
    LM.data.watchMine((list) => { S.mine = list; S.mineLoaded = true; if (started) rerender(); }, (e) => { S.mineLoaded = true; onErr(e); });
    if (LM.data.isStudio) LM.data.watchAll((list) => { S.all = list; S.allLoaded = true; if (started) rerender(); }, onErr);
    // give the first snapshots a moment so the first paint is complete
    await new Promise((r) => setTimeout(r, LM.data.mode === 'cloud' ? 600 : 30));
    started = true; clearTimeout(slowTimer);
    window.addEventListener('hashchange', () => { route(); window.scrollTo(0, 0); });
    route();
  }
  boot();
})();
