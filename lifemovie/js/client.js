/* LifeMovie — customer experience */
window.LM = window.LM || {};
(() => {
  const { U, C, ui } = LM; const ic = ui.ic, esc = U.esc;
  const S = LM.state;
  const app = () => document.getElementById('app');

  /* ---------- shared chrome ---------- */
  const header = () => `
  <header class="top"><div class="wrap">
    <a href="#home" aria-label="LifeMovie — דף הבית"><img class="logo" src="media/brand/logo.png" alt="LifeMovie"></a>
    <nav aria-label="ניווט ראשי">
      <a class="hide-sm" href="#home" data-scroll="films">סרטים</a>
      <a class="hide-sm" href="#home" data-scroll="how">איך זה עובד</a>
      <a class="hide-sm" href="#home" data-scroll="packages">חבילות</a>
      <a href="#my">${ic('film', 's')}<span>ההזמנות שלי</span></a>
      ${LM.data.isStudio ? `<a href="#studio">${ic('dash', 's')}<span>סטודיו</span></a>` : ''}
    </nav>
    <a class="btn top-cta" href="#start">ליצירת הסרט שלכם</a>
  </div></header>`;
  const footer = () => `
  <footer class="foot"><div class="wrap">
    <div class="stack"><img src="media/brand/logo-light.png" alt="LifeMovie"><p>כשהחיים הופכים לסרט. סרטי חיים קולנועיים בהתאמה אישית.</p></div>
    <div class="stack small"><p>${ic('shield', 's')} החומרים נשמרים באחסון פרטי, נגישים רק לכם ולצוות ההפקה, ונמחקים אוטומטית לאחר המסירה לפי המדיניות.</p>
    <p><a href="#terms">תקנון</a> · <a href="#privacy">מדיניות פרטיות</a> · <a href="#accessibility">הצהרת נגישות</a></p>
    <p>© ${esc((S.cfg && S.cfg.legal && S.cfg.legal.bizName) || 'LifeMovie')} · כל הזכויות שמורות</p></div>
  </div></footer>`;

  LM.client = {};
  /* ---------- demo film: Yossi (fictional) ---------- */
  const yossiSrc = () => { const c = navigator.connection; const small = Math.min(screen.width, screen.height) * (window.devicePixelRatio || 1) < 1000 || window.innerWidth < 900 || (c && (c.saveData || /2g|3g/.test(c.effectiveType || ''))); return 'media/demo/yossi/yossi-' + (small ? '720' : '1080') + '.mp4'; };
  // one player at a time: the popup pauses the hero (trailer or film) and resumes the trailer on close
  const playYossi = (at) => {
    const hv = ui.$('.screen video'); const wasTrailer = hv && !hv.dataset.full && !hv.paused;
    if (hv) { hv.dataset.hold = '1'; hv.pause(); }
    ui.video(yossiSrc(), 'יוסי, הנהג של החיים', at, 'media/demo/yossi/poster.jpg', () => { if (hv && !hv.dataset.user) { delete hv.dataset.hold; if (wasTrailer) hv.play().catch(() => {}); } });
  };
  // the hero screen turns into the film player in place (no popup, trailer stops)
  const playHero = () => {
    const scr = ui.$('.screen'); const v = scr && scr.querySelector('video'); if (!v) return playYossi();
    if (!v.dataset.full) {
      v.dataset.full = '1'; v.pause(); ui.$('[data-trpause]')?.remove(); v.loop = false; v.muted = false; v.controls = true; v.removeAttribute('aria-hidden');
      v.poster = 'media/demo/yossi/poster.jpg'; v.src = yossiSrc(); scr.classList.add('playing');
      scr.removeAttribute('role'); scr.removeAttribute('tabindex');
    }
    ui.$$('.film video').forEach((o) => o.pause());
    v.play().catch(() => {}); if (scr.getBoundingClientRect().top < 0 || scr.getBoundingClientRect().bottom > innerHeight) scr.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };
  const DAPHNA = { len: '5:18' }, MAYA = { len: '3:48' };
  const daphnaSrc = () => yossiSrc().replace('yossi/yossi-', 'daphna/daphna-');
  const mayaSrc = () => yossiSrc().replace('yossi/yossi-', 'maya/maya-');
  // muted preview loop: only when visible, never on data-saver or reduced motion
  function trailer() {
    const v = ui.$('video.trailer'); if (!v) return;
    const pb = ui.$('[data-trpause]');
    if (pb) pb.addEventListener('click', () => {
      const stop = pb.getAttribute('aria-pressed') !== 'true';
      pb.setAttribute('aria-pressed', String(stop)); pb.innerHTML = ic(stop ? 'play' : 'pause', 's');
      pb.setAttribute('aria-label', stop ? 'הפעלת הווידאו ברקע' : 'עצירת הווידאו המתנגן ברקע');
      if (stop) { v.dataset.hold = '1'; v.dataset.user = '1'; v.pause(); } else { delete v.dataset.hold; delete v.dataset.user; v.preload = 'auto'; v.play().catch(() => {}); }
    });
    const c = navigator.connection; if ((c && c.saveData) || matchMedia('(prefers-reduced-motion: reduce)').matches) { v.removeAttribute('autoplay'); return; }
    if (!('IntersectionObserver' in window)) { v.play().catch(() => {}); return; }
    const io = new IntersectionObserver(([en]) => { if (!document.body.contains(v) || v.dataset.full) return io.disconnect(); if (v.dataset.hold) return; if (en.isIntersecting) { v.preload = 'auto'; v.play().catch(() => {}); } else v.pause(); }, { threshold: 0.25 });
    io.observe(v);
  }


  /* ---------- landing ---------- */
  LM.client.home = () => {
    const pk = C.packages.map((p) => LM.pkg(p.id, S.cfg));
    app().innerHTML = header() + `
    <main>
      <section class="hero home-hero"><div class="wrap">
        <div>
          <h1 class="title-img"><img src="media/brand/title.jpg" alt="כשהחיים הופכים לסרט" width="1200" height="277"></h1>
          <p class="lead">התמונות מכל התקופות, הסיפור שאתם מספרים, וסרט אחד עם קריינות ומוזיקה. לרגע שכולם רואים יחד באירוע.</p>
          <div class="cta"><a class="btn lg" href="#start">ליצירת הסרט שלכם ${ic('left', 's')}</a></div>
        </div>
        <div class="hero-media">
          <div class="scr-wrap"><div class="screen" data-play role="button" tabindex="0"><span class="sr-only">ניגון הסרט: </span>
            <video class="trailer" muted loop playsinline autoplay preload="none" poster="media/demo/yossi/poster.jpg" aria-hidden="true"><source src="media/demo/yossi/yossi-trailer.mp4" type="video/mp4"></video>
            <div class="cap"><span><b>יוסי, הנהג של החיים</b></span><span>4:10</span></div>
          </div>
          <button type="button" class="tr-pause" data-trpause aria-pressed="false" aria-label="עצירת הווידאו המתנגן ברקע">${ic('pause', 's')}</button></div>
        </div>
      </div>
      <div class="wrap"><ul class="checks">
        <li>${ic('check', 's')} תסריט אישי</li><li>${ic('check', 's')} שחזור וצביעת תמונות</li><li>${ic('check', 's')} קריינות ומוזיקה</li><li>${ic('check', 's')} צפייה ותיקונים לפני מסירה</li>
      </ul></div></section>

      <section class="band" id="how"><div class="wrap">
        <div class="sec-head center"><h2>שלושה צעדים.<br>וסרט שכולם יזכרו.</h2><p>כ־20 דקות מהטלפון, מתי שנוח. את השאר אנחנו עושים.</p></div>
        <ol class="steps3">
          <li><span class="n">1</span><h3>מספרים את הסיפור</h3><p>שאלות מנחות עוזרות להיזכר. כותבים לפי תחנות חיים, או מעלים מסמך.</p></li>
          <li><span class="n">2</span><h3>מעלים תמונות</h3><p>כמה תמונות בבת אחת, מכל התקופות. גם ישנות, דהויות ומקופלות.</p></li>
          <li><span class="n">3</span><h3>צופים ומאשרים</h3><p>אנחנו מפיקים, אתם רואים כל שלב, מבקשים תיקונים, ומורידים את הסרט לאירוע.</p></li>
        </ol>
        <p class="center" style="margin-top:34px"><a class="btn lg" href="#start">ליצירת הסרט שלכם ${ic('left', 's')}</a></p>
      </div></section>

      <section class="band" id="films"><div class="wrap">
        <div class="sec-head center"><h2>יש רגעים<br>שקשה להסביר במילים.</h2><p>צפו בסרטים שהפקנו. לחצו לצפייה כאן, עם קול.</p></div>
        <div class="films">
          ${[['yossi', 'יוסי, הנהג של החיים', 'יום הולדת 70', '4:10', 'media/demo/yossi/poster.jpg'], ['daphna', 'דפנה, הצלצול האחרון', 'פרישה לגמלאות', DAPHNA.len, 'media/demo/daphna/poster.jpg'], ['maya', 'מאיה וגדעון, על אותו התדר', 'חתונת זהב', MAYA.len, 'media/demo/maya/poster.jpg']].map(([id, h, ev, len, poster]) => `
          <article class="film" data-film="${id}">
            <div class="th" role="button" tabindex="0"><span class="sr-only">ניגון: ${h}, </span><img src="${poster}" alt="" loading="lazy" width="1280" height="720"><span class="pl"><span>${ic('play', 'l')}</span></span><span class="t">${len}</span><span class="ev">${ev}</span></div>
            <div class="tx"><b>${h}</b></div>
          </article>`).join('')}
        </div>
      </div></section>

      <section class="band" style="background:var(--paper)"><div class="wrap">
        <div class="sec-head"><p class="eyebrow">מה נכנס לסרט</p><h2>כל מה שהופך סיפור לסרט</h2></div>
        <div class="feat-grid">
          ${[['doc', 'תסריט אישי', 'אנחנו כותבים את הסיפור מהזיכרונות שלכם, ומחלקים אותו לפרקים לפי תחנות החיים.'], ['mic', 'קריינות', 'קריין מקצועי שמספר את הסיפור, או הקול של מישהו מהמשפחה.'], ['wand', 'שחזור סצנות', 'רגעים שאין להם תמונה, כמו הריקוד הראשון, נבנים מחדש מהסיפור, בסגנון התקופה.'], ['heart', 'ברכות מהמשפחה', 'משפטים או סרטונים קצרים מהילדים והנכדים, שנשזרים בסוף הסרט.'], ['music', 'מוזיקה ועריכה', 'פסקול שמתאים לאווירה, ועריכה קולנועית עם תנועת מצלמה ומעברים.'], ['photo', 'תמונות שמתעוררות', 'גם תמונה דהויה או מקופלת נכנסת לסרט: משוחזרת, צבועה ובתנועה.']].map(([i, h, p]) => `<div class="fx"><span class="ic">${ic(i)}</span><div><h3>${h}</h3><p class="muted">${p}</p></div></div>`).join('')}
        </div>
      </div></section>

      <section class="band" id="packages"><div class="wrap">
        <div class="sec-head"><p class="eyebrow">חבילות</p><h2>בוחרים את אורך הסיפור</h2><p>כל החבילות כוללות תסריט אישי, עריכה מקצועית ומסירה דיגיטלית פרטית.</p></div>
        <div class="pk-grid">${pk.map((p) => `
          <div class="card pk ${p.featured ? 'feat' : ''}">
            <div class="row between"><h3 style="font-size:22px">${esc(p.name)}</h3>${p.featured ? '<span class="badge gold">הכי פופולרי</span>' : ''}</div>
            <p class="muted">${esc(p.tagline)} · ${esc(p.minutes)}</p>
            <div class="price">${U.money(p.price)} <small>כולל מע״מ</small></div>
            <ul>${p.features.map((f) => `<li>${ic('check', 's')}<span>${esc(f)}</span></li>`).join('')}<li>${ic('clock', 's')}<span>עד ${p.days} ימי עבודה</span></li></ul>
            <a class="btn ${p.featured ? 'gold' : 'ghost'}" href="#start" data-pkg="${p.id}">בחירה בחבילה</a>
          </div>`).join('')}</div>
      </div></section>


      <section class="band"><div class="wrap" style="max-width:820px">
        <div class="sec-head"><p class="eyebrow">שאלות נפוצות</p><h2>לפני שמתחילים</h2></div>
        ${C.faq.map(([q, a]) => `<details class="faq"><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')}
      </div></section>

      <section class="band cta-band"><div class="wrap">
        <h2>הסיפור כבר קיים. רק צריך להקרין אותו.</h2>
        <p>מתחילים עכשיו, שומרים בכל שלב, וממשיכים מכל מכשיר.</p>
        <a class="btn gold" href="#start">מתחילים את הסרט ${ic('left', 's')}</a>
      </div></section>
    </main>` + footer();
    // behaviour
    ui.$$('[data-play]').forEach((b) => { b.addEventListener('click', (e) => { if (b.classList.contains('screen') && ui.$('.screen video').dataset.full) return; playHero(); }); b.addEventListener('keydown', (e) => { if (b.dataset.full || (b.querySelector('video') || {}).dataset?.full) return; if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); b.click(); } }); });
    // films play in place: the card turns into a player; any other playing video pauses
    const playFilm = (card) => {
      const th = card.querySelector('.th'); let v = th.querySelector('video');
      if (!v) {
        const id = card.dataset.film, src = id === 'daphna' ? daphnaSrc() : id === 'maya' ? mayaSrc() : yossiSrc();
        v = document.createElement('video'); v.controls = true; v.playsInline = true; v.preload = 'auto'; v.poster = th.querySelector('img').src; v.src = src;
        th.classList.add('playing'); th.removeAttribute('role'); th.removeAttribute('tabindex'); th.innerHTML = ''; th.appendChild(v);
        v.addEventListener('play', () => ui.$$('video').forEach((o) => { if (o !== v && !o.paused) { if (o.classList.contains('trailer') && !o.dataset.full) o.dataset.hold = '1'; o.pause(); } }));
      }
      v.play().catch(() => {});
    };
    ui.$$('.film .th').forEach((th) => { th.addEventListener('click', () => { if (!th.classList.contains('playing')) playFilm(th.closest('.film')); }); th.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && !th.classList.contains('playing')) { e.preventDefault(); playFilm(th.closest('.film')); } }); });
    trailer();
    ui.$$('[data-pkg]').forEach((a) => a.addEventListener('click', () => { try { sessionStorage.setItem('lm-pkg', a.dataset.pkg); } catch (e) {} }));
    bindScrollLinks();
  };
  function bindScrollLinks() {
    ui.$$('[data-scroll]').forEach((a) => a.addEventListener('click', (e) => { const t = document.getElementById(a.dataset.scroll); if (t) { e.preventDefault(); t.scrollIntoView({ behavior: 'smooth' }); } }));
  }

  /* ---------- wizard ---------- */
  const STEPS = [
    { id: 'pkg', label: 'חבילה' }, { id: 'contact', label: 'פרטים' }, { id: 'summary', label: 'תשלום' },
    { id: 'event', label: 'האירוע' }, { id: 'hero', label: 'גיבור הסרט' }, { id: 'story', label: 'הסיפור' }, { id: 'photos', label: 'תמונות' }, { id: 'style', label: 'סגנון' },
  ];
  // before payment only package → details → payment; the film itself is built after the charge
  const PRE = [0, 1, 2], POST = [3, 4, 5, 6, 7];
  const S_EVENT = 3, S_STORY = 5, S_PHOTOS = 6, S_STYLE = 7;
  LM.client.STEP = { event: S_EVENT, story: S_STORY, photos: S_PHOTOS, style: S_STYLE };
  const W = { o: null, step: 0, created: false, edit: false, sel: new Set(), filter: 'all', qi: {}, open: null, err: {}, saveState: '' };
  LM.wz = W;

  const blank = () => ({
    id: 'ord-' + U.id(), code: U.code(), status: 'draft', step: 0, createdAt: U.now(), updatedAt: U.now(),
    event: { type: '', custom: '', date: '', venue: '', unknownDate: false }, pkg: '', extras: [],
    hero: { name: '', nickname: '', gender: 'm', birthYear: '', relation: '', traits: [], about: '' },
    story: { mode: 'stations', stations: {}, free: '', doc: null }, photos: {},
    style: { mood: '', narration: 'pro-m', music: 'piano', song: '', humor: 1, elements: ['restore', 'timeline', 'subtitles'], notes: '', avoid: '', ending: '' },
    contact: { name: '', phone: '', email: '', relation: '', channel: 'whatsapp', consent: false },
    requests: {}, outbox: {}, timeline: {}, revisions: {},
  });

  LM.client.wizard = (oid, step, edit) => {
    const ex = oid && S.mine.find((o) => o.id === oid);
    if (oid && W.o && W.o.id === oid && !edit && !W.edit) { if (step != null) W.step = step; }
    else if (oid) {
      if (!ex) { if (!S.mineLoaded) { app().innerHTML = `<div class="loading"><div class="spin dark"></div><p>טוענים את ההזמנה…</p></div>`; return; } location.hash = '#my'; return; }
      if (ex.status !== 'draft' && !edit) { location.hash = '#track-' + oid; return; }
      if (edit && !ownedBy(ex)) { location.hash = '#track-' + oid; return; }
      if (edit && (ex.status === 'draft' || !ex.payment || ex.payment.status !== 'paid')) { location.hash = ex.status === 'draft' ? '#draft-' + oid : '#track-' + oid; return; } // building the film opens only after payment
      W.o = U.merge(blank(), U.clone(ex)); W.created = true; W.step = edit ? (POST.includes(step) ? step : S_EVENT) : PRE.includes(step) ? step : Math.min(ex.step || 0, 2);
    } else if (!W.o || W.created || W.o.status !== 'draft' || W.edit) {
      W.o = blank(); W.created = false; W.step = 0; let pk = null; try { pk = sessionStorage.getItem('lm-pkg'); sessionStorage.removeItem('lm-pkg'); } catch (e) {} if (pk) W.o.pkg = pk;
    }
    W.edit = !!edit; W.sel.clear(); W.err = {};
    renderWizard();
  };
  // keep wizard photos in sync with uploads from other devices
  LM.client.syncWizard = () => {
    if (!W.o || !W.created) return;
    const ex = S.mine.find((o) => o.id === W.o.id); if (!ex) return;
    const before = Object.keys(W.o.photos || {}).length;
    W.o.photos = U.merge(ex.photos || {}, W.o.photos || {});
    W.o.status = ex.status; W.o.requests = ex.requests;
    if (Object.keys(W.o.photos).length !== before && STEPS[W.step].id === 'photos') ui.schedule(renderWizard);
  };

  const editable = (o) => ['draft', 'new', 'materials', 'script'].includes(o.status) || W.edit;
  function save(fields, immediate) {
    W.saveState = 'saving'; paintSave();
    clearTimeout(W._t);
    const run = async () => {
      try {
        if (!W.created) { await LM.data.createOrder(U.clone(W.o)); W.created = true; try { history.replaceState(null, '', '#draft-' + W.o.id); } catch (e) {} }
        else { const p = {}; (fields || ['event', 'pkg', 'extras', 'hero', 'story', 'style', 'contact', 'step']).forEach((k) => (p[k] = U.clone(W.o[k]))); if (W.edit) p.clientUpdatedAt = U.now(); await LM.data.patch(LM.data.uid, W.o.id, p); }
        W.saveState = 'ok';
      } catch (e) { console.error(e); W.saveState = 'err'; if (e && e.code === 'invalid_argument' && !LM.data.canWrite) ui.toast('אין הרשאת כתיבה בקישור הזה', 'err'); }
      paintSave();
    };
    if (immediate) { W._pending = null; return run(); }
    W._pending = run;
    W._t = setTimeout(() => { W._pending = null; run(); }, 700);
  }
  const flush = () => { if (W._pending) { clearTimeout(W._t); const r = W._pending; W._pending = null; r(); } };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
  window.addEventListener('pagehide', flush);
  window.addEventListener('hashchange', flush);
  function paintSave() {
    const el = document.getElementById('wzSave'); if (!el) return;
    el.className = 'wz-save ' + (W.saveState === 'ok' ? 'ok' : '');
    el.innerHTML = W.saveState === 'saving' ? '<span class="spin dark" style="width:14px;height:14px"></span> שומר…' : W.saveState === 'ok' ? ic('check', 's') + ' נשמר' : W.saveState === 'err' ? 'השמירה נכשלה, ננסה שוב' : (W.created ? ic('check', 's') + ' נשמר' : 'שמירה אוטומטית');
  }

  function renderWizard() {
    const o = W.o, st = STEPS[W.step];
    const steps = W.edit ? POST : PRE;
    const pos = steps.indexOf(W.step);
    const pct = ((pos + 1) / steps.length) * 100;
    app().innerHTML = `
    <div class="wz">
      <header class="wz-top"><div class="wrap">
        <a href="${W.edit ? '#track-' + o.id : '#home'}" aria-label="יציאה">${W.edit ? `<span class="row small" style="text-decoration:none">${ic('right', 's')} חזרה למעקב</span>` : '<img src="media/brand/logo.png" alt="LifeMovie">'}</a>
        <span class="wz-stepno">שלב ${pos + 1} מתוך ${steps.length} · ${STEPS[W.step].label}</span>
        <span id="wzSave" class="wz-save"></span>
      </div>
      <div class="prog"><i style="width:${pct}%"></i></div>
      <div class="wrap"><nav class="wz-steps" aria-label="שלבי ההזמנה">${steps.map((i) => `<button type="button" data-go="${i}" ${i === W.step ? 'aria-current="step"' : ''} class="${i === W.step ? 'on' : i < W.step || stepDone(i) ? 'done' : ''}" ${!W.created && i > 0 && !W.edit ? 'disabled' : ''}>${stepDone(i) && i !== W.step ? '✓ ' : ''}${STEPS[i].label}</button>`).join('')}</nav></div></header>
      <main class="wz-body" id="wzBody"><h1 class="sr-only">הזמנת סרט · ${STEPS[W.step].label}</h1>${body(st.id)}</main>
      <div class="wz-bar"><div class="in-bar">
        ${pos > 0 ? `<button class="btn ghost" data-prev>${ic('right', 's')} הקודם</button>` : ''}
        ${st.id === 'summary' ? `<button class="btn gold next" data-paybar ${!LM.pkg(o.pkg, S.cfg) || !o.contact.phone ? 'disabled' : ''}>לתשלום · ${U.money(LM.pricing(o, S.cfg).total)}</button>` : `<button class="btn next" data-next>${W.edit && pos === steps.length - 1 ? (o.materialsSubmittedAt ? 'שמירה וחזרה למעקב' : 'שליחה לסטודיו') : nextLabel(st.id)} ${ic('left', 's')}</button>`}
      </div></div>
    </div>`;
    paintSave(); bindWizard(st.id);
    window.scrollTo({ top: 0 });
    ui.centerTab(document.querySelector('.wz-steps .on'));
  }
  const nextLabel = (id) => (id === 'contact' ? (verified(W.o) ? 'לתשלום' : W.otp ? 'אימות והמשך' : 'שליחת קוד אימות') : { story: 'המשך לתמונות', photos: 'המשך לסגנון' }[id] || 'המשך');
  const verified = (o) => { const v = o.contact && o.contact.verified; return !!(v && (v.to === U.normPhone(o.contact.phone) || (v.to === String(o.contact.email || '').trim().toLowerCase() && o.contact.email))); };
  function stepDone(i) {
    const o = W.o; const id = STEPS[i].id;
    if (id === 'event') return !!o.event.type; if (id === 'pkg') return !!o.pkg; if (id === 'hero') return !!o.hero.name;
    if (id === 'story') return LM.completeness(o).items.find((x) => x.id === 'story').ok;
    if (id === 'photos') return U.vals(o.photos).length > 0; if (id === 'style') return !!o.style.mood;
    if (id === 'contact') return !!(o.contact.name && o.contact.phone && o.contact.consent); return false;
  }

  const g = (t) => U.g(W.o.hero, t);
  const heroName = () => { const H = W.o.hero; if (H.gender === 'p') return H.nickname || joinHe(heroes().map((x) => (x.name || '').split(' ')[0]).filter(Boolean)) || 'הם'; return H.nickname || H.name.split(' ')[0] || g('{הוא|היא}'); };
  // hero step: הוא / היא / הם — each choice keeps its own details; "הם" asks for two people
  function heroStep() {
    const o = W.o, H = o.hero, P = H.gender === 'p';
    const ppl = P ? heroes() : [];
    const person = (x, i) => `
        <div class="hero-person"><label class="hp-ph ${x.photo ? 'has' : ''}" for="hpIn" data-hpfor="${i}" aria-label="${x.photo ? 'החלפת התמונה' : 'הוספת תמונה'} של גיבור/ת ${i + 1}">${x.photo ? ui.img(x.photo.url, '') : `${ic('photo', 's')}<span>תמונה</span>`}</label><div class="hp-main"><div class="hp-h"><h4>גיבור/ת ${i + 1}</h4>${i >= 2 ? `<button type="button" class="link" data-rmhero="${i}">${ic('x', 's')} הסרה</button>` : ''}</div><div class="grid2">
          <div><label class="f" for="p${i + 1}Name">שם מלא</label><input class="in ${W.err['pp' + i] ? 'err' : ''}" id="p${i + 1}Name" data-bind="hero.people.${i}.name" value="${esc(x.name || '')}" placeholder="שם מלא" autocomplete="off">${W.err['pp' + i] ? '<p class="err-msg">נשמח לדעת את השם</p>' : ''}</div>
          <div><label class="f" for="p${i + 1}Nick">איך קוראים לו/לה במשפחה?</label><input class="in" id="p${i + 1}Nick" data-bind="hero.people.${i}.nickname" value="${esc(x.nickname || '')}" placeholder="כינוי במשפחה"></div>
          <div><label class="f" for="p${i + 1}Year">שנת לידה <span class="muted">(בערך)</span></label><input class="in" id="p${i + 1}Year" inputmode="numeric" maxlength="4" data-bind="hero.people.${i}.birthYear" value="${esc(x.birthYear || '')}" placeholder="שנת לידה"></div>
        </div></div></div>`;
    const ph = { m: ['לדוגמה: יוסף כהן', 'סבא יוסי, אבא, יוסי'], f: ['לדוגמה: דבורה כץ', 'סבתא דבי, אמא, דבי'] }[H.gender] || ['', ''];
    return `
      <h2>ספרו לנו על גיבור הסרט</h2><p class="sub">רק כמה פרטים בסיסיים. את הסיפור נבנה בשלב הבא.</p>
      <div class="wz-sec stack">
        <div><label class="f">הסרט הוא על</label><div class="seg seg-sm" role="group">${[['m', 'הוא'], ['f', 'היא'], ['p', 'הם']].map(([v, l]) => `<button type="button" data-gender="${v}" aria-pressed="${H.gender === v}">${l}</button>`).join('')}</div></div>
        ${P ? '<input type="file" id="hpIn" class="sr" accept="image/*">' + ppl.map(person).join('') + (ppl.length < 8 ? `<button type="button" class="add-hero" data-addhero>${ic('plus', 's')} הוספת גיבור/ה</button>` : '') + `<div class="bond"><label class="f" for="hBond">מה הקשר ביניהם?</label><input class="in sm" id="hBond" data-bind="hero.bond" value="${esc(H.bond || '')}" placeholder="לדוגמה: זוג נשוי 50 שנה, אחים, חברים" maxlength="80"></div>` : `<div class="grid2">
          <div><label class="f" for="hName">שם מלא</label><input class="in ${W.err.name ? 'err' : ''}" id="hName" data-bind="hero.name" value="${esc(H.name)}" placeholder="${ph[0]}" autocomplete="off">${W.err.name ? '<p class="err-msg">נשמח לדעת את שם גיבור הסרט</p>' : ''}</div>
          <div><label class="f" for="hNick">איך קוראים ${g('{לו|לה}')} במשפחה?</label><input class="in" id="hNick" data-bind="hero.nickname" value="${esc(H.nickname)}" placeholder="${ph[1]}"></div>
          <div><label class="f" for="hYear">שנת לידה <span class="muted">(בערך זה בסדר)</span></label><input class="in" id="hYear" inputmode="numeric" maxlength="4" data-bind="hero.birthYear" value="${esc(H.birthYear)}" placeholder="1946"></div>
        </div>`}
        <div><label class="f">${g('{איך הוא|איך היא|איך הם}')} בשלוש מילים? <span class="muted">(עד 4)</span></label><div class="chips">${C.traits.map((t) => `<button type="button" class="chip" data-trait="${esc(t)}" aria-pressed="${H.traits.includes(t)}">${esc(t)}</button>`).join('')}</div></div>
        <div><label class="f" for="hAbout">משפט אחד ${g('{שמתאר אותו|שמתאר אותה|שמתאר אותם}')} <span class="muted">(לא חובה)</span></label><input class="in" id="hAbout" data-bind="hero.about" value="${esc(H.about)}" placeholder="${g('{הוא האיש שתמיד יש לו|היא האישה שתמיד יש לה|הם הזוג שתמיד יש אצלם}')} קפה ובדיחה מוכנה"></div>
      </div>`;
  }
  // several heroes: stored as hero.people (2+); the order-wide name/nickname/year are derived from them
  function heroes() {
    const H = W.o.hero;
    if (!Array.isArray(H.people)) H.people = [H.p1, H.p2].filter(Boolean);
    while (H.people.length < 2) H.people.push({ name: '', nickname: '', birthYear: '' });
    return H.people;
  }
  const joinHe = (xs) => (xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' ו' + xs.at(-1));
  function syncCouple() {
    const H = W.o.hero, ps = heroes();
    H.name = joinHe(ps.map((x) => (x.name || '').trim()).filter(Boolean));
    H.nickname = ps.every((x) => (x.nickname || '').trim()) ? joinHe(ps.map((x) => x.nickname.trim())) : '';
    H.birthYear = (ps.find((x) => x.birthYear) || {}).birthYear || '';
  }
  function setGender(k) {
    const H = W.o.hero; if (H.gender === k) return;
    H.drafts = H.drafts || {};
    H.drafts[H.gender] = { name: H.name, nickname: H.nickname, birthYear: H.birthYear, about: H.about };
    const d = H.drafts[k] || {};
    H.gender = k; H.name = d.name || ''; H.nickname = d.nickname || ''; H.birthYear = d.birthYear || ''; H.about = d.about || '';
    if (k === 'p') { heroes(); syncCouple(); }
    W.err = {};
  }
  function body(id) {
    const o = W.o;
    if (id === 'event') return `
      <h2>לאיזה אירוע הסרט?</h2><p class="sub">זה עוזר לנו לבנות את הטון והסיום הנכונים.</p>
      <div class="wz-sec ev-grid">${C.events.map((e) => `<button type="button" class="card-pick" data-ev="${e.id}" aria-pressed="${o.event.type === e.id}"><b>${e.label}</b><span>${e.hint}</span></button>`).join('')}</div>
      <div class="wz-sec ${o.event.type === 'other' ? '' : 'hide'}" id="evOther"><label class="f" for="evCustom">איזה אירוע?</label><input class="in ${W.err.custom ? 'err' : ''}" id="evCustom" data-bind="event.custom" value="${esc(o.event.custom)}" placeholder="לדוגמה: חנוכת בית, סיום שירות, הפתעה לחברה">${W.err.custom ? '<p class="err-msg">כתבו במילה או שתיים מה האירוע</p>' : ''}</div>
      <div class="wz-sec grid2">
        <div><label class="f" for="evDate">תאריך האירוע</label><input class="in" type="date" id="evDate" data-bind="event.date" value="${esc(o.event.date)}" min="${U.todayStr()}" ${o.event.unknownDate ? 'disabled' : ''}>
        <label class="check" style="margin-top:8px"><input type="checkbox" data-bind="event.unknownDate" ${o.event.unknownDate ? 'checked' : ''}> עוד לא נקבע</label></div>
        <div><label class="f" for="evVenue">איפה? <span class="muted">(לא חובה)</span></label><input class="in" id="evVenue" data-bind="event.venue" value="${esc(o.event.venue)}" placeholder="אולם, בית, מסעדה"></div>
      </div>
      ${W.err.event ? '<p class="err-msg">בחרו סוג אירוע כדי להמשיך</p>' : ''}
`;
    if (id === 'pkg') {
      return `<h2>איזו חבילה מתאימה?</h2><p class="sub">המחירים כוללים מע״מ. אפשר לשדרג גם אחר כך.</p>
      <div class="wz-sec pk-pick">${C.packages.map((p0) => { const p = LM.pkg(p0.id, S.cfg); return `<button type="button" class="card-pick" data-pk="${p.id}" aria-pressed="${o.pkg === p.id}">
        <div class="top-row"><div><b style="font-size:19px">${esc(p.name)}</b> ${p.featured ? '<span class="badge gold">הכי פופולרי</span>' : ''}<div class="muted small"><span class="tg">${esc(p.tagline)} · </span>${esc(p.minutes)}</div></div><span class="price">${U.money(p.price)}</span></div>
        <ul>${p.features.map((f) => `<li>${esc(f)}</li>`).join('')}<li>עד ${p.days} ימי עבודה</li></ul></button>`; }).join('')}</div>
      ${W.err.pkg ? '<p class="err-msg">בחרו חבילה כדי להמשיך</p>' : ''}`;
    }
    if (id === 'hero') return heroStep();
    if (id === 'story') return storyStep();
    if (id === 'photos') return photosStep();
    if (id === 'style') return `
      <h2>איך הסרט ירגיש?</h2>
      <div class="st-sec"><h3>אווירה</h3><div class="pick-grid">${C.moods.map((m) => `<button type="button" class="pick" data-mood="${m.id}" aria-pressed="${o.style.mood === m.id}">${m.label}</button>`).join('')}</div>${W.err.mood ? '<p class="err-msg">בחרו אווירה</p>' : ''}</div>
      <div class="st-sec"><h3>מוזיקה</h3><div class="pick-grid">${C.music.map((n) => `<button type="button" class="pick" data-music="${n.id}" aria-pressed="${o.style.music === n.id}">${n.label}</button>`).join('')}</div>
        ${o.style.music === 'special' ? `<input class="in sm" data-bind="style.song" value="${esc(o.style.song)}" placeholder="שם השיר והאמן">` : ''}</div>
      <div class="st-sec"><h3>הומור</h3><div class="pick-grid four">${C.humor.map((h, i) => `<button type="button" class="pick" data-hum="${i}" aria-pressed="${i === +o.style.humor}">${h}</button>`).join('')}</div></div>
      <div class="st-sec"><h3>חשוב שיופיע <span class="muted">(לא חובה)</span></h3><input class="in sm" id="sNotes" data-bind="style.notes" value="${esc(o.style.notes)}" placeholder="רגע, אדם או מקום"></div>
      <div class="st-sec"><h3>חשוב שלא יופיע <span class="muted">(לא חובה)</span></h3><input class="in sm" id="sAvoid" data-bind="style.avoid" value="${esc(o.style.avoid)}" placeholder="נושאים רגישים"></div>
      <div class="st-sec"><h3>משפט לסיום <span class="muted">(לא חובה)</span></h3><input class="in sm" id="sEnd" data-bind="style.ending" value="${esc(o.style.ending)}" placeholder="${g('{אבא, תודה שאתה תמיד שם בשבילנו|אמא, תודה שאת תמיד שם בשבילנו|תודה שאתם תמיד שם בשבילנו}')}"></div>`;
    if (id === 'contact' && W.otp) return `<h2>הזינו את הקוד</h2>${LM.auth.box({ ...W.otp, alt: W.otp.channel === 'email' ? U.isMobile(o.contact.phone) : U.isMail(o.contact.email) })}`;
    if (id === 'contact') return `
      <h2>לאן לשלוח עדכונים?</h2><p class="sub">רק כשיש משהו חשוב, וגם הסרט עצמו.</p>
      <div class="wz-sec grid2 contact-grid">
        <div><label class="f" for="cName">שם מלא</label><input class="in ${W.err.cname ? 'err' : ''}" id="cName" data-bind="contact.name" value="${esc(o.contact.name)}" autocomplete="name">${W.err.cname ? '<p class="err-msg">נשמח לשם שלך</p>' : ''}</div>
        <div><label class="f" for="cPhone">טלפון נייד</label><input class="in ltr ${W.err.phone ? 'err' : ''}" id="cPhone" type="tel" inputmode="tel" data-bind="contact.phone" value="${esc(o.contact.phone)}" placeholder="050-0000000" autocomplete="tel">${W.err.phone ? '<p class="err-msg">מספר נייד ישראלי, לדוגמה 050-1234567</p>' : ''}</div>
        <div><label class="f" for="cMail">אימייל <span class="muted">(לקבלה)</span></label><input class="in ltr ${W.err.email ? 'err' : ''}" id="cMail" type="email" data-bind="contact.email" value="${esc(o.contact.email)}" placeholder="name@example.com" autocomplete="email">${W.err.email ? '<p class="err-msg">כתובת אימייל לא תקינה</p>' : ''}</div>
        <div><label class="f">איך נוח לקבל עדכונים?</label><div class="seg seg-chan">${[['whatsapp', 'וואטסאפ'], ['email', 'אימייל'], ['both', 'שניהם']].map(([v, l]) => `<button type="button" data-chan="${v}" aria-pressed="${o.contact.channel === v}">${l}</button>`).join('')}</div></div>
      </div>
      <div class="wz-sec"><label class="check"><input type="checkbox" data-bind="contact.consent" ${o.contact.consent ? 'checked' : ''}><span>אני מאשר/ת את <a href="#terms" target="_blank" rel="noopener">התקנון</a> ואת <a href="#privacy" target="_blank" rel="noopener">מדיניות הפרטיות</a>, ושימוש בתמונות ובמידע רק להפקת הסרט. הם יימחקו ${S.cfg.retentionDays || 60} יום אחרי המסירה. ${W.err.consent ? '<b style="color:var(--bad)">· נדרש אישור</b>' : ''}</span></label></div>`;
    if (id === 'summary') return summaryStep();
    return '';
  }

  function storyStep() {
    const o = W.o, s = o.story;
    const P = o.hero.gender === 'p', ppl = P ? heroes() : [];
    const qs = (st) => { const L = P && st.qp ? st.qp : st.q; const i = W.qi[st.id] || 0; return g(L[i % L.length]); };
    const per = P ? `<div class="wz-sec"><h3 class="st-title">קצת על כל אחד</h3><p class="f-help" style="margin:0 0 8px">כמה משפטים: מאיפה, במה עסק/ה, מה מיוחד בו/בה.</p>${ppl.map((x, i) => `<div class="per-hero"><label class="f" for="sp${i}">${esc((x.nickname || x.name || 'גיבור/ת ' + (i + 1)).trim())}</label><textarea class="in" id="sp${i}" data-bind="story.people.${i}" rows="2" placeholder="למשל: ${['נולד בחיפה, נהג אוטובוס 40 שנה, מלך המנגל', 'מורה לאנגלית, אוהבת לטייל ולבשל'][i] || 'כמה מילים עליו/עליה'}">${esc((s.people || {})[i] || '')}</textarea></div>`).join('')}</div>` : '';
    return `<h2>הסיפור של ${esc(heroName())}</h2><p class="sub">${P ? 'קודם כמה מילים על כל אחד, ואחר כך הסיפור המשותף.' : 'אין צורך לכתוב יפה. כתבו כמו שהייתם מספרים לחבר.'}</p>
    ${per}${P ? '<h3 class="st-title" style="margin-top:20px">הסיפור המשותף</h3>' : ''}
    <div class="wz-sec seg" role="tablist">${[['stations', 'לפי תחנות חיים'], ['free', 'הכול בתיבה אחת'], ['doc', 'העלאת מסמך']].map(([v, l]) => `<button type="button" data-mode="${v}" aria-pressed="${s.mode === v}">${l}</button>`).join('')}</div>
    ${s.mode === 'stations' ? `<div class="wz-sec">${C.stations.map((st) => { const t = s.stations[st.id] || ''; const open = W.open === st.id; return `
      <div class="station"><button type="button" data-open="${st.id}" aria-expanded="${open}"><span class="ic">${ic(st.icon)}</span><b>${st.label}</b><span class="st-state ${t.trim().length > 20 ? 'badge ok' : 'muted'}">${t.trim().length > 20 ? '✓ נכתב' : 'לא חובה'}</span>${ic(open ? 'up' : 'down', 's')}</button>
      ${open ? `<div class="st-body"><div class="qbox">${ic('spark', 's')}<span class="grow">${esc(qs(st))}</span><button type="button" class="link" data-nextq="${st.id}">שאלה אחרת</button></div>
      <textarea class="in" data-station="${st.id}" placeholder="כתבו כאן, אפילו בנקודות">${esc(t)}</textarea></div>` : ''}</div>`; }).join('')}
      <p class="f-help" style="margin-top:12px">לא חייבים למלא הכול. שתיים־שלוש תחנות עם קצת פרטים כבר מספיקות לסרט מצוין.</p></div>` : ''}
    ${s.mode === 'free' ? `<div class="wz-sec"><div class="qbox">${ic('spark', 's')}<span class="grow">רעיונות: ${esc(g('איפה {נולד|נולדה|הם נפגשו}? {איך הכיר את בן או בת הזוג|איך הכירה את בן או בת הזוג|מה עשו יחד לאורך השנים}? {מה עשה רוב השנים|מה עשתה רוב השנים|אילו רגעים משותפים הכי זכורים}? איזה סיפור מצחיק מספרים {עליו|עליה|עליהם}? מה הכי חשוב {לו|לה|להם}?'))}</span></div>
      <textarea class="in" data-bind="story.free" style="min-height:300px" placeholder="ספרו את הסיפור מההתחלה, בקצב שלכם">${esc(s.free)}</textarea><p class="f-help" id="freeCount">${(s.free || '').length.toLocaleString('he-IL')} תווים</p></div>` : ''}
    ${s.mode === 'doc' ? `<div class="wz-sec">
      <label class="drop" for="docIn"><span class="ic">${ic('doc', 'l')}</span><b>${s.doc ? 'החלפת המסמך' : 'בחירת מסמך'}</b><span class="muted small">Word, PDF או טקסט · עד 5MB</span></label>
      <input type="file" id="docIn" class="sr" accept=".pdf,.txt,.docx,application/pdf,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document">
      ${s.doc ? `<div class="card flat" style="margin-top:12px"><div class="row">${ic('doc')}<b class="grow">${esc(s.doc.name)}</b><span class="muted small">${(s.doc.size / 1024).toFixed(0)}KB</span><button class="icon-btn" data-deldoc aria-label="הסרת המסמך">${ic('trash', 's')}</button></div>
      ${s.doc.text ? `<p class="small muted" style="margin-top:8px">חילצנו ${s.doc.text.length.toLocaleString('he-IL')} תווים מהמסמך. ${esc(s.doc.text.slice(0, 160))}…</p>` : `<p class="small muted" style="margin-top:8px">המסמך נשמר והסטודיו יקרא אותו.</p>`}</div>` : ''}
      <p id="docErr" class="err-msg"></p></div>` : ''}
    <div class="wz-sec notice">${ic('clock', 's')}<span>לא הכול זמין עכשיו? אפשר להמשיך ולהשלים את הסיפור גם אחרי התשלום, מדף המעקב.</span></div>`;
  }

  function photosStep() {
    const o = W.o; const all = U.vals(o.photos).sort((a, b) => (a.addedAt > b.addedAt ? 1 : -1));
    const c = LM.completeness(o); const pk = LM.pkg(o.pkg || 'classic', S.cfg);
    const known = new Set(C.photoCats.map((x) => x.id));
    const of = (id) => all.filter((p) => (id === 'other' ? !p.cat || p.cat === 'other' || !known.has(p.cat) : p.cat === id));
    return `<h2>התמונות</h2><p class="sub">לחצו "הוספה" ליד כל תקופה ובחרו תמונות מהגלריה. מומלץ ${c.minPhotos}–${pk.photos}.</p>
    <input type="file" id="phIn" class="sr" accept="image/*" multiple>
    <div class="ph-total"><b>${all.length}</b> תמונות<div class="meter ${all.length >= c.minPhotos ? 'ok' : ''}"><i style="width:${Math.min(100, (all.length / c.minPhotos) * 100)}%"></i></div></div>
    <div class="per-list">${C.photoCats.map((ct) => { const ps = of(ct.id); return `
      <section class="per"><div class="per-h"><b>${ct.id === 'other' ? 'תמונות נוספות' : esc(ct.label)}</b>${ps.length ? `<span>${ps.length}</span>` : ''}<label class="ph-add" for="phIn" data-addto="${ct.id}" aria-label="הוספת תמונות: ${esc(ct.label)}">${ic('plus', 's')} הוספה</label></div>
        <div class="per-row">${ps.map((p) => `<div class="ph" data-ph="${p.id}">${ui.img(p.url, '')}<button type="button" class="ph-x" data-rm="${p.id}" aria-label="הסרת התמונה">${ic('x', 's')}</button></div>`).join('')}<span id="upSlots-${ct.id}" class="slot-end"></span></div>
      </section>`; }).join('')}</div>
    <p class="ph-note">${ic('shield', 's')} התמונות נשמרות באחסון פרטי ומוצגות רק לכם ולצוות ההפקה.</p>`;
  }

  function summaryStep() {
    const o = W.o; const pr = LM.pricing(o, S.cfg); const pk = LM.pkg(o.pkg, S.cfg);
    const row = (t, v, step) => `<div class="sum-sec"><div><dt>${t}</dt><dd>${v}</dd></div><button type="button" class="link" data-go="${step}">עריכה</button></div>`;
    const ok = pk && o.contact.phone;
    return `<h2>תשלום</h2><p class="sub">מיד אחרי התשלום בונים את הסרט: האירוע, הגיבור, הסיפור, התמונות והסגנון.</p>
    <div class="wz-sec card pay-card"><dl style="margin:0">
      ${row('חבילה', pk ? `${esc(pk.name)} · ${esc(pk.minutes)}` : '—', 0)}
      ${row('פרטי קשר', esc(o.contact.name || '—') + ' · <span class="ltr">' + esc(o.contact.phone || '') + '</span>', 1)}
      ${pr.extras.map((e) => `<div class="sum-sec"><span>${esc(e.label)}</span><b>${U.money(e.price)}</b></div>`).join('')}
      <div class="sum-sec"><b>סך הכול לתשלום</b><b class="pay-total">${U.money(pr.total)}</b></div>
    </dl>
    <p class="small muted pay-note">${ic('card', 's')} תשלום מאובטח. לא מזינים כאן פרטי כרטיס.</p>
    ${!ok ? '<p class="err-msg">כדי לשלם צריך לבחור חבילה ולמלא טלפון.</p>' : ''}</div>`;
  }

  /* --- wizard behaviour --- */
  const setPath = (path, v) => { const ks = path.split('.'); let t = W.o; ks.slice(0, -1).forEach((k) => (t = t[k] = t[k] || {})); t[ks.at(-1)] = v; };
  function bindWizard(id) {
    const body = document.getElementById('wzBody'); const o = W.o;
    body.addEventListener('input', (e) => {
      const t = e.target;
      if (t.dataset.bind) { setPath(t.dataset.bind, t.type === 'checkbox' ? t.checked : t.value); if (/^hero\.people\./.test(t.dataset.bind)) syncCouple(); if (t.type === 'checkbox' && t.dataset.bind === 'event.unknownDate') { if (t.checked) o.event.date = ''; return redraw(); } if (W.created) save(); if (t.dataset.bind === 'story.free') { const fc = document.getElementById('freeCount'); if (fc) fc.textContent = t.value.length.toLocaleString('he-IL') + ' תווים'; } }
      if (t.dataset.station) { o.story.stations[t.dataset.station] = t.value; save(); }
      if (t.dataset.humor != null) { o.style.humor = +t.value; save(); redraw(); }
    });
    body.addEventListener('change', (e) => {
      const t = e.target;
      if (t.dataset.extra) { o.extras = t.checked ? [...new Set([...o.extras, t.dataset.extra])] : o.extras.filter((x) => x !== t.dataset.extra); save(); const el = document.getElementById('pkTotal'); if (el) el.textContent = U.money(LM.pricing(o, S.cfg).total); }
      if (t.id === 'evDate') { redraw(); }
      if (t.id === 'phIn') { upload(Array.from(t.files || [])); t.value = ''; }
      if (t.id === 'hpIn') { heroPhoto(t.files && t.files[0]); t.value = ''; }
      if (t.id === 'docIn') { handleDoc(t.files && t.files[0]); t.value = ''; }
    });
    body.addEventListener('click', (e) => {
      const hp = e.target.closest('[data-hpfor]'); if (hp) { W.hpIdx = +hp.dataset.hpfor; return; }
      const add = e.target.closest('[data-addto]'); if (add) { W.upCat = add.dataset.addto; return; }
      const b = e.target.closest('button'); if (!b) return;
      const d = b.dataset;
      if (d.ev) { o.event.type = d.ev; W.err = {}; save(); redraw(); if (d.ev === 'other') setTimeout(() => document.getElementById('evCustom')?.focus(), 30); }
      else if (d.pk) { o.pkg = d.pk; W.err = {}; save(); redraw(); }
      else if (d.gender) { setGender(d.gender); save(); redraw(); }
      else if (d.addhero != null) { heroes().push({ name: '', nickname: '', birthYear: '' }); save(); redraw(); setTimeout(() => document.getElementById('p' + heroes().length + 'Name')?.focus(), 30); }
      else if (d.rmhero != null) { heroes().splice(+d.rmhero, 1); const sp = o.story.people; if (sp) { const arr = heroes().map((_, i) => sp[i >= +d.rmhero ? i + 1 : i] || ''); o.story.people = Object.assign({}, arr); } W.err = {}; syncCouple(); save(); redraw(); }
      else if (d.trait) { const tr = o.hero.traits; if (tr.includes(d.trait)) o.hero.traits = tr.filter((x) => x !== d.trait); else if (tr.length < 4) o.hero.traits = [...tr, d.trait]; else return ui.toast('אפשר לבחור עד 4 תכונות', 'err'); save(); redraw(); }
      else if (d.mode) { o.story.mode = d.mode; save(); redraw(); }
      else if (d.open) { W.open = W.open === d.open ? null : d.open; redraw(); if (W.open) setTimeout(() => document.querySelector(`[data-station="${W.open}"]`)?.focus(), 30); }
      else if (d.nextq) { W.qi[d.nextq] = (W.qi[d.nextq] || 0) + 1; redraw(); }
      else if (d.mood) { o.style.mood = d.mood; W.err = {}; save(); redraw(); }
      else if (d.hum != null) { o.style.humor = +d.hum; save(); redraw(); }
      else if (d.music) { o.style.music = d.music; save(); redraw(); }
      else if (d.el) { const el = o.style.elements; o.style.elements = el.includes(d.el) ? el.filter((x) => x !== d.el) : [...el, d.el]; save(); redraw(); }
      else if (d.chan) { o.contact.channel = d.chan; save(); redraw(); }
      else if (d.rm) { if (o.photos[d.rm]) { o.photos[d.rm].removed = true; LM.data.patch(LM.data.uid, o.id, { photos: { [d.rm]: { removed: true } } }); redraw(); ui.toast('התמונה הוסרה'); } }
      else if (d.filter) { W.filter = d.filter; redraw(); }
      else if (d.selall != null) { const all = U.vals(o.photos).filter((p) => W.filter === 'all' || (W.filter === 'none' ? !p.cat : p.cat === W.filter)); all.forEach((p) => W.sel.add(p.id)); redraw(); }
      else if (d.clearsel != null) { W.sel.clear(); redraw(); }
      else if (d.assign) { const patch = {}; W.sel.forEach((pid) => { if (o.photos[pid]) { o.photos[pid].cat = d.assign; patch[pid] = { cat: d.assign }; } }); const n = W.sel.size; W.sel.clear(); LM.data.patch(LM.data.uid, o.id, { photos: patch }); ui.toast(`${n} תמונות שויכו ל"${C.photoCats.find((x) => x.id === d.assign).label}"`); redraw(); }
      else if (d.delsel != null) { const patch = {}; W.sel.forEach((pid) => { if (o.photos[pid]) { o.photos[pid].removed = true; patch[pid] = { removed: true }; } }); const n = W.sel.size; W.sel.clear(); LM.data.patch(LM.data.uid, o.id, { photos: patch }); ui.toast(`${n} תמונות הוסרו`); redraw(); }
      else if (d.deldoc != null) { o.story.doc = null; save(['story']); redraw(); }
      else if (d.pay != null) pay(b);
    });
    // drag & drop
    const drop = document.getElementById('drop');
    if (drop) { ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); })); ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('over'); })); drop.addEventListener('drop', (e) => upload(Array.from(e.dataTransfer.files || []).filter((f) => f.type.startsWith('image/')))); }
    // chrome
    const top = document.querySelector('.wz');
    top.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => go(+b.dataset.go)));
    top.querySelector('[data-prev]')?.addEventListener('click', () => { const steps = W.edit ? POST : PRE; go(steps[steps.indexOf(W.step) - 1]); });
    top.querySelector('[data-next]')?.addEventListener('click', next);
    body.querySelectorAll('[data-otp]').forEach((b) => b.addEventListener('click', () => { const k = b.dataset.otp; if (k === 'change') { W.otp = null; return redraw(); } sendCode(k === 'alt' ? (W.otp.channel === 'email' ? 'sms' : 'email') : W.otp.channel); }));
    body.querySelector('#otpCode')?.addEventListener('input', (e) => { const v = e.target.value.replace(/\D/g, '').slice(0, 6); e.target.value = v; if (W.otp) W.otp.code = v; if (v.length === 6) checkCode(); });
    top.querySelector('[data-paybar]')?.addEventListener('click', (e) => pay(e.currentTarget));
  }
  const redraw = () => { const y = window.scrollY; renderWizard(); window.scrollTo({ top: y }); };
  function validate(id) {
    const o = W.o; W.err = {};
    if (id === 'event') { if (!o.event.type) W.err.event = 1; if (o.event.type === 'other' && !o.event.custom.trim()) W.err.custom = 1; }
    if (id === 'pkg' && !o.pkg) W.err.pkg = 1;
    if (id === 'hero') { if (o.hero.gender === 'p') heroes().forEach((x, i) => { if (!(x.name || '').trim()) W.err['pp' + i] = 1; }); else if (!o.hero.name.trim()) W.err.name = 1; }
    if (id === 'contact') { if (!o.contact.name.trim()) W.err.cname = 1; if (!/^0(5\d|7\d)[-\s]?\d{3}[-\s]?\d{4}$/.test(o.contact.phone.trim())) W.err.phone = 1; if (o.contact.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(o.contact.email)) W.err.email = 1; if (!o.contact.consent) W.err.consent = 1; }
    return !Object.keys(W.err).length;
  }
  const sendErr = (e) => (e && e.code === 'wait' ? 'קוד נשלח לפני רגע. אפשר לבקש שוב בעוד חצי דקה' : e && e.code === 'rate' ? 'נשלחו יותר מדי קודים. נסו שוב בעוד שעה' : 'שליחת הקוד נכשלה, נסו שוב');
  async function sendCode(channel) {
    const o = W.o; const to = channel === 'email' ? String(o.contact.email).trim().toLowerCase() : U.normPhone(o.contact.phone);
    const btn = document.querySelector('[data-next]'); if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spin"></span> שולחים קוד…'; }
    try { const r = await LM.auth.send({ channel, to }); W.otp = { channel, to, mock: r.mockCode || '', code: '', err: '' }; }
    catch (e) { console.error(e); ui.toast(sendErr(e), 'err'); }
    redraw(); setTimeout(() => document.getElementById('otpCode')?.focus(), 50);
  }
  async function checkCode() {
    const o = W.o; const code = (document.getElementById('otpCode') || {}).value || '';
    if (!/^\d{6}$/.test(code.trim())) { W.otp.err = 'הקוד הוא 6 ספרות'; return redraw(); }
    const r = await LM.auth.verify({ to: W.otp.to, code, order: o.id });
    if (!r.ok) { W.otp.err = r.reason === 'expired' ? 'הקוד פג תוקף. שלחו קוד חדש' : r.reason === 'tries' ? 'יותר מדי ניסיונות. שלחו קוד חדש' : 'הקוד לא נכון'; W.otp.code = code; return redraw(); }
    o.contact.verified = { to: W.otp.to, via: W.otp.channel, at: U.now() };
    LM.auth.setSession({ to: W.otp.to, via: W.otp.channel, at: U.now(), token: r.token || null });
    W.otp = null; await save(['contact'], true); go(PRE[PRE.indexOf(W.step) + 1]);
  }
  async function next() {
    const id = STEPS[W.step].id;
    if (id === 'contact' && !W.edit && W.otp) return checkCode();
    if (!validate(id)) { redraw(); setTimeout(() => (document.querySelector('.err, .err-msg') || {}).scrollIntoView?.({ block: 'center', behavior: 'smooth' }), 30); return; }
    if (W.edit) { const i = POST.indexOf(W.step); if (i === POST.length - 1) return finish(); return go(POST[i + 1]); }
    if (id === 'contact' && !verified(W.o)) return sendCode('sms');
    const i = PRE.indexOf(W.step); if (i < PRE.length - 1) go(PRE[i + 1]);
  }
  async function go(i) {
    if (i == null || i < 0 || i >= STEPS.length) return;
    if (!W.edit && !PRE.includes(i)) return;
    if (W.edit && !POST.includes(i)) return;
    if (!W.created && !W.edit) { if (i > 0 && !validate('pkg')) return redraw(); }
    W.step = i; W.o.step = Math.max(W.o.step || 0, i); W.sel.clear(); W.filter = 'all'; W.otp = null;
    await save(null, true);
    renderWizard();
  }

  async function finish() {
    const o = W.o; const first = !o.materialsSubmittedAt;
    await save(null, true);
    if (first) { const ex = S.mine.find((x) => x.id === o.id) || {}; await LM.data.patch(LM.data.uid, o.id, LM.flow.materialsDone({ ...ex, ...U.clone(o) }, S.cfg)); }
    ui.toast(first ? 'נשלח לסטודיו. מתחילים לעבוד על הסרט' : 'נשמר. הסטודיו קיבל עדכון');
    W.o = null; location.hash = '#track-' + o.id;
  }

  async function heroPhoto(f) {
    const i = W.hpIdx; if (!f || i == null || !heroes()[i]) return;
    if (f.size > 40 * 1024 * 1024) return ui.toast('הקובץ גדול מדי (מעל 40MB)', 'err');
    if (!W.created) await save(null, true);
    const lbl = document.querySelector(`[data-hpfor="${i}"]`); if (lbl) lbl.innerHTML = '<span class="spin dark"></span>';
    try { const r = await LM.storage.putImage(f); heroes()[i].photo = { url: r.url, assetId: r.assetId || null }; await save(); }
    catch (e) { console.error(e); ui.toast('התמונה לא נקלטה. נסו JPG או PNG', 'err'); }
    redraw();
  }
  async function upload(files) {
    if (!files.length) return;
    if (!W.created) await save(null, true);
    const cat = W.upCat || 'other'; W.upCat = '';
    const slots = document.getElementById('upSlots-' + cat);
    const big = files.filter((f) => f.size > 40 * 1024 * 1024); if (big.length) ui.toast(`${big.length} קבצים גדולים מדי (מעל 40MB) דולגו`, 'err');
    const list = files.filter((f) => f.size <= 40 * 1024 * 1024 && (f.type.startsWith('image/') || /\.(heic|heif)$/i.test(f.name)));
    let done = 0, failed = 0;
    const ph = list.map(() => { const el = document.createElement('div'); el.className = 'ph up'; el.innerHTML = '<span class="spin dark"></span>'; slots && slots.before(el); return el; });
    const work = async (f, i) => {
      try {
        const r = await LM.storage.putImage(f);
        const id = U.id('p');
        const p = { id, url: r.url, assetId: r.assetId || null, name: f.name.slice(0, 80), cat, w: r.w, h: r.h, size: f.size, addedAt: U.now(), by: 'client' };
        W.o.photos[id] = p;
        await LM.data.patch(LM.data.uid, W.o.id, { photos: { [id]: p }, ...(W.edit ? { clientUpdatedAt: U.now() } : {}) });
        ph[i].innerHTML = ui.img(r.url); done++;
      } catch (e) { console.error(e); failed++; ph[i].innerHTML = '<span class="tiny" style="color:var(--bad);padding:6px">לא נתמך</span>'; }
    };
    for (let i = 0; i < list.length; i += 3) await Promise.all(list.slice(i, i + 3).map((f, k) => work(f, i + k)));
    if (done) ui.toast(`${done} תמונות נוספו`);
    if (failed) ui.toast(`${failed} תמונות לא נקלטו. נסו JPG או PNG`, 'err');
    redraw();
  }

  async function handleDoc(f) {
    const err = document.getElementById('docErr'); if (!f) return;
    if (f.size > 5 * 1024 * 1024) { err.textContent = 'הקובץ גדול מ־5MB. נסו לשמור אותו כקובץ קטן יותר או להדביק את הטקסט בתיבה.'; return; }
    const ext = (f.name.split('.').pop() || '').toLowerCase();
    if (!['pdf', 'txt', 'docx'].includes(ext)) { err.textContent = 'אפשר להעלות Word ‏(docx), PDF או קובץ טקסט.'; return; }
    err.innerHTML = '<span class="spin dark" style="display:inline-block;width:14px;height:14px"></span> קוראים את המסמך…';
    try {
      let text = '';
      if (ext === 'txt') text = await f.text();
      if (ext === 'docx') text = await docxText(f);
      let stored = {};
      if (ext === 'pdf') stored = await LM.storage.putFile(f).catch(() => ({}));
      W.o.story.doc = { name: f.name.slice(0, 120), size: f.size, type: ext, text: text.slice(0, 60000), url: stored.url && !stored.sessionOnly ? stored.url : '', assetId: stored.assetId || null, at: U.now() };
      await save(['story'], true); redraw(); ui.toast('המסמך נקלט');
    } catch (e) { console.error(e); err.textContent = 'לא הצלחנו לקרוא את המסמך. אפשר להעתיק את הטקסט לתיבה "הכול בתיבה אחת".'; }
  }
  async function docxText(f) {
    if (!window.JSZip) await new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'vendor/jszip.min.js'; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
    const zip = await window.JSZip.loadAsync(f); const xml = await zip.file('word/document.xml').async('string');
    return xml.replace(/<\/w:p>/g, '\n').replace(/<w:tab\/>/g, ' ').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/\n{3,}/g, '\n\n').trim();
  }

  async function pay(btn) {
    const o = W.o;
    if (!LM.pkg(o.pkg, S.cfg)) { W.step = 0; validate('pkg'); renderWizard(); return; }
    if (!validate('contact') || !verified(o)) { W.step = 1; renderWizard(); return; }
    btn.disabled = true; btn.innerHTML = '<span class="spin"></span> מעבירים לתשלום…';
    try {
      await save(null, true);
      let res;
      if (LM.data.pay) { // the server records the payment
        const patch0 = LM.flow.pay(o, S.cfg, { status: 'paid' });
        res = await LM.data.pay(o.id, patch0);
      } else res = await LM.pay.charge({ amount: LM.pricing(o, S.cfg).total, order: o.id });
      const patch = LM.flow.pay(o, S.cfg, res);
      if (!LM.data.pay) await LM.data.patch(LM.data.uid, o.id, patch);
      S.mine = S.mine.map((x) => (x.id === o.id ? U.merge(U.clone(x), patch) : x)); // cloud docs are frozen: replace, never mutate
      const paid = patch.payment.status === 'paid';
      W.o = null; location.hash = paid ? `#edit-${o.id}-${S_EVENT}` : '#track-' + o.id;
      ui.modal(`<div style="text-align:center;padding:10px 4px"><div class="empty" style="padding:6px"><div class="ic" style="background:var(--okBg);color:var(--ok)">${ic('check', 'l')}</div></div>
        <h3 style="font-size:26px">${paid ? 'התשלום התקבל!' : 'ההזמנה התקבלה!'}</h3><p class="muted" style="margin:10px 0 18px">מספר הזמנה: ${U.ltr(res.ref)}. ${paid ? 'עכשיו בונים את הסרט: כמה שלבים קצרים על האירוע, הגיבור, הסיפור והתמונות. הכול נשמר, ואפשר להמשיך גם מאוחר יותר.' : 'נעדכן אתכם כשהתשלום יאושר, ואז ייפתחו שלבי בניית הסרט.'}</p>
        <button class="btn gold block" data-close>${paid ? 'מתחילים' : 'מעולה'}</button></div>`);
    } catch (e) { console.error(e); btn.disabled = false; btn.textContent = 'נסו שוב'; ui.toast('התשלום לא הושלם, נסו שוב', 'err'); }
  }

  /* ---------- my orders ---------- */
  LM.client.mine = () => {
    const list = U.sortBy(S.mine.filter((o) => o.status === 'draft' || ownedBy(o)), 'updatedAt', -1);
    app().innerHTML = header() + `<main class="wrap" style="padding-block:34px 80px;max-width:820px">
      <div class="row between" style="margin-bottom:18px"><h1 style="font-size:clamp(30px,5vw,40px)">ההזמנות שלי</h1><a class="btn sm gold" href="#start">${ic('plus', 's')} סרט חדש</a></div>
      ${!S.mineLoaded ? '<div class="loading" style="min-height:30vh"><div class="spin dark"></div></div>' : !list.length ? `<div class="card empty"><div class="ic">${ic('film', 'l')}</div><h3>עוד אין כאן סרטים</h3><p style="margin:6px 0 16px">כשתתחילו הזמנה היא תישמר כאן, ותוכלו להמשיך מכל מכשיר.</p><a class="btn gold" href="#start">מתחילים את הסרט</a></div>` :
      `<div class="mine">${list.map((o) => { const ph = U.vals(o.photos)[0]; const draft = o.status === 'draft'; return `<a class="card" href="${draft ? '#draft-' + esc(o.id) : '#track-' + esc(o.id)}">
        ${ph ? ui.img(ph.url, '', 'thumb') : `<span class="thumb" style="display:grid;place-items:center;color:var(--goldT)">${ic('film', 'l')}</span>`}
        <span class="grow"><b style="display:block;font-size:17px">${esc(o.hero && o.hero.name || 'סרט חדש')}</b><span class="small muted">${esc((C.events.find((e) => e.id === (o.event && o.event.type)) || {}).label || 'אירוע')}${o.event && o.event.date ? ' · ' + U.fmtShort(o.event.date) : ''} · ${U.ltr(o.code)}</span></span>
        <span style="text-align:left">${draft ? `<span class="badge mute">טיוטה · שלב ${Math.min(o.step || 0, 2) + 1}/3</span><br><span class="small" style="color:var(--goldT);font-weight:600">המשך מילוי ←</span>` : `<span class="badge ${C.status[o.status].tone}">${esc(C.status[o.status].client)}</span>`}${U.vals(o.requests).some((r) => r.status === 'open') ? '<br><span class="badge warn" style="margin-top:4px">יש בקשה מהסטודיו</span>' : ''}</span></a>`; }).join('')}</div>`}
      ${LM.data.mode === 'cloud' ? `<p class="small muted" style="margin-top:18px">${ic('lock', 's')} ההזמנות שמורות בחשבון שלך ומסונכרנות בין מכשירים.</p>` : `<p class="small muted" style="margin-top:18px">${ic('lock', 's')} ההזמנות שמורות בדפדפן הזה.</p>`}
      ${LM.auth.session() ? `<p class="small muted" style="margin-top:8px">מחוברים כ־<span class="ltr" dir="ltr">${esc(LM.auth.session().to)}</span> · <button type="button" class="link" data-logout>התנתקות</button></p>` : ''}
    </main>` + footer();
    bindScrollLinks();
    app().querySelector('[data-logout]')?.addEventListener('click', () => { LM.auth.logout(); location.hash = '#home'; });
  };
  // an order belongs to whoever proved the phone or email it was ordered with
  const ownedBy = (o) => { const s = LM.auth.session(); if (!s || !o.contact) return false; return s.to === U.normPhone(o.contact.phone) || s.to === String(o.contact.email || '').trim().toLowerCase(); };
  LM.client.ownedBy = ownedBy;

  /* ---------- login: a one-time code by SMS or email ---------- */
  const L = { to: '', otp: null, err: '' };
  LM.client.login = (target) => {
    const paint = () => {
      app().innerHTML = header() + `<main class="wrap login-wrap"><section class="card login-card">
        <h1>כניסה לאזור האישי</h1>
        ${L.otp ? LM.auth.box({ ...L.otp, alt: false }) + `<button class="btn block" data-lgo style="margin-top:14px">כניסה</button>` : `
          <p class="sub">נשלח אליכם קוד חד־פעמי. בלי סיסמה.</p>
          <label class="f" for="lgTo">טלפון נייד או מייל</label>
          <input class="in ltr ${L.err ? 'err' : ''}" id="lgTo" value="${esc(L.to)}" placeholder="050-0000000" autocomplete="username" inputmode="email">
          ${L.err ? `<p class="err-msg">${esc(L.err)}</p>` : ''}
          <button class="btn block" data-lsend style="margin-top:14px">שליחת קוד</button>`}
      </section></main>` + footer();
      const box = app();
      box.querySelector('[data-lsend]')?.addEventListener('click', send);
      box.querySelector('#lgTo')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') send(); });
      box.querySelector('#lgTo')?.addEventListener('input', (e) => { L.to = e.target.value; });
      box.querySelector('[data-lgo]')?.addEventListener('click', check);
      box.querySelector('#otpCode')?.addEventListener('input', (e) => { const v = e.target.value.replace(/\D/g, '').slice(0, 6); e.target.value = v; L.otp.code = v; if (v.length === 6) check(); });
      box.querySelectorAll('[data-otp]').forEach((b) => b.addEventListener('click', () => { if (b.dataset.otp === 'change') { L.otp = null; return paint(); } send(); }));
      (box.querySelector('#otpCode') || box.querySelector('#lgTo'))?.focus();
    };
    const send = async () => {
      const raw = L.otp ? L.otp.to : ((app().querySelector('#lgTo') || {}).value || '').trim(); L.to = raw;
      const mail = raw.includes('@');
      if (mail ? !U.isMail(raw) : !U.isMobile(raw)) { L.err = 'מספר נייד (050-1234567) או כתובת מייל'; return paint(); }
      const to = mail ? raw.toLowerCase() : U.normPhone(raw); L.err = '';
      try { const r = await LM.auth.send({ channel: mail ? 'email' : 'sms', to }); L.otp = { channel: mail ? 'email' : 'sms', to, mock: r.mockCode || '', code: '', err: '' }; }
      catch (e) { ui.toast(sendErr(e), 'err'); }
      paint();
    };
    const check = async () => {
      const code = (app().querySelector('#otpCode') || {}).value || '';
      const r = await LM.auth.verify({ to: L.otp.to, code });
      if (!r.ok) { L.otp.err = r.reason === 'expired' ? 'הקוד פג תוקף. שלחו קוד חדש' : r.reason === 'tries' ? 'יותר מדי ניסיונות. שלחו קוד חדש' : 'הקוד לא נכון'; L.otp.code = code; return paint(); }
      LM.auth.setSession({ to: L.otp.to, via: L.otp.channel, at: U.now(), token: r.token || null }); L.otp = null; L.to = '';
      location.hash = '#' + (target || 'my'); if (location.hash === '#' + (target || 'my')) LM.client.route();
    };
    paint();
  };

  /* ---------- tracking ---------- */
  LM.client.track = (oid) => {
    const o = S.mine.find((x) => x.id === oid);
    if (!o) { app().innerHTML = header() + `<div class="loading">${S.mineLoaded ? `<div class="empty"><h3>ההזמנה לא נמצאה</h3><p>ייתכן שהיא שייכת לחשבון אחר.</p><a class="btn" href="#my" style="margin-top:14px">ההזמנות שלי</a></div>` : '<div class="spin dark"></div>'}</div>`; return; }
    if (o.status === 'draft') { location.hash = '#draft-' + o.id; return; }
    if (!ownedBy(o)) { app().innerHTML = header() + `<div class="loading"><div class="empty"><h3>ההזמנה לא שייכת לחשבון הזה</h3><p>התחברו עם הטלפון או המייל שאיתם הוזמן הסרט.</p><button class="btn" data-relog style="margin-top:14px">כניסה עם פרטים אחרים</button></div></div>`; app().querySelector('[data-relog]').onclick = () => { LM.auth.logout(); LM.client.login('track-' + oid); }; return; }
    const si = C.stepIndex(o.status); const c = LM.completeness(o); const ev = C.events.find((e) => e.id === (o.event && o.event.type));
    const reqs = U.sortBy(U.vals(o.requests), 'at', -1); const open = reqs.filter((r) => r.status === 'open');
    const versions = U.sortBy(U.vals(o.delivery && o.delivery.versions), 'n', -1); const cur = o.delivery && o.delivery.versions && o.delivery.versions[o.delivery.current];
    const pk = LM.pkg(o.pkg, S.cfg) || { revisions: 1 };
    const usedRev = U.vals(o.revisions).length; const leftRev = Math.max(0, pk.revisions - usedRev);
    const days = o.event && o.event.date ? U.daysUntil(o.event.date) : null;
    const paid = !!(o.payment && o.payment.status === 'paid');
    const canEdit = paid && ['new', 'materials', 'script'].includes(o.status);
    const building = canEdit && !o.materialsSubmittedAt;
    const msgs = U.sortBy(U.vals(o.outbox), 'at', -1);
    const explain = {
      new: 'ההזמנה אצלנו. הצוות עובר על החומרים ויתחיל בתסריט בימים הקרובים.', materials: 'כדי להתחיל להפיק אנחנו צריכים עוד כמה דברים קטנים. ריכזנו אותם כאן למטה.',
      script: 'אנחנו כותבים את התסריט על בסיס הסיפור שלכם. עוד אפשר להוסיף תמונות וסיפורים.', production: 'שחזור, הנפשה, קריינות ומוזיקה. נעדכן כשהגרסה הראשונה מוכנה.',
      review: 'הגרסה מוכנה! צפו, ואשרו או בקשו תיקונים.', revision: 'קיבלנו את ההערות ואנחנו מתקנים. נעדכן כשהגרסה החדשה תעלה.', delivered: 'הסרט מוכן ומאושר. מזל טוב!', archived: 'הסרט נמסר. הקובץ זמין להורדה.',
    }[o.status];
    app().innerHTML = header() + `
    <div class="trk-head"><div class="wrap">
      <a href="#my" class="small" style="color:#c9cddd;text-decoration:none">${ic('right', 's')} ההזמנות שלי</a>
      <h1 style="margin-top:10px">${o.hero && (o.hero.nickname || o.hero.name) ? 'הסרט של ' + esc(o.hero.nickname || o.hero.name) : 'הסרט שלכם'}</h1>
      <div class="meta"><span>${esc(ev ? (o.event.type === 'other' ? o.event.custom : ev.label) : '')}</span>${o.event && o.event.date ? `<span>${ic('cal', 's')} ${U.fmtDay(o.event.date)}${days != null && days >= 0 ? ` · עוד ${days} ימים` : ''}</span>` : ''}<span>הזמנה ${U.ltr(o.code)}</span></div>
    </div></div>
    <main class="wrap trk-main">
      <div class="stack" style="margin:0">
        <section class="card">
          <div class="row between"><h3>${esc(C.status[o.status].client)}</h3>${o.deadline && si < 5 ? `<span class="small muted">מסירה משוערת: ${U.fmtShort(o.deadline)}</span>` : ''}</div>
          <div class="stepper">${C.clientSteps.map((s, i) => `<div class="${i < si ? 'done' : i === si ? 'cur' : ''}"><i></i><span>${s.label}</span></div>`).join('')}</div>
          <p class="muted" style="margin-top:8px">${esc(building ? 'התשלום התקבל. אחרי שתשלימו את שלבי בניית הסרט, הסטודיו מתחיל לעבוד.' : explain || '')}</p>
        </section>

        ${building ? `<section class="card build-cta"><h3>${ic('film')} ממשיכים לבנות את הסרט</h3><p class="muted" style="margin:6px 0 14px">התשלום התקבל. נשארו כמה שלבים קצרים: האירוע, הגיבור, הסיפור, התמונות והסגנון. הכול נשמר אוטומטית.</p><a class="btn gold block" href="#edit-${esc(o.id)}-${LM.client.STEP.event}">המשך לבניית הסרט ${ic('left', 's')}</a></section>` : ''}

        ${open.length && !building ? `<section class="card" id="reqs"><h3 style="margin-bottom:12px">${ic('bell')} הסטודיו מבקש ממך</h3>
          ${open.map((r) => `<div class="req"><p>${esc(r.text)}</p>
            <div class="row" style="margin-top:12px">
              ${r.kind === 'photos' ? `<label class="btn sm" for="rq-${esc(r.id)}">${ic('upload', 's')} העלאת תמונות</label><input type="file" id="rq-${esc(r.id)}" class="sr" accept="image/*" multiple data-rqup="${esc(r.id)}">` : ''}
              ${r.kind === 'story' ? `<a class="btn sm" href="#edit-${esc(o.id)}-${LM.client.STEP.story}">${ic('edit', 's')} השלמת הסיפור</a>` : ''}
              <button class="btn sm ghost" data-reply="${esc(r.id)}">${r.kind === 'other' ? 'תשובה' : 'הוספת הערה'}</button>
              <button class="btn sm ghost" data-done="${esc(r.id)}">${ic('check', 's')} טופל</button>
            </div></div>`).join('')}
          <button class="btn gold block" style="margin-top:14px" data-alldone>סיימתי להשלים, אפשר להתחיל</button>
        </section>` : ''}

        ${cur ? `<section class="card" id="film">
          <div class="row between" style="margin-bottom:12px"><h3>${ic('film')} ${esc(cur.name || 'הסרט')}</h3>${versions.length > 1 ? `<span class="badge mute">${versions.length} גרסאות</span>` : ''}</div>
          <div class="player"><video controls playsinline preload="metadata"  src="${esc(U.safeUrl(cur.url))}" id="vid"></video></div>
          ${cur.note ? `<p class="small muted" style="margin-top:10px">מהסטודיו: ${esc(cur.note)}</p>` : ''}
          ${o.status === 'review' ? `<div class="row" style="margin-top:14px"><button class="btn gold grow" data-approve>${ic('check', 's')} מאשרים את הסרט</button><button class="btn ghost grow" data-revise ${leftRev ? '' : 'disabled'}>${ic('edit', 's')} בקשת תיקון</button></div><p class="small muted" style="margin-top:8px">נותרו ${leftRev} מתוך ${pk.revisions} סבבי תיקונים בחבילה.</p>` : ''}
          ${o.status === 'revision' ? `<div class="notice warn" style="margin-top:12px">${ic('clock', 's')}<span>בקשת התיקון התקבלה. נעדכן כשהגרסה המתוקנת מוכנה.</span></div>` : ''}
          ${['delivered', 'archived'].includes(o.status) ? `<div class="row" style="margin-top:14px"><button class="btn gold grow" data-dl>${ic('download', 's')} הורדת הסרט</button></div><p class="small muted" style="margin-top:8px">הקישור פרטי. שמרו את הקובץ אצלכם: החומרים יימחקו ${S.cfg.retentionDays || 60} יום אחרי המסירה.</p>` : ''}
        </section>` : ''}

        ${!['delivered', 'archived'].includes(o.status) ? `<section class="card">
          <div class="row between"><h3>החומרים שלכם</h3><span class="small">${c.score}%</span></div>
          <div class="meter ${c.score === 100 ? 'ok' : ''}" style="margin:10px 0 14px"><i style="width:${c.score}%"></i></div>
          <ul class="chk">${c.items.map((i) => `<li class="${i.ok ? 'y' : 'n'}"><span class="dot">${i.ok ? ic('check', 's') : '!'}</span><span>${esc(i.label)}${!i.ok && i.hint ? ` <span class="muted small">· ${esc(i.hint)}</span>` : ''}</span></li>`).join('')}</ul>
          ${canEdit ? `<div class="row" style="margin-top:16px"><a class="btn sm" href="#edit-${esc(o.id)}-${LM.client.STEP.photos}">${ic('photo', 's')} תמונות</a><a class="btn sm ghost" href="#edit-${esc(o.id)}-${LM.client.STEP.story}">${ic('edit', 's')} הסיפור</a><a class="btn sm ghost" href="#edit-${esc(o.id)}-${LM.client.STEP.style}">${ic('star', 's')} סגנון</a><a class="btn sm ghost" href="#edit-${esc(o.id)}-${LM.client.STEP.event}">${ic('cal', 's')} האירוע</a></div>` : '<p class="small muted" style="margin-top:12px">ההפקה בעיצומה, ולכן החומרים נעולים לעריכה. צריכים לשנות משהו? כתבו לנו דרך בקשת התיקון.</p>'}
        </section>` : ''}
      </div>

      <aside class="stack" style="margin:0">
        <section class="card"><h3 style="margin-bottom:6px">עדכונים מהסטודיו</h3>
          ${msgs.length ? msgs.slice(0, 6).map((m) => `<div class="msg"><span class="ch ${m.channel}">${ic(m.channel === 'email' ? 'mail' : 'chat', 's')}</span><div><p class="small">${esc(m.text)}</p><span class="tiny muted">${m.channel === 'email' ? 'אימייל' : 'וואטסאפ'} · ${U.fmtTime(m.at)}</span></div></div>`).join('') : '<p class="small muted">אין הודעות עדיין.</p>'}
        </section>
        <section class="card"><h3 style="margin-bottom:10px">ההזמנה</h3>
          <dl class="kv"><dt>חבילה</dt><dd>${esc(pk.name || '')}</dd><dt>סכום</dt><dd>${U.money(o.payment && o.payment.amount)}</dd><dt>תשלום</dt><dd>${!o.payment ? '—' : o.payment.status === 'pending' ? '<span class="badge warn">ממתין לתשלום</span>' : '<span class="badge ok">שולם</span>'}</dd><dt>מספר הזמנה</dt><dd>${o.payment ? U.ltr(o.payment.ref) : '—'}</dd></dl>
        </section>
        <section class="card"><h3 style="margin-bottom:10px">פרטיות</h3><p class="small muted">התמונות והסיפור נגישים רק לכם ולצוות ההפקה, ונמחקים אוטומטית ${S.cfg.retentionDays || 60} יום אחרי המסירה.</p>
          ${o.deleteRequestedAt ? '<p class="small" style="margin-top:8px;color:var(--ok)">בקשת המחיקה התקבלה ותטופל.</p>' : '<button class="link small" style="margin-top:8px" data-delreq>בקשה למחיקת החומרים עכשיו</button>'}</section>
      </aside>
    </main>` + footer();
    bindTrack(o);
  };

  function bindTrack(o) {
    const root = app().querySelector('main'); const p = (patch) => LM.data.patch(LM.data.uid, o.id, patch);
    root.addEventListener('change', async (e) => {
      const t = e.target; if (!t.dataset.rqup) return;
      const files = Array.from(t.files || []); if (!files.length) return;
      const label = root.querySelector(`label[for="${t.id}"]`); label.innerHTML = '<span class="spin"></span> מעלים…';
      let n = 0;
      for (const f of files) { try { const r = await LM.storage.putImage(f); const id = U.id('p'); await p({ photos: { [id]: { id, url: r.url, assetId: r.assetId || null, name: f.name.slice(0, 80), cat: '', w: r.w, h: r.h, addedAt: U.now(), by: 'client' } }, clientUpdatedAt: U.now() }); n++; } catch (err) { console.error(err); } }
      ui.toast(n ? `${n} תמונות הועלו. אפשר לשייך אותן לתקופות במסך התמונות` : 'ההעלאה נכשלה', n ? 'ok' : 'err');
    });
    root.addEventListener('click', async (e) => {
      const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
      if (d.done) { await p(LM.flow.answerRequest(o, d.done, '')); ui.toast('סומן כטופל'); }
      if (d.reply) {
        const m = ui.modal(`<div class="mh"><h3>תשובה לסטודיו</h3><button class="icon-btn" data-close aria-label="סגירה">${ic('x')}</button></div><textarea class="in" id="rtext" placeholder="כתבו כאן"></textarea><div class="row" style="margin-top:14px;justify-content:flex-end"><button class="btn" id="rsend">שליחה</button></div>`);
        m.el.querySelector('#rsend').onclick = async () => { const v = m.el.querySelector('#rtext').value.trim(); if (!v) return; await p(LM.flow.answerRequest(o, d.reply, v)); m.close(); ui.toast('נשלח לסטודיו'); };
      }
      if (d.alldone != null) { await p(LM.flow.clientDone(o)); ui.toast('מעולה! הסטודיו קיבל עדכון'); }
      if (d.approve != null) { if (await ui.confirm('לאשר את הסרט?', 'אחרי האישור הסרט יהיה זמין להורדה, וההפקה תיסגר.', 'כן, מאשרים')) { await p(LM.flow.approve(o)); ui.toast('מזל טוב! הסרט מאושר ומוכן להורדה'); } }
      if (d.revise != null) {
        const v = document.getElementById('vid'); const tm = v && v.currentTime ? Math.floor(v.currentTime) : 0; v && v.pause();
        const m = ui.modal(`<div class="mh"><h3>מה לתקן?</h3><button class="icon-btn" data-close aria-label="סגירה">${ic('x')}</button></div>
          <label class="f" for="rvTime">באיזה רגע בסרט?</label><input class="in ltr" id="rvTime" value="${Math.floor(tm / 60)}:${String(tm % 60).padStart(2, '0')}" style="max-width:140px"><p class="f-help">מילאנו לפי המקום שבו עצרתם את הסרט.</p>
          <label class="f" for="rvText" style="margin-top:12px">מה לשנות?</label><textarea class="in" id="rvText" placeholder="לדוגמה: השם של הדוד כתוב לא נכון"></textarea>
          <div class="row" style="margin-top:14px;justify-content:flex-end"><button class="btn" id="rvSend">שליחת בקשת תיקון</button></div>`);
        m.el.querySelector('#rvSend').onclick = async () => { const t = m.el.querySelector('#rvText').value.trim(); if (!t) { m.el.querySelector('#rvText').classList.add('err'); return; } await p(LM.flow.revise(o, t, m.el.querySelector('#rvTime').value)); m.close(); ui.toast('בקשת התיקון נשלחה'); };
      }
      if (d.dl != null) { const cur = o.delivery.versions[o.delivery.current]; b.disabled = true; try { await LM.files.save(`LifeMovie-${o.code}.mp4`, U.safeUrl(cur.url)); if (!o.delivery.downloadedAt) p({ delivery: { downloadedAt: U.now() } }); } catch (err) { ui.toast('ההורדה בוטלה או נחסמה', 'err'); } b.disabled = false; }
      if (d.delreq != null) { if (await ui.confirm('למחוק את החומרים?', 'נמחק את התמונות והמסמכים שהעליתם. הסרט עצמו יישאר זמין עד סוף תקופת השמירה.', 'כן, לבקש מחיקה', true)) { await p({ deleteRequestedAt: U.now(), timeline: LM.flow.ev('delete-request', 'הלקוח ביקש מחיקת חומרים', 'client') }); ui.toast('הבקשה נשלחה'); } }
    });
  }
  // ---- legal pages: terms, privacy, accessibility (business details come from studio settings) ----
  const BIZ = () => {
    const l = (S.cfg && S.cfg.legal) || {};
    const name = l.bizName || 'LifeMovie';
    const contact = [l.email && `אימייל: <span class="ltr" dir="ltr">${esc(l.email)}</span>`, l.phone && `טלפון: <span class="ltr" dir="ltr">${esc(l.phone)}</span>`].filter(Boolean).join(' · ');
    return { l, name, contact: contact || 'דרך האזור האישי באתר', id: l.bizId ? ` (${esc(l.bizId)})` : '', addr: l.address ? `, ${esc(l.address)}` : '' };
  };
  const legalPage = (title, updated, body) => {
    app().innerHTML = header() + `<main class="wrap legal" style="padding-block:34px 80px;max-width:820px">
      <h1 style="font-size:clamp(30px,5vw,40px);margin-bottom:6px">${title}</h1>
      <p class="small muted" style="margin-bottom:24px">עודכן לאחרונה: ${updated}</p>
      <div class="card legal-body">${body}</div>
      <p class="small muted" style="margin-top:18px"><a href="#terms">תקנון</a> · <a href="#privacy">מדיניות פרטיות</a> · <a href="#accessibility">הצהרת נגישות</a></p>
    </main>` + footer();
    bindScrollLinks();
  };
  const UPDATED = '9 בדצמבר 2026';

  LM.client.terms = () => {
    const b = BIZ(); const days = (S.cfg && S.cfg.retentionDays) || 60;
    const pk = C.packages.map((p) => { const v = LM.pkg(p.id, S.cfg); return `<li><b>${esc(p.name)}</b>: ${esc(p.minutes)}, עד ${v.photos} תמונות, ${p.revisions === 1 ? 'סבב תיקונים אחד' : p.revisions + ' סבבי תיקונים'}, מסירה תוך כ־${p.days} ימי עבודה מקבלת כל החומרים.</li>`; }).join('');
    legalPage('תקנון ותנאי שימוש', UPDATED, `
      <h2>1. כללי</h2>
      <p>האתר מופעל על ידי ${esc(b.name)}${b.id}${b.addr} ("העסק"). הזמנה באתר מהווה הסכמה לתנאים אלה. התקנון מנוסח בלשון זכר מטעמי נוחות ופונה לכל המגדרים.</p>
      <h2>2. השירות</h2>
      <p>העסק מפיק סרט וידאו אישי על בסיס תמונות, סרטונים ומידע שהלקוח מעלה. חלק מהשלבים נעשים בכלים ממוחשבים, כולל כלי בינה מלאכותית לשחזור והנפשת תמונות, ובליווי עריכה של צוות ההפקה. החבילות:</p>
      <ul>${pk}</ul>
      <p>זמני המסירה הם הערכה ונספרים מהיום שבו התקבלו כל החומרים והתשלום. עיכוב בהעברת חומרים או באישורים מצד הלקוח דוחה את המסירה בהתאם.</p>
      <h2>3. הזמנה ותשלום</h2>
      <ul>
        <li>המחירים באתר בשקלים וכוללים מע"מ ככל שחל.</li>
        <li>ההזמנה נכנסת לתוקף לאחר אישור התשלום. אישור יישלח בהודעה למספר הטלפון או לכתובת האימייל שנמסרו.</li>
        <li>התשלום מתבצע בדף מאובטח של חברת סליקה. פרטי כרטיס האשראי אינם נשמרים אצל העסק.</li>
        <li>חשבונית או קבלה יישלחו בדואר אלקטרוני.</li>
      </ul>
      <h2>4. ביטול עסקה</h2>
      <p>הביטול כפוף לחוק הגנת הצרכן, התשמ"א-1981, ולתקנות הגנת הצרכן (ביטול עסקה), התשע"א-2010:</p>
      <ul>
        <li>ניתן לבטל את ההזמנה בתוך 14 ימים ממועד ביצועה, ובלבד שהביטול נעשה לפחות יומיים שאינם ימי מנוחה לפני תחילת העבודה על הסרט. ההודעה נמסרת בכתב ${b.contact === 'דרך האזור האישי באתר' ? 'דרך האזור האישי באתר' : 'ל' + b.contact}.</li>
        <li>בביטול כזה יוחזר הסכום ששולם בניכוי דמי ביטול של 5% מהמחיר או 100 ₪, הנמוך מביניהם.</li>
        <li>אם העבודה כבר החלה (כתיבת תסריט, שחזור תמונות או עריכה), העסק יאפשר ביטול גם אז: יוחזר הסכום בניכוי דמי הביטול ובניכוי התמורה היחסית לעבודה שכבר בוצעה.</li>
        <li>סרט שהופק ונמסר הוא מוצר שנוצר במיוחד עבור הלקוח, ולאחר מסירתו לא ניתן לבטל את העסקה, למעט במקרה של פגם או אי-התאמה לתיאור.</li>
        <li>אדם עם מוגבלות, אזרח ותיק (מעל 65) או עולה חדש (עד 5 שנים מהעלייה) רשאי לבטל בתוך 4 חודשים, אם העסקה כללה שיחה בין הלקוח לעסק (כולל התכתבות בצ'אט או בוואטסאפ), ובתנאי שהשירות טרם ניתן במלואו.</li>
        <li>ההחזר יבוצע לאמצעי התשלום המקורי בתוך 14 ימים מקבלת הודעת הביטול.</li>
      </ul>
      <h2>5. תיקונים</h2>
      <p>כל חבילה כוללת את מספר סבבי התיקונים שבתיאורה. סבב תיקונים הוא רשימת הערות אחת על גרסה שנשלחה לצפייה. שינויים מהותיים בתסריט אחרי אישורו, או סבבים נוספים, יתומחרו מראש ובהסכמת הלקוח.</p>
      <h2>6. החומרים שהלקוח מעלה</h2>
      <ul>
        <li>הלקוח מצהיר שיש לו זכות להשתמש בתמונות ובסרטונים שהעלה, ושקיבל את הסכמת האנשים המופיעים בהם, או שהשימוש הוא במסגרת משפחתית ופרטית.</li>
        <li>אין להעלות תוכן פוגעני, בלתי חוקי או כזה שמפר זכויות של אחרים. העסק רשאי לסרב להפיק סרט במקרה כזה ולהחזיר את התשלום.</li>
        <li>החומרים המקוריים נמחקים ${days} ימים לאחר מסירת הסרט, או מוקדם יותר לבקשת הלקוח. פרטים במדיניות הפרטיות.</li>
      </ul>
      <h2>7. זכויות בסרט</h2>
      <p>הלקוח רשאי להשתמש בסרט שהוזמן לשימוש אישי ומשפחתי, כולל הקרנה באירועים ושיתוף ברשתות חברתיות. המוזיקה בסרטים היא מספרייה מורשית, והרישיון שלה מוגבל לשימוש שאינו מסחרי. העסק לא יעשה שימוש בסרט או בחומרים לצורכי פרסום ללא הסכמה מפורשת ונפרדת של הלקוח.</p>
      <h2>8. אחריות</h2>
      <p>העסק יפעל במיומנות ובזהירות סבירות. איכות הסרט תלויה גם באיכות החומרים שהועלו. תמונות משוחזרות ומונפשות הן פרשנות אמנותית ואינן שחזור מדויק של המציאות. האחריות של העסק בכל מקרה מוגבלת לסכום ששולם עבור ההזמנה, ככל שהדין מתיר.</p>
      <h2>9. שינויים בתקנון</h2>
      <p>העסק רשאי לעדכן את התקנון. הנוסח שחל על הזמנה הוא הנוסח שהיה באתר במועד ביצועה.</p>
      <h2>10. דין וסמכות</h2>
      <p>על התקנון חלים דיני מדינת ישראל. סמכות השיפוט נתונה לבתי המשפט המוסמכים בישראל.</p>
      <h2>11. יצירת קשר</h2>
      <p>${esc(b.name)} · ${b.contact}</p>`);
  };

  LM.client.privacy = () => {
    const b = BIZ(); const days = (S.cfg && S.cfg.retentionDays) || 60;
    legalPage('מדיניות פרטיות', UPDATED, `
      <p>${esc(b.name)}${b.id} ("העסק") מכבד את פרטיותך. מדיניות זו מסבירה איזה מידע נאסף, למה, ומה הזכויות שלך, בהתאם לחוק הגנת הפרטיות, התשמ"א-1981, ולתקנות אבטחת מידע. מסירת המידע אינה חובה לפי חוק, אך בלעדיו לא ניתן להפיק את הסרט.</p>
      <h2>1. איזה מידע נאסף</h2>
      <ul>
        <li><b>פרטי קשר:</b> שם, מספר טלפון נייד וכתובת אימייל.</li>
        <li><b>חומרי ההפקה:</b> תמונות, סרטונים, ופרטים שמסרת על גיבור הסרט ועל האירוע: שמות, תאריכים, סיפורים וזיכרונות. החומרים עשויים לכלול מידע על אנשים נוספים.</li>
        <li><b>פרטי הזמנה ותשלום:</b> החבילה, הסכום וסטטוס התשלום. פרטי כרטיס האשראי נמסרים ישירות לחברת הסליקה ואינם נשמרים אצלנו.</li>
        <li><b>מידע טכני:</b> כתובת IP ונתוני גלישה בסיסיים הנדרשים לאבטחה ולמניעת שימוש לרעה, למשל הגבלת מספר קודי הכניסה.</li>
      </ul>
      <h2>2. למה המידע משמש</h2>
      <ul>
        <li>הפקת הסרט ומסירתו.</li>
        <li>שליחת קוד כניסה חד-פעמי ועדכונים על ההזמנה בהודעת SMS, וואטסאפ או אימייל.</li>
        <li>הנהלת חשבונות, הפקת קבלות ועמידה בחובות לפי דין.</li>
        <li>שירות לקוחות וטיפול בפניות.</li>
      </ul>
      <p>לא נשלח לך דיוור שיווקי ללא הסכמה נפרדת, ולא נשתמש בסרט או בתמונות לפרסום ללא אישורך המפורש.</p>
      <h2>3. עם מי המידע משותף</h2>
      <p>המידע אינו נמכר. הוא מועבר רק לספקים שמסייעים לנו לתת את השירות, ורק במידה הנדרשת:</p>
      <ul>
        <li><b>Cloudflare:</b> אחסון האתר, מסד הנתונים והקבצים. השרתים עשויים להימצא מחוץ לישראל.</li>
        <li><b>ActiveTrail:</b> שליחת הודעות SMS ואימייל.</li>
        <li><b>חברת הסליקה ומערכת החשבוניות:</b> ביצוע התשלום והפקת קבלה.</li>
        <li><b>כלי עיבוד תמונה ובינה מלאכותית:</b> שחזור והנפשת תמונות לצורך ההפקה בלבד.</li>
      </ul>
      <p>מידע יימסר לרשויות רק אם הדין מחייב זאת.</p>
      <h2>4. כמה זמן המידע נשמר</h2>
      <ul>
        <li>תמונות, סרטונים וחומרי הפקה מקוריים נמחקים אוטומטית ${days} ימים לאחר מסירת הסרט. אפשר לבקש מחיקה מוקדמת יותר מהאזור האישי.</li>
        <li>הסרט המוגמר נשמר לצפייה והורדה עד סוף אותה תקופה.</li>
        <li>פרטי הזמנה ותשלום נשמרים לתקופה שנדרשת לפי דיני המס והחשבונאות.</li>
      </ul>
      <h2>5. אבטחת מידע</h2>
      <p>הגישה לאזור האישי מחייבת קוד חד-פעמי שנשלח לטלפון או לאימייל. כל לקוח רואה רק את ההזמנות שלו, והגישה למערכת הניהול מוגבלת לצוות ההפקה. התקשורת מוצפנת. אף מערכת אינה חסינה לחלוטין, ונודיע לך כנדרש בדין אם יתרחש אירוע אבטחה שנוגע למידע שלך.</p>
      <h2>6. עוגיות ואחסון בדפדפן</h2>
      <p>האתר שומר בדפדפן שלך מזהה התחברות וטיוטת הזמנה כדי שלא תצטרך להתחבר מחדש בכל כניסה. איננו משתמשים בעוגיות פרסום או במעקב של צד שלישי.</p>
      <h2>7. הזכויות שלך</h2>
      <ul>
        <li>לעיין במידע שנשמר עליך.</li>
        <li>לבקש לתקן מידע שגוי, לא שלם או לא מעודכן.</li>
        <li>לבקש למחוק את המידע, בכפוף לחובות שמירה לפי דין.</li>
        <li>לבקש שלא לקבל פניות שיווקיות.</li>
      </ul>
      <p>לפנייה: ${b.contact}. נשיב בתוך 30 ימים.</p>
      <h2>8. קטינים</h2>
      <p>ההזמנה מיועדת לבני 18 ומעלה. סרט על קטין יוזמן על ידי הורה או אפוטרופוס, שמאשר את השימוש בתמונות.</p>
      <h2>9. שינויים</h2>
      <p>נעדכן את המדיניות מעת לעת, ותאריך העדכון יופיע בראש העמוד.</p>`);
  };

  LM.client.accessibility = () => {
    const b = BIZ(); const l = b.l;
    const coord = [l.a11yName && esc(l.a11yName), l.a11yPhone && `טלפון: <span class="ltr" dir="ltr">${esc(l.a11yPhone)}</span>`, l.a11yEmail && `אימייל: <span class="ltr" dir="ltr">${esc(l.a11yEmail)}</span>`].filter(Boolean).join(' · ');
    legalPage('הצהרת נגישות', UPDATED, `
      <p>${esc(b.name)} מאמין שהשירות צריך להיות זמין לכל אדם, כולל אנשים עם מוגבלות. פעלנו להנגיש את האתר בהתאם לחוק שוויון זכויות לאנשים עם מוגבלות, התשנ"ח-1998, לתקנות נגישות השירות (2013), ולתקן הישראלי ת"י 5568 המבוסס על הנחיות WCAG 2.0 ברמה AA.</p>
      <h2>מה עשינו באתר</h2>
      <ul>
        <li>מבנה כותרות היררכי ותגיות סמנטיות, כך שקוראי מסך יכולים לנווט בין חלקי העמוד.</li>
        <li>תמיכה מלאה בכתיבה מימין לשמאל ובעברית.</li>
        <li>אפשר לנווט בכל הטפסים והכפתורים באמצעות המקלדת, עם סימון בולט של הרכיב שבפוקוס.</li>
        <li>לכל שדה בטופס יש תווית, והודעות שגיאה מוצגות בטקסט ליד השדה.</li>
        <li>טקסט חלופי לתמונות בעלות משמעות.</li>
        <li>ניגודיות צבעים מספקת בין טקסט לרקע, וגופן שניתן להגדלה עד 200% בלי לאבד תוכן.</li>
        <li>האתר מותאם לטלפונים ולמסכים בכל גודל.</li>
        <li>אין תוכן מהבהב, וסרטונים אינם מתנגנים עם קול באופן אוטומטי. לסרטון שמתנגן ללא קול בעמוד הבית יש כפתור עצירה, והוא לא מתנגן כלל כשבמכשיר מוגדרת הפחתת תנועה.</li>
        <li>התחברות באמצעות קוד חד-פעמי, בלי צורך לזכור סיסמה.</li>
      </ul>
      <h2>איך נבדק האתר</h2>
      <p>עמודי האתר ותהליך ההזמנה נבדקו בכלי הבדיקה האוטומטי axe מול דרישות WCAG 2.1 ברמה AA, במחשב ובטלפון, ובבדיקה ידנית של ניווט במקלדת ושל תצוגה ברוחב 320 פיקסלים (שווה ערך להגדלה של 400%).</p>
      <h2>מגבלות ידועות</h2>
      <ul>
        <li>בסרטי הדוגמה הכתוביות צרובות בתמונה ואינן ניתנות להגדלה, ואין תיאור קולי של התמונה.</li>
        <li>העלאת תמונות מתבססת על בורר הקבצים של המכשיר. אם הוא קשה לשימוש עבורך, אפשר לשלוח את החומרים בדרך אחרת בתיאום איתנו.</li>
      </ul>
      <p>אנחנו ממשיכים לשפר את הנגישות. אם נתקלת בבעיה, נשמח לשמוע ולעזור.</p>
      <h2>רכז הנגישות</h2>
      <p>${coord || b.contact}</p>
      <p>נשתדל להשיב לכל פנייה בתוך 5 ימי עבודה. בפנייה כדאי לציין את העמוד, את הבעיה ואת הדפדפן והטכנולוגיה המסייעת שבהם השתמשת.</p>
      <h2>הסדרי נגישות בשירות</h2>
      <p>השירות ניתן באופן מקוון בלבד. אם אינך יכול להשלים הזמנה באתר, נשמח לקבל את ההזמנה ואת החומרים בטלפון או באימייל.</p>`);
  };
})();
