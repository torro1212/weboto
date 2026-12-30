/* LifeMovie — customer experience */
window.LM = window.LM || {};
(() => {
  const { U, C, ui } = LM; const ic = ui.ic, esc = U.esc;
  const SEEN = {}; // per order: the last update seen before this visit, kept while the page is open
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
      ${LM.data.isStudio || LM.data.mfa ? `<a href="#studio">${ic('dash', 's')}<span>סטודיו</span></a>` : ''}
    </nav>
    <a class="btn top-cta" href="#start">ליצירת הסרט שלכם</a>
  </div></header>`;
  const footer = () => `
  <footer class="foot"><div class="wrap">
    <div class="stack"><img src="media/brand/logo-light.png" alt="LifeMovie"><p>כשהחיים הופכים לסרט. סרטי חיים קולנועיים בהתאמה אישית.</p></div>
    <div class="stack small"><p>${ic('shield', 's')} החומרים נשמרים באחסון פרטי, נגישים רק לכם ולצוות ההפקה, ונמחקים אוטומטית לאחר המסירה לפי המדיניות.</p>
    <p><a href="#terms">תקנון</a> · <a href="#privacy">מדיניות פרטיות</a> · <a href="#accessibility">הצהרת נגישות</a> · <a href="#music">מדיניות מוזיקה</a> · <a href="#declaration">הצהרת המזמין</a> · <a href="#takedown">בקשה להסרת תוכן</a>${LM.consent ? LM.consent.footerLink() : ''}</p>
    <p>© ${esc((S.cfg && S.cfg.legal && S.cfg.legal.bizName) || 'LifeMovie')} · כל הזכויות שמורות</p></div>
  </div></footer>`;

  LM.client = {};
  /* ---------- the free sample (C.sample): one photo over WhatsApp, a short scene back, before choosing a package or paying ---------- */
  const waHref = () => {
    if (!C.sample || !C.sample.on || !LM.client.biz) return '';
    const d = String(C.sample.tel || LM.client.biz().phone || '').replace(/\D/g, '').replace(/^0/, '972');
    return /^9725\d{8}$/.test(d) ? `https://wa.me/${d}?text=${encodeURIComponent(C.sample.text)}` : '';
  };
  const waBtn = (label, cls) => { const h = waHref(); return h ? `<a class="btn ${cls || ''}" href="${esc(h)}" target="_blank" rel="noopener" data-sample>${ic('chat', 's')} ${label}<span class="sr-only"> (נפתח בוואטסאפ)</span></a>` : ''; };
  const sampleBand = () => (waHref() ? `
      <section class="band smp-band" id="sample"><div class="wrap">
        <div class="sec-head center"><h2>רואים קודם, מחליטים אחר כך</h2><p>שולחים לנו תמונה אחת ומשפט על מי שרואים בה, ומקבלים סצנה קצרה בסגנון של הסרט. בחינם, ובלי להתחייב.</p></div>
        <ol class="steps3 smp">
          <li><span class="n">1</span><h3>תמונה ומשפט</h3><p>בוואטסאפ. למשל: "אבא ביום הראשון שלו על האוטובוס, 1976".</p></li>
          <li><span class="n">2</span><h3>סצנה אחת חוזרת אליכם</h3><p>כמה שניות של סרט, מהתמונה ומהמשפט שלכם.</p></li>
          <li><span class="n">3</span><h3>אהבתם? ממשיכים לסרט</h3><p>רק אז בוחרים חבילה ומשלמים.</p></li>
        </ol>
        <p class="center smp-go">${waBtn('לשליחת תמונה בוואטסאפ', 'lg')}</p>
        <p class="smp-who">עונים לכם שחר ונועם, שני אחים מנהריה. לא מוקד ולא רובוט.</p>
        <p class="small muted center smp-fine">סצנה אחת למשפחה. שולחים רק תמונה שיש לכם רשות להשתמש בה. הסצנה נוצרת בעזרת כלי בינה מלאכותית. אם לא הזמנתם סרט, אנחנו מוחקים את התמונה ואת הסצנה תוך 30 יום. <a href="#privacy">מדיניות הפרטיות</a></p>
      </div></section>` : '');
  /* ---------- the launch discount: a strip on the home page with a real countdown (C.launch; the server's clock) ---------- */
  const pad2 = (n) => String(n).padStart(2, '0');
  const leftText = (ms) => { const t = Math.max(0, Math.floor(ms / 1000)); const d = Math.floor(t / 86400), h = Math.floor((t % 86400) / 3600), m = Math.floor((t % 3600) / 60), x = t % 60; return { d, clock: `${pad2(h)}:${pad2(m)}:${pad2(x)}` }; };
  const launchDays = (d) => (d === 0 ? '' : d === 1 ? 'יום אחד ו־' : d === 2 ? 'יומיים ו־' : d + ' ימים ו־');
  const launchBar = () => {
    const left = LM.launchLeft ? LM.launchLeft() : 0; if (!left) return '';
    const t = leftText(left);
    return `<div class="launch-bar" role="region" aria-label="הנחת השקה"><div class="wrap">
      <p class="lb-t"><b><span class="lb-pct">${C.launch.pct}%</span> ${C.launch.label} על כל סרט</b></p>
      <p class="lb-c"><span class="lb-l">נגמר בעוד</span> <span class="lb-d" data-lbd>${launchDays(t.d)}</span><span class="lb-n" dir="ltr" data-lbc>${t.clock}</span><span class="sr-only">, הספירה מתעדכנת כל שנייה</span></p>
      <p class="lb-f">בכפוף לתנאים, ט.ל.ח. <a href="#terms">התנאים המלאים בתקנון, סעיף 2.6</a></p>
    </div></div>`;
  };
  // a price at the launch price, with the list price struck out; the plain price outside the window
  const launchPrice = (p) => { const off = LM.launchOff ? LM.launchOff(p) : 0; return off ? `<s class="was"><span class="sr-only">במקום </span>${U.money(p)}</s> ${U.money(p - off)}` : U.money(p); };
  // every second: the strip's countdown; when the window opens or closes, the page draws again with the price of the moment
  let launchWas = null;
  if (typeof setInterval === 'function') setInterval(() => {
    const on = !!(LM.launchLeft && LM.launchLeft());
    if (launchWas !== null && on !== launchWas) {
      launchWas = on;
      if (document.getElementById('packages') && LM.client.home) { const y = window.scrollY; LM.client.home(); window.scrollTo({ top: y }); }
      else if (W.o && document.getElementById('wzPrice')) redraw();
      return;
    }
    launchWas = on;
    const c = document.querySelector('[data-lbc]'); if (!c || !on) return;
    const t = leftText(LM.launchLeft()); c.textContent = t.clock; const d = document.querySelector('[data-lbd]'); if (d) d.textContent = launchDays(t.d);
  }, 1000);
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
      scr.removeAttribute('role'); scr.removeAttribute('tabindex'); v.setAttribute('aria-label', 'נגן: יוסי, הנהג של החיים'); v.focus({ preventScroll: true });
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


  // Yossi's film, chapter by chapter (from media/demo/yossi/chapters.json): [still, label, title, year, start second, narration]
  const YOSSI_CH = [
    [1, 'תחנה 1', 'חיפה', '1963', 11.64, 'בגיל שבע הוא כבר שלט בכל רחוב בשכונה, ואמא שלו שלטה בכל המרפסות.'],
    [3, 'תחנה 3', 'ההגה הגדול', '1976', 42, 'בגיל עשרים הוא קיבל את ההגה הגדול באמת: אוטובוס.'],
    [4, 'תחנה 4', 'הדייט הראשון', '1978', 56.8, 'בדייט הראשון עם רונית הוא שפך קפה על כל השולחן. היא צחקה, והוא הבין שזאת היא.'],
    [5, 'תחנה 5', 'החתונה', '1980', 66, 'הוא רקד כאילו אף אחד לא מסתכל. כולם הסתכלו.'],
    [8, 'תחנה 8', 'חופש בים', '1999', 112.4, 'בחוף הים הוא נלחם בשמשייה. השמשייה ניצחה. כל הקיץ.'],
    [13, 'תחנה אחרונה', 'שבעים', '2026', 162, 'ובתחנה השבעים, כל הנוסעים שלו חיכו לו. מזל טוב, יוסי.'],
  ];
  // his short vertical clips (Dec 22), with sound on tap: [file in media/promo, caption, length]
  const PROMO = [['slideshow', 'אחרי כל מה שעברו בחיים, עכשיו גם מצגת?', '0:21'], ['old-photos', 'מהתמונות הישנות לסרט אמיתי', '0:21'], ['grandpa', 'מה עוד לא סיפרת לי, סבא?', '0:26'], ['birthday', 'סרט יום הולדת אישי', '0:25']];
  // the silent trailer on the home page shows which chapter it is in and a line of the narration, so it reads as a film with a story
  const TRAILER_SUBS = [
    [0, 'פתיחה', 'תכירו את יוסי בן עמי. שבעים שנה הוא נוהג בחיים.'],
    [3.1, 'חיפה · 1963', 'בגיל שבע הוא כבר שלט בכל רחוב בשכונה.'],
    [7.2, 'הדייט הראשון · 1978', 'בדייט הראשון עם רונית הוא שפך קפה על כל השולחן.'],
    [11.3, 'החתונה · 1980', 'הוא רקד כאילו אף אחד לא מסתכל. כולם הסתכלו.'],
    [14.2, 'נועה נולדת · 1983', 'ויוסי גילה ששינה היא מותרות.'],
    [17, 'חופש בים · 1999', 'בחוף הים הוא נלחם בשמשייה. השמשייה ניצחה.'],
    [19.9, 'הנסיעה האחרונה · 2016', 'אחרי ארבעים שנה על הקו, החברים נפרדו ממנו בעוגה.'],
    [23.1, 'סבא יוסי · 2019', 'עם טריק קלפים שאף פעם לא עובד.'],
    [26.4, 'רגע של שקט · 2025', 'הנסיעה הכי יפה הייתה ביחד.'],
    [29.3, 'שבעים · 2026', 'ובתחנה השבעים, כל הנוסעים שלו חיכו לו.'],
  ];
  // the create-film button stays at the bottom of the screen once the first screen's button has scrolled away, down to the end of the page
  function dock() {
    const d = ui.$('[data-dock]'), cta = ui.$('.fh-cta'); if (!d || !cta || !('IntersectionObserver' in window)) return;
    const a = d.querySelector('a');
    const io = new IntersectionObserver(([en]) => {
      if (!document.body.contains(d)) return io.disconnect();
      const on = !en.isIntersecting && en.boundingClientRect.top < 0;
      d.classList.toggle('on', on); d.setAttribute('aria-hidden', String(!on)); a.tabIndex = on ? 0 : -1; document.body.classList.toggle('has-dock', on);
    }, { threshold: 0 });
    io.observe(cta);
  }
  function trailerSubs() {
    const v = ui.$('video.trailer'), ch = ui.$('[data-fhch]'), ln = ui.$('[data-fhline]'), box = ui.$('[data-fhsub]'); if (!v || !ch || !ln) return;
    let cur = 0;
    v.addEventListener('timeupdate', () => {
      if (v.dataset.full) { box.hidden = true; return; }
      let i = 0; TRAILER_SUBS.forEach((x, k) => { if (v.currentTime >= x[0]) i = k; });
      if (i === cur) return; cur = i; ch.textContent = TRAILER_SUBS[i][1]; ln.textContent = TRAILER_SUBS[i][2];
    });
  }

  /* ---------- landing ---------- */
  // back on the home page with an order already started: one tap returns to it
  function resumeStrip() {
    let d = W.o && W.created && !W.edit && W.o.status === 'draft' ? W.o : null;
    if (!d) d = U.sortBy((S.mine || []).filter((o) => o.status === 'draft' && ownedBy(o)), 'updatedAt', -1)[0] || null;
    if (!d) return W.o && !W.created && !W.edit && W.o.status === 'draft' && (W.o.pkg || (W.o.event && W.o.event.type)) ? `<p class="resume"><a href="#start">להמשיך את ההזמנה שהתחלתם ${ic('left', 's')}</a></p>` : '';
    const st = Math.max(0, Math.min(3, +d.step || 0));
    return `<p class="resume"><a href="#draft-${esc(d.id)}">להמשיך את ההזמנה שהתחלתם ${ic('left', 's')}</a> <span class="small">(שלב ${st + 1} מתוך 4)</span></p>`;
  }
  LM.client.home = () => {
    const pk = C.packages.map((p) => LM.pkg(p.id, S.cfg));
    app().innerHTML = launchBar() + header() + `
    <main>
      <section class="hero home-hero film-hero"><div class="wrap">
        <div>
          <p class="fh-kicker">סרט מתנה ליום הולדת, לפרישה, לחתונת זהב</p>
          <h1 class="fh-title">סרט אמיתי על החיים של מי שאתם אוהבים</h1>
          <p class="lead">לא מצגת תמונות. סרט עם עלילה שנכתבת מהזיכרונות שלכם, פרקים לפי תחנות החיים, סצנות משוחזרות ומוזיקה מקורית.</p>
        </div>
        <div class="hero-media">
          <div class="scr-wrap"><div class="screen" data-play role="button" tabindex="0"><span class="sr-only">ניגון סרט לדוגמה: יוסי, הנהג של החיים, 4:10</span>
            <video class="trailer" muted loop playsinline autoplay preload="none" poster="media/demo/yossi/poster.jpg" aria-hidden="true"><source src="media/demo/yossi/yossi-trailer.mp4" type="video/mp4"></video>
            <span class="fh-tag" aria-hidden="true">סרט לדוגמה · יוסי, יום הולדת 70</span>
            <div class="fh-sub" aria-hidden="true" data-fhsub><span class="fh-ch" data-fhch>פתיחה</span><span class="fh-line" data-fhline>תכירו את יוסי בן עמי. שבעים שנה הוא נוהג בחיים.</span></div>
          </div>
          <button type="button" class="tr-pause" data-trpause aria-pressed="false" aria-label="עצירת הווידאו המתנגן ברקע">${ic('pause', 's')}</button></div>
        </div>
        <div class="fh-cta">
          ${waHref() ? waBtn('סצנה לדוגמה מתמונה שלכם, בחינם', 'lg') : `<a class="btn lg" href="#start">ליצירת הסרט שלכם ${ic('left', 's')}</a>`}
          <button type="button" class="btn lg ghost" data-play>${ic('play', 's')} לצפייה בסרט עם קול · 4:10</button>
          ${waHref() ? '<p class="fh-direct">שולחים תמונה אחת בוואטסאפ, בלי תשלום. <a href="#start">כבר החלטתם? לבחירת חבילה</a></p>' : ''}
          ${resumeStrip()}
        </div>
      </div></section>

${sampleBand()}

      <section class="band vs-band"><div class="wrap">
        <div class="sec-head center"><h2>מה ההבדל ממצגת תמונות?</h2></div>
        <div class="vs" role="table" aria-label="מצגת תמונות מול סרט של LifeMovie">
          <div class="vs-row vs-head" role="row"><span role="columnheader">מצגת תמונות</span><span role="columnheader">סרט של LifeMovie</span></div>
          ${[['תמונות אחת אחרי השנייה', 'סיפור עם התחלה, אמצע וסוף, בפרקים לפי תחנות החיים'], ['שיר ברקע', 'קריינות או כתוביות שמספרות את הסיפור, עם הרגעים המצחיקים והמרגשים'], ['רק מה שצולם', 'גם רגעים שאין להם תמונה, משוחזרים כסצנה מהסיפור'], ['אותה תבנית לכולם', 'תסריט אישי, עם הבדיחות והכינויים של המשפחה']].map(([a, b]) => `<div class="vs-row" role="row"><span role="cell" class="vs-no">${ic('x', 's')}<span>${a}</span></span><span role="cell" class="vs-yes">${ic('check', 's')}<span>${b}</span></span></div>`).join('')}
        </div>
      </div></section>

      <section class="band promo-band" id="clips"><div class="wrap">
        <div class="sec-head center"><h2>צפו בפחות מחצי דקה</h2><p>ארבעה סרטונים קצרים שמראים מה מקבלים. לחצו לצפייה עם קול.</p></div>
        <div class="clips">${PROMO.map(([id, t, len]) => `
          <figure class="clip" data-clip="${id}"><div class="clip-v" role="button" tabindex="0"><span class="sr-only">ניגון: ${t}, </span><img src="media/promo/${id}.jpg" alt="" loading="lazy" width="432" height="768"><span class="pl"><span>${ic('play', 'l')}</span></span><span class="t">${len}</span></div>
            <figcaption>${t}</figcaption></figure>`).join('')}
        </div>
      </div></section>

      <section class="band ch-band" id="inside"><div class="wrap">
        <div class="sec-head center"><h2>ככה נראה סרט על החיים</h2><p>הסרט של יוסי, פרק אחרי פרק. לחצו על פרק כדי לצפות ממנו, עם קול.</p></div>
        <ol class="chs">${YOSSI_CH.map((c) => `
          <li><button type="button" class="ch" data-at="${c[4]}"><span class="ch-img"><img src="media/demo/yossi/st-${c[0]}.jpg" alt="" loading="lazy" width="480" height="270"><span class="ch-pl">${ic('play', 's')}</span></span>
            <span class="ch-no">${c[1]} · ${c[3]}</span><span class="ch-h">${c[2]}</span><span class="ch-say">${c[5]}</span></button></li>`).join('')}
        </ol>
      </div></section>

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
        <div class="sec-head center"><h2>יש רגעים<br>שקשה להסביר במילים.</h2><p>שלושה סרטים לדוגמה שהפקנו. הדמויות בדויות, והסגנון הוא מה שמקבלים.</p></div>
        <div class="films">
          ${[['yossi', 'יוסי, הנהג של החיים', 'יום הולדת 70', '4:10', 'media/demo/yossi/poster.jpg'], ['daphna', 'דפנה, הצלצול האחרון', 'פרישה לגמלאות', DAPHNA.len, 'media/demo/daphna/poster.jpg'], ['maya', 'מאיה וגדעון, על אותו התדר', 'חתונת זהב', MAYA.len, 'media/demo/maya/poster.jpg']].map(([id, h, ev, len, poster]) => `
          <article class="film" data-film="${id}">
            <div class="th" role="button" tabindex="0"><span class="sr-only">ניגון: ${h}, </span><img src="${poster}" alt="" loading="lazy" width="1280" height="720"><span class="pl"><span>${ic('play', 'l')}</span></span><span class="t">${len}</span><span class="ev">${ev}</span></div>
            <div class="tx"><h3 class="film-t">${h}</h3>
              <details class="tr" data-tr="${id}"><summary>תמליל הסרט</summary><div class="tr-body"><p class="small muted">טוען…</p></div></details></div>
          </article>`).join('')}
        </div>
      </div></section>

      <section class="band" style="background:var(--paper)"><div class="wrap">
        <div class="sec-head"><p class="eyebrow">מה נכנס לסרט</p><h2>כל מה שהופך סיפור לסרט</h2></div>
        <div class="feat-grid">
          ${[['doc', 'תסריט אישי', 'אנחנו כותבים את הסיפור מהזיכרונות שלכם, ומחלקים אותו לפרקים לפי תחנות החיים.'], ['mic', 'קריינות', 'קול טבעי שנוצר ב-AI ומספר את הסיפור. הקליטו לנו איך מבטאים שם או כינוי, והקריינות תגיד אותם נכון.'], ['wand', 'שחזור סצנות', 'רגעים שאין להם תמונה, כמו הריקוד הראשון, נבנים מחדש מהסיפור, בסגנון התקופה.'], ['heart', 'ברכות מהמשפחה', 'משפטים או סרטונים קצרים מהילדים והנכדים, שנשזרים בסוף הסרט.'], ['music', 'מוזיקה ועריכה', 'פסקול מקורי שנוצר ב-AI לפי האווירה, ועריכה קולנועית עם תנועת מצלמה ומעברים.'], ['photo', 'גם תמונות ישנות', 'גם תמונה דהויה או מקופלת נכנסת לסרט כחלק מהסיפור: משוחזרת, צבועה ובתנועה.']].map(([i, h, p]) => `<div class="fx"><span class="ic">${ic(i)}</span><div><h3>${h}</h3><p class="muted">${p}</p></div></div>`).join('')}
        </div>
      </div></section>

      <section class="band" id="packages"><div class="wrap">
        <div class="sec-head"><p class="eyebrow">חבילות</p><h2>בוחרים את אורך הסיפור</h2><p>כל החבילות כוללות תסריט אישי, עריכה מקצועית ומסירה דיגיטלית פרטית.</p></div>
        <div class="pk-grid">${pk.map((p) => `
          <div class="card pk ${p.featured ? 'feat' : ''}">
            <div class="row between"><h3 style="font-size:22px">${esc(p.name)}</h3>${p.featured ? '<span class="badge gold">ההמלצה שלנו</span>' : ''}</div>
            <p class="muted">${esc(p.tagline)} · ${esc(p.minutes)}</p>
            <div class="price">${launchPrice(p.price)} <small>${LM.launchOff && LM.launchOff(p.price) ? 'מחיר השקה' : 'מחיר סופי'}</small></div>
            <ul>${p.features.map((f) => `<li>${ic('check', 's')}<span>${esc(f)}</span></li>`).join('')}<li>${ic('clock', 's')}<span>גרסה ראשונה תוך ${C.timeLabel(p.days)}</span></li></ul>
            <a class="btn ${p.featured ? 'gold' : 'ghost'}" href="#start-${p.id}" data-pkg="${p.id}">בחירה בחבילה<span class="sr-only"> ${esc(p.name)}, ${U.money(p.price)}</span></a>
          </div>`).join('')}</div>
        ${waHref() ? `<p class="pk-sample">לא בטוחים? ${waBtn('קודם סצנה לדוגמה, בחינם', 'ghost')}</p>` : ''}
      </div></section>


      <section class="band"><div class="wrap" style="max-width:820px">
        <div class="sec-head"><p class="eyebrow">שאלות נפוצות</p><h2>לפני שמתחילים</h2></div>
        ${C.faq.map(([q, a]) => `<details class="faq"><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')}
      </div></section>

      <section class="band cta-band"><div class="wrap">
        <h2>הסיפור כבר קיים. רק צריך להקרין אותו.</h2>
        <p>מתחילים עכשיו, הכול נשמר תוך כדי, ואחרי אימות הנייד ממשיכים גם ממכשיר אחר.</p>
        <a class="btn gold" href="#start">מתחילים את הסרט ${ic('left', 's')}</a>
      </div></section>
    </main>` + footer() + `<div class="cta-dock" data-dock aria-hidden="true">${waHref() ? waBtn('סצנה לדוגמה מתמונה שלכם, בחינם', 'lg').replace('<a ', '<a tabindex="-1" ') : `<a class="btn lg" href="#start" tabindex="-1">ליצירת הסרט שלכם ${ic('left', 's')}</a>`}</div>`;
    // behaviour
    ui.$$('[data-play]').forEach((b) => { b.addEventListener('click', (e) => { if (b.classList.contains('screen') && ui.$('.screen video').dataset.full) return; playHero(); }); b.addEventListener('keydown', (e) => { if (b.dataset.full || (b.querySelector('video') || {}).dataset?.full) return; if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); b.click(); } }); });
    // films play in place: the card turns into a player; any other playing video pauses
    const playFilm = (card) => {
      const th = card.querySelector('.th'); let v = th.querySelector('video');
      if (!v) {
        const id = card.dataset.film, src = id === 'daphna' ? daphnaSrc() : id === 'maya' ? mayaSrc() : yossiSrc();
        v = document.createElement('video'); v.controls = true; v.playsInline = true; v.preload = 'auto'; v.poster = th.querySelector('img').src; v.src = src;
        th.classList.add('playing'); th.removeAttribute('role'); th.removeAttribute('tabindex'); th.innerHTML = ''; th.appendChild(v); v.setAttribute('aria-label', 'נגן: ' + (card.querySelector('.film-t') || {}).textContent); v.focus();
        v.addEventListener('play', () => ui.$$('video').forEach((o) => { if (o !== v && !o.paused) { if (o.classList.contains('trailer') && !o.dataset.full) o.dataset.hold = '1'; o.pause(); } }));
      }
      v.play().catch(() => {});
    };
    ui.$$('.film .th').forEach((th) => { th.addEventListener('click', () => { if (!th.classList.contains('playing')) playFilm(th.closest('.film')); }); th.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && !th.classList.contains('playing')) { e.preventDefault(); playFilm(th.closest('.film')); } }); });
    trailer(); trailerSubs(); dock();
    // the short clips play in place, with sound; one video at a time
    const playClip = (fig) => {
      const box = fig.querySelector('.clip-v'); let v = box.querySelector('video');
      if (!v) {
        v = document.createElement('video'); v.controls = true; v.playsInline = true; v.preload = 'auto'; v.poster = box.querySelector('img').src; v.src = 'media/promo/' + fig.dataset.clip + '.mp4';
        box.classList.add('playing'); box.removeAttribute('role'); box.removeAttribute('tabindex'); box.innerHTML = ''; box.appendChild(v); v.setAttribute('aria-label', 'נגן: ' + fig.querySelector('figcaption').textContent); v.focus({ preventScroll: true });
        v.addEventListener('play', () => ui.$$('video').forEach((o) => { if (o !== v && !o.paused) { if (o.classList.contains('trailer') && !o.dataset.full) o.dataset.hold = '1'; o.pause(); } }));
      }
      v.play().catch(() => {});
    };
    ui.$$('.clip-v').forEach((b) => { b.addEventListener('click', () => { if (!b.classList.contains('playing')) playClip(b.closest('.clip')); }); b.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && !b.classList.contains('playing')) { e.preventDefault(); playClip(b.closest('.clip')); } }); });
    ui.$$('.ch[data-at]').forEach((b) => b.addEventListener('click', () => playYossi(+b.dataset.at)));
    // text transcript of each film (narration + on-screen titles) for people who can't hear or see the video
    ui.$$('details[data-tr]').forEach((d) => d.addEventListener('toggle', async () => {
      if (!d.open || d.dataset.loaded) return; d.dataset.loaded = '1';
      const box = d.querySelector('.tr-body');
      try {
        const all = await (await fetch('media/demo/transcripts.json')).json(); const list = all[d.dataset.tr] || [];
        // the file keeps one line per subtitle; a line that ends mid-sentence (comma) joins the next one, so the text reads as paragraphs
        const list2 = []; list.forEach((x) => { const prev = list2[list2.length - 1]; if (prev && !x.h && /,\s*$/.test(prev.t)) prev.t = prev.t.trim() + ' ' + String(x.t).trim(); else list2.push({ h: x.h, t: String(x.t || '') }); });
        box.innerHTML = list2.map((x) => (x.h ? `<h4>${esc(x.h)}</h4>` : '') + `<p>${esc(x.t)}</p>`).join('');
      } catch (e) { box.innerHTML = '<p class="small muted">התמליל לא נטען. נסו שוב.</p>'; d.dataset.loaded = ''; }
    }));
    ui.$$('[data-pkg]').forEach((a) => a.addEventListener('click', () => { try { sessionStorage.setItem('lm-pkg', a.dataset.pkg); } catch (e) {} }));
    bindScrollLinks();
    // came from another page through a header link (סרטים, איך זה עובד, חבילות): go to that section and put focus on its heading
    let to = null; try { to = sessionStorage.getItem('lm-scroll'); sessionStorage.removeItem('lm-scroll'); } catch (e) {}
    const sec = to && document.getElementById(to);
    if (sec) setTimeout(() => goSection(sec, false), 80);
  };
  // a section of the home page: scroll to it and move the focus to its heading, so keyboard and screen-reader users land there too
  const goSection = (sec, smooth) => { sec.scrollIntoView({ block: 'start', behavior: smooth ? 'smooth' : 'auto' }); const h = sec.querySelector('h2'); if (h) { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); } };
  // the header links (סרטים, איך זה עובד, חבילות) work from every page, the login page and the personal area included:
  // one listener for the whole document, so a page that forgets to bind them cannot break them
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('[data-scroll]'); if (!a) return;
    const t = document.getElementById(a.dataset.scroll);
    if (t) { e.preventDefault(); goSection(t, true); return; }
    try { sessionStorage.setItem('lm-scroll', a.dataset.scroll); } catch (er) {}
    if (location.hash === '#home' || !location.hash) { e.preventDefault(); LM.client.route(); } // already on #home but another view is showing: show home now
  });
  function bindScrollLinks() {} // kept for the views that call it; the document listener above does the work

  /* ---------- wizard ---------- */
  // four steps, payment last: package + details (with the login code) → story → photos → payment
  const STEPS = [{ id: 'start', label: 'חבילה ופרטים' }, { id: 'story', label: 'הסיפור' }, { id: 'photos', label: 'תמונות וחומרים' }, { id: 'pay', label: 'תשלום' }];
  const S_START = 0, S_STORY = 1, S_PHOTOS = 2, S_PAY = 3;
  const ALL = [S_START, S_PAY], PAID = [S_STORY, S_PHOTOS]; // before payment: package and details, then pay; the story and photos come after payment
  LM.client.STEP = { start: S_START, story: S_STORY, photos: S_PHOTOS, pay: S_PAY, event: S_STORY, style: S_STORY };
  LM.client.STEPS = STEPS;
  const DRAFT_DAYS = 30;
  const W = { o: null, step: 0, created: false, edit: false, sel: new Set(), filter: 'all', qi: {}, open: null, blk: new Set(), err: {}, saveState: '' };
  LM.wz = W;
  const stepList = () => (W.edit ? PAID : ALL);
  const T = () => C.isTribute(W.o);

  const blank = () => ({
    id: 'ord-' + U.id(), code: U.code(), status: 'draft', step: 0, createdAt: U.now(), updatedAt: U.now(),
    event: { type: '', custom: '', date: '', venue: '', unknownDate: false, age: '', memorial: '' }, pkg: '', extras: [], extraMinutes: 0, extraQty: {},
    hero: { name: '', nickname: '', gender: 'm', birthYear: '', deathDate: '', relation: '', traits: [], about: '', remember: '' },
    story: { mode: 'stations', stations: {}, free: '', doc: null }, photos: {},
    style: { mood: '', narration: '', music: 'piano', song: '', humor: 1, elements: ['restore', 'timeline', 'subtitles'], notes: '', avoid: '', ending: '' },
    contact: { name: '', phone: '', email: '', relation: '' }, consents: {},
    requests: {}, outbox: {}, timeline: {}, revisions: {},
  });

  // a logged-in customer's details come from their account: the newest order of theirs, or at least the phone / email they logged in with.
  // Only empty fields are filled; the consent box stays for each order.
  const fromAccount = (o) => {
    const s = LM.auth.session(); if (!s || !s.to || !o || !o.contact) return;
    const last = (S.mine || []).filter((x) => x.id !== o.id && ownedBy(x) && x.contact && x.contact.name).sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))[0];
    const c = o.contact; const p = (last && last.contact) || {};
    const mine = s.to.includes('@') ? { email: s.to } : { phone: s.to.replace(/^(\d{3})(\d{7})$/, '$1-$2') };
    for (const k of ['name', 'phone', 'email']) if (!String(c[k] || '').trim()) c[k] = String(mine[k] || p[k] || '');
  };
  // the code is asked once: a customer logged in with this phone / email continues without a new code (the server checks the same)
  const byLogin = (o) => { const s = LM.auth.session(); return !!(s && s.to && o.contact && (s.to === U.normPhone(o.contact.phone) || s.to === String(o.contact.email || '').trim().toLowerCase())); };

  // the package a card on the home page asked for (read once)
  const takePick = () => { let pk = null; try { pk = sessionStorage.getItem('lm-pkg'); sessionStorage.removeItem('lm-pkg'); } catch (e) {} return C.packages.some((p) => p.id === pk) ? pk : null; };
  // a card picked while an order with another package is already open: ask, and keep everything that was filled either way
  async function askPkg(pk) {
    const o = W.o; if (!o || o.status !== 'draft' || W.edit || o.pkg === pk) return;
    const nw = LM.pkg(pk, S.cfg), cur = LM.pkg(o.pkg, S.cfg); if (!nw) return;
    if (!cur) { o.pkg = pk; o.extras = o.extras.filter((x) => C.extrasFor(o).some((e2) => e2.id === x)); dropProNarr(o); save(); return renderWizard(); }
    // both sides on the same basis: the total with the extras that carry over (the extras that do not fit the new package drop)
    const cp = LM.pricing(o, S.cfg);
    const nx = U.clone(o); nx.pkg = pk; nx.extras = nx.extras.filter((x) => C.extrasFor(nx).some((e2) => e2.id === x));
    const after = LM.pricing(nx, S.cfg); const add = after.total - after.base;
    const ok = await ui.confirm(`לעבור לחבילת ${nw.name}?`, `בהזמנה שכבר התחלתם בחרתם בחבילת ${cur.name}, ${U.money(cp.total)}${cp.extras.length ? ' עם התוספות' : ''}. חבילת ${nw.name} עולה ${U.money(after.base)}${add ? `, והתוספות שבחרתם נשמרות ועולות ${U.money(add)}. הסכום אחרי המעבר: ${U.money(after.total)}. אפשר להוריד אותן בשלב "חבילה ופרטים"` : `. הסכום אחרי המעבר: ${U.money(after.total)}`}. כל מה שמילאתם נשמר.`, `מעבר ל${nw.name} · ${U.money(after.total)}`, false, `להמשיך עם ${cur.name}`);
    if (!ok || W.o !== o) return;
    o.pkg = pk; o.extras = o.extras.filter((x) => C.extrasFor(o).some((e2) => e2.id === x)); dropProNarr(o); W.err = {}; save(); renderWizard();
    ui.toast(`עברתם לחבילת ${nw.name}`);
  }
  LM.client.wizard = (oid, step, edit) => {
    const ex = oid && S.mine.find((o) => o.id === oid);
    if (!oid && !edit && W.o && W.created && !W.edit && W.o.status === 'draft') { // started an order earlier in this visit: carry on with it, not a second blank one
      const pk = takePick(); if (pk && pk !== W.o.pkg) W.askPk = pk; location.replace('#draft-' + W.o.id); return;
    }
    if (oid && W.o && W.o.id === oid && !edit && !W.edit) { if (step != null) W.step = step; }
    else if (oid) {
      if (!ex) { if (!S.mineLoaded) { app().innerHTML = `<div class="loading"><div class="spin dark"></div><p>טוענים את ההזמנה…</p></div>`; return; } location.hash = '#my'; return; }
      if (ex.status !== 'draft' && !edit) { location.hash = '#track-' + oid; return; }
      if (edit && !ownedBy(ex)) { location.hash = '#track-' + oid; return; }
      if (edit && (ex.status === 'draft' || !ex.payment || ex.payment.status !== 'paid')) { location.hash = ex.status === 'draft' ? '#draft-' + oid : '#track-' + oid; return; }
      W.o = U.merge(blank(), U.clone(ex)); W.created = true; W.blk = new Set();
      W.step = edit ? (PAID.includes(step) ? step : S_STORY) : verified(W.o) && +ex.step > 0 ? S_PAY : S_START; // an older draft left on the story or photos goes on to payment
    } else if (!W.o || W.created || W.o.status !== 'draft' || W.edit) {
      W.o = blank(); W.created = false; W.step = 0; W.blk = new Set(); const pk = takePick(); if (pk) W.o.pkg = pk;
    } else if (!oid) { const pk = takePick(); if (pk) W.o.pkg = pk; } // back from the home page: keep what was typed, take a newly picked package
    if (!oid && !W.created) fromAccount(W.o); // again once the account's orders have loaded
    W.edit = !!edit; W.sel.clear(); W.err = {};
    renderWizard();
    if (W.askPk) { const k = W.askPk; W.askPk = null; if (oid && W.o && W.o.id === oid) setTimeout(() => askPkg(k), 0); }
  };
  LM.client.syncWizard = () => {
    if (!W.o || !W.created) return;
    const ex = S.mine.find((o) => o.id === W.o.id); if (!ex) return;
    const before = Object.keys(W.o.photos || {}).length;
    W.o.photos = U.merge(ex.photos || {}, W.o.photos || {});
    W.o.status = ex.status; W.o.requests = ex.requests;
    if (Object.keys(W.o.photos).length !== before && STEPS[W.step].id === 'photos') ui.schedule(renderWizard);
  };

  function save(fields, immediate) {
    W.saveState = 'saving'; paintSave();
    clearTimeout(W._t);
    const run = async () => {
      try {
        if (!W.created) { await LM.data.createOrder(U.clone(W.o)); W.created = true; try { history.replaceState(null, '', '#draft-' + W.o.id); } catch (e) {} }
        else { const p = {}; (fields || ['event', 'pkg', 'extras', 'extraMinutes', 'extraQty', 'hero', 'story', 'style', 'contact', 'consents', 'step']).forEach((k) => (p[k] = U.clone(W.o[k]))); if (W.edit) { p.clientUpdatedAt = U.now(); delete p.step; delete p.pkg; delete p.extras; delete p.extraMinutes; delete p.extraQty; } await LM.data.patch(LM.data.uid, W.o.id, p); }
        W.saveState = 'ok';
      } catch (e) { console.error(e); W.saveState = 'err'; if (e && e.code === 'invalid_argument' && !LM.data.canWrite) ui.toast('אין הרשאת כתיבה בקישור הזה', 'err'); }
      paintSave();
    };
    if (immediate) { W._pending = null; return run(); }
    W._pending = run;
    W._t = setTimeout(() => { W._pending = null; run(); }, 700);
  }
  const flush = () => { if (W._pending) { clearTimeout(W._t); const r = W._pending; W._pending = null; return r(); } return Promise.resolve(); };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
  window.addEventListener('pagehide', flush);
  window.addEventListener('hashchange', flush);
  function paintSave() {
    const el = document.getElementById('wzSave'); if (!el) return;
    el.className = 'wz-save ' + (W.saveState === 'ok' ? 'ok' : '');
    el.innerHTML = W.saveState === 'saving' ? '<span class="spin dark" style="width:14px;height:14px"></span> שומר…' : W.saveState === 'ok' ? ic('check', 's') + ' נשמר' : W.saveState === 'err' ? 'השמירה נכשלה, ננסה שוב' : (W.created ? ic('check', 's') + ' נשמר' : 'שמירה אוטומטית');
  }
  // live price: package + extras; after payment, the amount that was paid
  function priceInner() {
    const o = W.o; const pk = LM.pkg(o.pkg, S.cfg);
    if (W.edit && o.payment) return `<span class="wp-l">שולם</span><b>${U.money(o.payment.amount)}</b>`;
    if (!pk) return '<span class="wp-l">בחרו חבילה כדי לראות מחיר</span>';
    const pr = LM.pricing(o, S.cfg);
    return `<span class="wp-l">${esc(pk.name)}${pr.extras.length ? ` + ${pr.extras.length === 1 ? 'תוספת אחת' : pr.extras.length + ' תוספות'}` : ''}</span><b><span class="sr-only">סך הכול: </span>${launchPrice(pr.total)}</b>`;
  }
  const paintPrice = () => { const el = document.getElementById('wzPrice'); if (el) el.innerHTML = priceInner(); const pb = document.querySelector('[data-paybar]'); if (pb && !pb.disabled) pb.innerHTML = `לתשלום · ${U.money(payTotal(W.o))}`; };

  // a way out on every step: home (what's filled in is kept) and the helper, in the page flow so they never cover a field
  function toolsRow() {
    const home = W.edit ? '' : `<a class="wz-home" href="#home">${ic('right', 's')} לדף הבית</a>`;
    const help = LM.help ? `<button type="button" class="wz-helpchip" data-help aria-haspopup="dialog" aria-label="צריכים עזרה? שאלות נפוצות והודעה אלינו"><img src="media/brand/helper-face.webp" alt="" width="28" height="28"> צריכים עזרה?</button>` : '';
    return home || help ? `<div class="wz-tools">${home}${help}</div>` : '';
  }
  function renderWizard() {
    if (!stepList().includes(W.step)) W.step = W.edit ? S_STORY : S_START; // the story and photos are only after payment
    const o = W.o, st = STEPS[W.step];
    const steps = stepList();
    const pos = steps.indexOf(W.step);
    const pct = ((pos + 1) / steps.length) * 100;
    const last = pos === steps.length - 1;
    const locked = (i) => !W.edit && i > 0 && !(W.created && verified(o));
    app().innerHTML = `
    <div class="wz">
      <header class="wz-top"><div class="wrap">
        <a href="${W.edit ? '#track-' + esc(o.id) : '#home'}" >${W.edit ? `<span class="row small" style="text-decoration:none">${ic('right', 's')} חזרה להזמנה</span>` : '<img src="media/brand/logo.png" alt="LifeMovie · יציאה לדף הבית">'}</a>
        <span class="wz-stepno">שלב ${pos + 1} מתוך ${steps.length} · ${st.label}</span>
        <span id="wzSave" class="wz-save"></span>
      </div>
      <div class="prog"><i style="width:${pct}%"></i></div>
      <div class="wrap"><nav class="wz-steps" aria-label="שלבי ההזמנה">${steps.map((i, k) => `<button type="button" data-go="${i}" ${i === W.step ? 'aria-current="step"' : ''} class="${i === W.step ? 'on' : stepDone(i) ? 'done' : ''}" ${locked(i) ? 'disabled' : ''}>${stepDone(i) && i !== W.step ? '✓ ' : ''}${k + 1}. ${STEPS[i].label}</button>`).join('')}</nav></div></header>
      <main class="wz-body" id="wzBody" data-clarity-mask="true"><h1 class="sr-only">הזמנת סרט · שלב ${pos + 1} מתוך ${steps.length}: ${st.label}</h1>${toolsRow()}${body(st.id)}</main>
      <div class="wz-bar" role="region" aria-label="מחיר וניווט בין השלבים"><div class="in-bar">
        <div class="wz-price" id="wzPrice">${priceInner()}</div>
        ${pos > 0 ? `<button class="btn ghost prev" data-prev aria-label="הקודם">${ic('right', 's')}<span class="hide-xs"> הקודם</span></button>` : ''}
        ${st.id === 'story' || st.id === 'photos' ? '<button class="btn ghost later" data-later>אמשיך אחר כך</button>' : ''}
        ${st.id === 'pay' ? `<button class="btn gold next" data-paybar ${!LM.pkg(o.pkg, S.cfg) ? 'disabled' : ''}>לתשלום · ${U.money(payTotal(o))}</button>` : `<button class="btn next" data-next>${W.edit && last ? (o.materialsSubmittedAt ? 'שמירה וחזרה להזמנה' : 'שליחה לסטודיו') : nextLabel(st.id)} ${ic('left', 's')}</button>`}
      </div></div>
      ${LM.help ? LM.help.launcher() : ''}
    </div>`;
    paintSave(); bindWizard(st.id);
    if (!W.edit && LM.track && LM.track.step) LM.track.step(st.id); // which step, for the drop-off funnel (only with consent)
    window.scrollTo({ top: 0 });
    ui.centerTab(document.querySelector('.wz-steps .on'));
  }
  const nextLabel = (id) => (id === 'start' ? (verified(W.o) ? 'המשך לתשלום' : W.otp ? 'אימות והמשך' : 'שליחת קוד ושמירה') : { story: 'המשך לתמונות', photos: 'המשך לתשלום' }[id] || 'המשך');
  const verified = (o) => { const v = o.contact && o.contact.verified; return !!(v && (v.to === U.normPhone(o.contact.phone) || (v.to === String(o.contact.email || '').trim().toLowerCase() && o.contact.email))); };
  const eventOk = (o) => !!o.event.type && (o.event.type !== 'other' || !!(o.event.custom || '').trim());
  const heroOk = (o) => (o.hero.gender === 'p' ? Array.isArray(o.hero.people) && o.hero.people.length >= 2 && o.hero.people.every((x) => (x.name || '').trim()) : !!(o.hero.name || '').trim());
  // the music part is done once the music is picked; with a song, once its style, voice and mood are picked
  const musicOk = (o) => (LM.flow.hasSong(o) ? !!(o.style.songGenre && (o.style.songGenre !== 'other' || String(o.style.songGenreOther || '').trim()) && o.style.songVoice && o.style.songMood) : !!o.style.music);
  const storyOk = (o) => LM.completeness(o).items.find((x) => x.id === 'story').ok;
  // the order's consent boxes (legal/consents, version LM.client.LEGAL_VER): none ticked in advance, each saved with its time and text version
  const CONSENTS = [
    ['terms_age', true, () => `קראתי ואני מסכים/ה ל<a href="#terms" target="_blank" rel="noopener">תקנון<span class="sr-only"> (נפתח בלשונית חדשה)</span></a> ול<a href="#privacy" target="_blank" rel="noopener">מדיניות הפרטיות<span class="sr-only"> (נפתח בלשונית חדשה)</span></a>. אני בן/בת 18 ומעלה, וההזמנה מיועדת לשימוש אישי ומשפחתי.`],
    ['third_parties', true, () => `יש לי רשות להעלות את התמונות והמידע על האנשים שבסרט, כולל קטינים, כמפורט ב<a href="#declaration" target="_blank" rel="noopener">הצהרת המזמין<span class="sr-only"> (נפתח בלשונית חדשה)</span></a>. ידוע לי שהתמונות ופרטים מהסיפור עוברים עיבוד בכלי בינה מלאכותית של ספקים, גם מחוץ לישראל.`],
    ['sensitive', true, () => 'הסיפור שאמסור עשוי לכלול מידע רגיש, כמו בריאות, מחלה, מוצא או דת, ואני מסכים/ה שישמש רק להפקת הסרט.'],
    ['marketing', false, () => 'אני מסכים/ה לקבל מ-LifeMovie הצעות ועדכונים שיווקיים במייל וב-SMS. אפשר להסיר את ההסכמה בכל עת. <span class="muted">(לא חובה)</span>'],
  ];
  const consented = (o, k) => !!(o.consents && o.consents[k] && o.consents[k].v === true);
  const consentsOk = (o) => CONSENTS.every(([k, req]) => !req || consented(o, k));
  const consentBoxes = (o) => `<div class="wz-sec consents" role="group" aria-label="אישורים">${CONSENTS.map(([k, req, t]) => `<label class="check"><input type="checkbox" data-consent="${k}" ${req ? 'aria-required="true"' : ''} ${consented(o, k) ? 'checked' : ''} ${req && W.err.consent && !consented(o, k) ? 'aria-invalid="true"' : ''}><span>${t()}${req && W.err.consent && !consented(o, k) ? ' <b role="alert" style="color:var(--bad)">· נדרש אישור</b>' : ''}</span></label>`).join('')}
      <p class="small muted">החומרים שתעלו נמחקים אוטומטית ${S.cfg.retentionDays || 30} יום אחרי מסירת הסרט, וטיוטה שלא שולמה נמחקת ${DRAFT_DAYS} יום אחרי השינוי האחרון. עדכונים על ההזמנה יופיעו באזור האישי שלך, וההודעה שהסרט מוכן תישלח ב-SMS, גם בלי הסכמה לדיוור.</p></div>`;
  const setConsent = (o, k, v) => { o.consents = { ...(o.consents || {}), [k]: { v: !!v, at: U.now(), ver: LM.client.LEGAL_VER } }; };
  LM.client.consented = consented; LM.client.setConsent = setConsent;
  // a living hero: knows about the film, or it is a surprise (the customer's declaration, section 5)
  const awareOk = (o) => C.isTribute(o) || ['knows', 'surprise'].includes(o.hero.aware);
  function stepDone(i) {
    const o = W.o; const id = STEPS[i].id;
    if (id === 'start') return !!(o.pkg && o.contact.name && o.contact.phone && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(o.contact.email || '').trim()) && consentsOk(o) && verified(o));
    if (id === 'story') return eventOk(o) && heroOk(o) && awareOk(o) && storyOk(o) && !!o.style.mood;
    if (id === 'photos') return U.vals(o.photos).length > 0;
    if (id === 'pay') return !!(o.payment && o.payment.status === 'paid');
    return false;
  }

  const g = (t) => U.g(W.o.hero, t);
  const heroName = () => { const H = W.o.hero; if (H.gender === 'p') return H.nickname || joinHe(heroes().map((x) => (x.name || '').split(' ')[0]).filter(Boolean)) || 'הם'; return H.nickname || H.name.split(' ')[0] || g('{הוא|היא}'); };
  const isAnniv = () => W.o.event.type === 'anniversary';

  // counted extras (minutes 0–10, dreams): a − / + counter instead of a checkbox
  const qtyRow = (e, unit) => { const n = C.qtyOf(W.o, e.id), k = 'xq-' + e.id; return `<div class="check xtra xqty" role="group" aria-labelledby="${k}-l"><span class="grow"><b id="${k}-l">${esc(e.label)}</b><span class="small muted">${esc(e.desc)} · ${U.money(unit)} ${esc(e.unit)}</span></span>
    <span class="qty"><button type="button" class="qb" data-qstep="${e.id}:-1" aria-label="${esc(e.label)}: פחות אחד" ${n <= 0 ? 'disabled' : ''}>−</button><output id="${k}-n" aria-live="polite" aria-label="${esc(e.label)}">${n}</output><button type="button" class="qb" data-qstep="${e.id}:1" aria-label="${esc(e.label)}: עוד אחד" ${n >= e.max ? 'disabled' : ''}>+</button></span>
    <span class="xp" id="${k}-p">${n ? '+' + U.money(unit * n) : ''}</span></div>`; };
  const setQty = (id, n) => {
    const o = W.o; const e = C.extras.find((x) => x.id === id); n = Math.max(0, Math.min(e.max, n));
    o.extraQty = { ...(o.extraQty || {}), [id]: n }; if (id === 'minute') o.extraMinutes = n;
    o.extras = n ? [...new Set([...o.extras, id])] : o.extras.filter((x) => x !== id);
    const unit = LM.extraUnit(e, o, S.cfg), k = 'xq-' + id;
    const out = document.getElementById(k + '-n'); if (out) out.textContent = n;
    const pe = document.getElementById(k + '-p'); if (pe) pe.textContent = n ? '+' + U.money(unit * n) : '';
    document.querySelectorAll(`[data-qstep^="${id}:"]`).forEach((b) => { b.disabled = +b.dataset.qstep.split(':')[1] < 0 ? n <= 0 : n >= e.max; });
    save(); paintPrice();
  };

  /* --- step 1: package, extras, details, login code --- */
  function startStep() {
    const o = W.o;
    if (W.otp) return `<h2>הזינו את הקוד</h2><p class="sub">הקוד שומר את ההזמנה בחשבון שלכם, כדי שתוכלו להמשיך מכל מכשיר.</p>${LM.auth.box({ ...W.otp, alt: W.otp.channel === 'email' && U.isMobile(o.contact.phone) })}`;
    const ex = C.extrasFor(o);
    return `<h2>חבילה ופרטים</h2><p class="sub">בוחרים חבילה ומשאירים פרטים. אחרי אימות הנייד משלמים, ומיד אחרי התשלום ממלאים את הסיפור ומעלים תמונות.</p>
      ${waHref() ? `<p class="notice smp-note">${ic('chat', 's')}<span>רוצים לראות קודם? <a href="${esc(waHref())}" target="_blank" rel="noopener" data-sample>שלחו תמונה אחת בוואטסאפ<span class="sr-only"> (נפתח בוואטסאפ)</span></a>, ותקבלו סצנה לדוגמה בחינם. גם לשאלה על תאריך קרוב אפשר לכתוב שם.</span></p>` : ''}
      <h3 class="st-title wz-sec">איזו חבילה מתאימה?</h3>
      <p class="pk-what">${ic('film', 's')}<span>כל חבילה היא סרט אמיתי עם עלילה ופרקים, לא מצגת תמונות. החבילות שונות באורך הסרט ובמספר הסצנות.</span></p>
      <div class="pk-pick" role="group" aria-label="חבילות" data-clarity-unmask="true">${C.packages.map((p0) => { const p = LM.pkg(p0.id, S.cfg); return `<button type="button" class="card-pick" data-pk="${p.id}" aria-pressed="${o.pkg === p.id}">
        <div class="top-row"><div><b style="font-size:19px">${esc(p.name)}</b> ${p.featured ? '<span class="badge gold">ההמלצה שלנו</span>' : ''}<div class="muted small"><span class="tg">${esc(p.tagline)} · </span>${esc(p.minutes)}</div></div><span class="price">${launchPrice(p.price)}</span></div>
        <ul>${p.features.map((f) => `<li>${esc(f)}</li>`).join('')}<li>גרסה ראשונה תוך ${C.timeLabel(p.days)}</li></ul></button>`; }).join('')}</div>
      ${W.err.pkg ? '<p class="err-msg" role="alert">בחרו חבילה כדי להמשיך</p>' : ''}
      <p class="small muted" style="margin-top:8px">המחירים סופיים, בלי עלויות נסתרות. תוספות רק אם תבחרו בהן.</p>
      ${o.pkg ? `<div class="wz-sec"><h3 class="st-title">תוספות <span class="muted">(לא חובה)</span></h3><div class="xtras" data-clarity-unmask="true">${ex.map((e) => { const pr = LM.extraUnit(e, o, S.cfg); if (e.max) return qtyRow(e, pr); return `<label class="check xtra"><input type="checkbox" data-extra="${e.id}" ${o.extras.includes(e.id) ? 'checked' : ''}><span class="grow"><b>${esc(e.label)}</b><span class="small muted">${esc(e.desc)}</span></span><span class="xp">+${U.money(pr)}</span></label>`; }).join('')}</div>
</div>` : ''}
      <h3 class="st-title wz-sec">לאן לשלוח עדכונים?</h3><p class="small muted">רק כשיש משהו חשוב, וגם הסרט עצמו.</p>
      <div class="grid2 contact-grid">
        <div><label class="f" for="cName">שם מלא</label><input class="in ${W.err.cname ? 'err' : ''}" id="cName" aria-required="true" data-bind="contact.name" value="${esc(o.contact.name)}" autocomplete="name">${W.err.cname ? '<p class="err-msg" role="alert">נשמח לשם שלך</p>' : ''}</div>
        <div><label class="f" for="cPhone">טלפון נייד</label><input class="in ltr ${W.err.phone ? 'err' : ''}" id="cPhone" aria-required="true" type="tel" inputmode="tel" data-bind="contact.phone" value="${esc(o.contact.phone)}" placeholder="050-0000000" autocomplete="tel">${W.err.phone ? '<p class="err-msg" role="alert">מספר נייד ישראלי, לדוגמה 050-1234567</p>' : ''}</div>
        <div><label class="f" for="cMail">אימייל</label><input class="in ltr ${W.err.email ? 'err' : ''}" id="cMail" type="email" data-bind="contact.email" value="${esc(o.contact.email)}" placeholder="name@example.com" autocomplete="email" required aria-required="true" aria-describedby="cMailHelp">${W.err.email ? `<p class="err-msg" role="alert">${String(o.contact.email || '').trim() ? 'כתובת אימייל לא תקינה' : 'צריך אימייל כדי לשלוח לכם את הקבלה'}</p>` : ''}<p class="f-help" id="cMailHelp">הקבלה על התשלום תישלח למייל הזה. כדאי לבדוק שהכתובת נכונה.</p></div>
        <p class="small muted">${ic('bell', 's')} העדכונים על ההזמנה יופיעו באזור האישי. כשהסרט מוכן נשלח גם SMS לנייד הזה.</p>
      </div>
      ${consentBoxes(o)}
      ${verified(o) || byLogin(o) ? '' : `<p class="notice wz-sec">${ic('lock', 's')}<span>בלחיצה על "שליחת קוד ושמירה" נשלח קוד לטלפון. בשלב הזה אין חיוב. הקוד פותח לכם חשבון, וההזמנה נשמרת בו.</span></p>`}`;
  }

  /* --- step 2: one form, four collapsible parts --- */
  function storyStep() {
    const o = W.o;
    const bs = [
      { id: 'event', icon: 'cal', label: 'האירוע', done: eventOk(o), html: eventBlock },
      { id: 'hero', icon: 'user', label: isAnniv() ? 'בני הזוג' : o.hero.gender === 'p' ? 'גיבורי הסרט' : 'גיבור הסרט', done: heroOk(o) && awareOk(o), html: heroStep },
      { id: 'tale', icon: 'doc', label: 'השאלות והסיפור', done: storyOk(o), html: taleBlock },
      { id: 'music', icon: 'music', label: LM.flow.hasSong(o) ? 'השיר האישי' : 'המוזיקה', done: musicOk(o), html: musicBlock },
      { id: 'style', icon: 'star', label: 'סגנון', done: !!o.style.mood, html: styleBlock },
    ];
    if (!W.blk.size) { const f = bs.find((b) => !b.done); W.blk.add(f ? f.id : 'event'); }
    return `<h2>הסיפור</h2><p class="sub">חמישה חלקים קצרים. ממלאים בכל סדר, והכול נשמר אוטומטית.</p>
      <div class="wz-sec blocks">${bs.map((b) => { const open = W.blk.has(b.id); return `<section class="blk ${open ? 'open' : ''}">
        <h3 class="blk-h"><button type="button" data-blk="${b.id}" aria-expanded="${open}" ${open ? `aria-controls="bb-${b.id}"` : ''}><span class="ic">${ic(b.icon)}</span><b>${b.label}</b><span class="st-state ${b.done ? 'badge ok' : 'muted'}">${b.done ? '✓ הושלם' : 'עוד לא הושלם'}</span>${ic(open ? 'up' : 'down', 's')}</button></h3>
        ${open ? `<div class="blk-body" id="bb-${b.id}">${b.html()}</div>` : ''}</section>`; }).join('')}</div>
      <p class="wz-sec notice">${ic('clock', 's')}<span>לא חייבים להשלים הכול עכשיו. אפשר לשמור ולהמשיך אחר כך מדף ההזמנה. הסטודיו מתחיל לעבוד אחרי שתלחצו "שליחה לסטודיו" בשלב התמונות.</span></p>`;
  }
  function eventBlock() {
    const o = W.o, E = o.event, tr = E.type === 'tribute';
    return `<p class="f-help" style="margin:0 0 10px">זה עוזר לנו לבנות את הטון, השאלות והסיום הנכונים.</p>
      <div class="ev-grid" role="group" aria-label="סוג האירוע">${C.events.map((e) => `<button type="button" class="card-pick" data-ev="${e.id}" aria-pressed="${E.type === e.id}"><b>${e.label}</b><span>${e.hint}</span></button>`).join('')}</div>
      ${W.err.event ? '<p class="err-msg" role="alert">בחרו סוג אירוע כדי להמשיך</p>' : ''}
      <div class="wz-sec ${E.type === 'other' ? '' : 'hide'}" id="evOther"><label class="f" for="evCustom">איזה אירוע?</label><input class="in ${W.err.custom ? 'err' : ''}" id="evCustom" data-bind="event.custom" value="${esc(E.custom)}" placeholder="לדוגמה: חנוכת בית, סיום שירות">${W.err.custom ? '<p class="err-msg" role="alert">כתבו במילה או שתיים מה האירוע</p>' : ''}</div>
      ${tr ? `<div class="wz-sec"><label class="f">מועד האזכרה <span class="muted">(לא חובה)</span></label><div class="seg seg-sm">${C.memorial.map(([v, l]) => `<button type="button" data-mem="${v}" aria-pressed="${E.memorial === v}">${l}</button>`).join('')}</div></div>` : ''}
      <div class="wz-sec grid2">
        <div><label class="f" for="evDate">${tr ? 'תאריך' : 'תאריך האירוע'} ${tr ? '<span class="muted">(לא חובה)</span>' : ''}</label><input class="in" type="date" id="evDate" data-bind="event.date" value="${esc(E.date)}" min="${U.todayStr()}" ${E.unknownDate ? 'disabled' : ''}>
        ${tr ? '' : `<label class="check" style="margin-top:8px"><input type="checkbox" data-bind="event.unknownDate" ${E.unknownDate ? 'checked' : ''}> עוד לא נקבע</label>`}</div>
        <div><label class="f" for="evVenue">איפה? <span class="muted">(לא חובה)</span></label><input class="in" id="evVenue" data-bind="event.venue" value="${esc(E.venue)}" placeholder="${tr ? 'בבית המשפחה, באולם' : 'אולם, בית, מסעדה'}"></div>
        ${E.type === 'birthday' ? `<div><label class="f" for="evAge">בן או בת כמה? <span class="muted">(לא חובה)</span></label><input class="in" id="evAge" inputmode="numeric" maxlength="3" data-bind="event.age" value="${esc(E.age || '')}" placeholder="לדוגמה: 60" aria-describedby="evAgeHelp"><p class="f-help" id="evAgeHelp">כדי שנתאים את השאלות והתמונות לגיל.</p></div>` : ''}
      </div>`;
  }
  function heroStep() {
    const o = W.o, H = o.hero, P = H.gender === 'p', tr = T(), an = isAnniv();
    const ppl = P ? heroes() : [];
    const who = an ? 'בן/בת הזוג' : 'גיבור/ת';
    const person = (x, i) => `
        <div class="hero-person"><span class="hp-ph ${x.photo ? 'has' : ''}" data-for="hpIn" data-hpfor="${i}" role="button" tabindex="0" aria-label="${x.photo ? 'החלפת התמונה' : 'הוספת תמונה'} של ${who} ${i + 1}">${x.photo ? ui.img(x.photo.url, '') : `${ic('photo', 's')}<span>תמונה</span>`}</span><div class="hp-main"><div class="hp-h"><h4>${who} ${i + 1}</h4>${i >= 2 ? `<button type="button" class="link" data-rmhero="${i}">${ic('x', 's')} הסרה</button>` : ''}</div><div class="grid2">
          <div>${lab('p' + (i + 1) + 'Name', 'שם מלא', 'p' + i, 'להקליט איך מבטאים את השם')}<input class="in ${W.err['pp' + i] ? 'err' : ''}" id="p${i + 1}Name" aria-required="true" data-bind="hero.people.${i}.name" value="${esc(x.name || '')}" placeholder="שם מלא" autocomplete="off">${W.err['pp' + i] ? '<p class="err-msg" role="alert">נשמח לדעת את השם</p>' : ''}</div>
          <div><label class="f" for="p${i + 1}Nick">איך קוראים לו/לה במשפחה?</label><input class="in" id="p${i + 1}Nick" data-bind="hero.people.${i}.nickname" value="${esc(x.nickname || '')}" placeholder="כינוי במשפחה"></div>
          <div><label class="f" for="p${i + 1}Year">שנת לידה <span class="muted">(בערך)</span></label><input class="in" id="p${i + 1}Year" inputmode="numeric" maxlength="4" data-bind="hero.people.${i}.birthYear" value="${esc(x.birthYear || '')}" placeholder="שנת לידה"></div>
        </div></div></div>`;
    const ph = { m: ['לדוגמה: יוסף כהן', 'סבא יוסי, אבא, יוסי'], f: ['לדוגמה: דבורה כץ', 'סבתא דבי, אמא, דבי'] }[H.gender] || ['', ''];
    return `
      <div class="stack" style="margin:0">
        <div><label class="f">${tr ? 'הסרט הוא לזכר' : 'הסרט הוא על'}</label><div class="seg seg-sm" role="group">${[['m', 'הוא'], ['f', 'היא'], ['p', 'הם']].map(([v, l]) => `<button type="button" data-gender="${v}" aria-pressed="${H.gender === v}">${l}</button>`).join('')}</div></div>
        ${P ? '<input type="file" id="hpIn" class="sr" tabindex="-1" aria-label="תמונה של גיבור הסרט" accept="image/*">' + ppl.map(person).join('') + (ppl.length < 8 && !an ? `<button type="button" class="add-hero" data-addhero>${ic('plus', 's')} הוספת גיבור/ה</button>` : '') + (an ? '' : `<div class="bond"><label class="f" for="hBond">מה הקשר ביניהם?</label><input class="in sm" id="hBond" data-bind="hero.bond" value="${esc(H.bond || '')}" placeholder="לדוגמה: אחים, חברים, הורים וילדים" maxlength="80"></div>`) : `<div class="grid2">
          <div>${lab('hName', 'שם מלא', 'hero', 'להקליט איך מבטאים את השם והכינוי')}<input class="in ${W.err.name ? 'err' : ''}" id="hName" aria-required="true" data-bind="hero.name" value="${esc(H.name)}" placeholder="${ph[0]}" autocomplete="off">${W.err.name ? '<p class="err-msg" role="alert">נשמח לדעת את שם גיבור הסרט</p>' : ''}</div>
          <div><label class="f" for="hNick">איך ${tr ? g('{קראו לו|קראו לה}') : 'קוראים ' + g('{לו|לה}')} במשפחה?</label><input class="in" id="hNick" data-bind="hero.nickname" value="${esc(H.nickname)}" placeholder="${ph[1]}"></div>
          <div><label class="f" for="hYear">שנת לידה <span class="muted">(בערך זה בסדר)</span></label><input class="in" id="hYear" inputmode="numeric" maxlength="4" data-bind="hero.birthYear" value="${esc(H.birthYear)}" placeholder="1946"></div>
          ${tr ? `<div><label class="f" for="hDeath">תאריך פטירה <span class="muted">(לא חובה)</span></label><input class="in" type="date" id="hDeath" data-bind="hero.deathDate" value="${esc(H.deathDate || '')}" max="${U.todayStr()}"></div>` : ''}
        </div>`}
        ${tr ? '' : `<fieldset class="aware ${W.err.aware ? 'err' : ''}"><legend class="f">${g('{הוא יודע|היא יודעת|הם יודעים}')} על הסרט?</legend>
          <label class="check"><input type="radio" name="heroAware" value="knows" ${H.aware === 'knows' ? 'checked' : ''}><span>${g('{הוא יודע על הסרט והסכים לו|היא יודעת על הסרט והסכימה לו|הם יודעים על הסרט והסכימו לו}')}</span></label>
          <label class="check"><input type="radio" name="heroAware" value="surprise" ${H.aware === 'surprise' ? 'checked' : ''}><span>הסרט הוא הפתעה. אספר על הסרט עם המסירה, ו${g('{אגיד לו שהוא יכול|אגיד לה שהיא יכולה|אגיד להם שהם יכולים}')} לבקש מ-LifeMovie להסיר את הסרט ולמחוק את החומרים בלי עלות.</span></label>
          ${W.err.aware ? '<p class="err-msg" role="alert">בחרו אחת מהשתיים</p>' : ''}</fieldset>`}
        <div><label class="f">${tr ? g('{איך הוא היה|איך היא הייתה|איך הם היו}') : g('{איך הוא|איך היא|איך הם}')} בשלוש מילים? <span class="muted">(עד 4)</span></label><div class="chips">${C.traits.map((t) => `<button type="button" class="chip" data-trait="${esc(t)}" aria-pressed="${H.traits.includes(t)}">${esc(t)}</button>`).join('')}</div></div>
        ${tr ? `<div><label class="f" for="hRemember">מה תרצו שיזכרו ${g('{ממנו|ממנה|מהם}')}? <span class="muted">(לא חובה)</span></label><textarea class="in" id="hRemember" data-bind="hero.remember" rows="3" placeholder="משפט, ערך, רגע">${esc(H.remember || '')}</textarea></div>`
        : `<div><label class="f" for="hAbout">משפט אחד ${g('{שמתאר אותו|שמתאר אותה|שמתאר אותם}')} <span class="muted">(לא חובה)</span></label><input class="in" id="hAbout" data-bind="hero.about" value="${esc(H.about)}" placeholder="${g('{הוא האיש שתמיד יש לו|היא האישה שתמיד יש לה|הם הזוג שתמיד יש אצלם}')} קפה ובדיחה מוכנה"></div>`}
      </div>`;
  }
  function heroes() {
    const H = W.o.hero;
    if (!Array.isArray(H.people)) H.people = [H.p1, H.p2].filter(Boolean);
    while (H.people.length < 2) H.people.push({ name: '', nickname: '', birthYear: '' });
    return H.people;
  }
  const joinHe = (xs) => (xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' ו' + xs[xs.length - 1]);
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
  function taleBlock() {
    const o = W.o, s = o.story, tr = T();
    const P = o.hero.gender === 'p' && !isAnniv(), ppl = P ? heroes() : [];
    const secs = C.storyFor(o, true);
    const qOf = (st) => { const i = W.qi[st.id] || 0; return st.qs[i % st.qs.length]; };
    const per = P ? `<div><h4 class="st-title">קצת על כל אחד</h4><p class="f-help" style="margin:0 0 8px">כמה משפטים: מאיפה, במה עסק/ה, מה מיוחד בו/בה.</p>${ppl.map((x, i) => `<div class="per-hero"><label class="f" for="sp${i}">${esc((x.nickname || x.name || 'גיבור/ת ' + (i + 1)).trim())}</label><textarea class="in" id="sp${i}" data-bind="story.people.${i}" rows="2" placeholder="כמה מילים עליו/עליה">${esc((s.people || {})[i] || '')}</textarea></div>`).join('')}<h4 class="st-title" style="margin-top:16px">הסיפור המשותף</h4></div>` : '';
    const ideas = tr ? g('רעיונות: איפה {נולד|נולדה|הם נולדו}? מה {עשה|עשתה|הם עשו} רוב השנים? איזה רגע {איתו|איתה|איתם} תמיד תזכרו? מה היה הכי חשוב {לו|לה|להם}?')
      : g('רעיונות: איפה {נולד|נולדה|הם נפגשו}? {איך הכיר את בן או בת הזוג|איך הכירה את בן או בת הזוג|מה עשו יחד לאורך השנים}? {מה עשה רוב השנים|מה עשתה רוב השנים|אילו רגעים משותפים הכי זכורים}? איזה סיפור מצחיק מספרים {עליו|עליה|עליהם}? מה הכי חשוב {לו|לה|להם}?');
    return `<div class="f-row" style="margin:0 0 10px"><p class="f-help" style="margin:0">${tr ? 'כתבו בקצב שלכם. אין צורך לכתוב יפה.' : 'אין צורך לכתוב יפה. כתבו כמו שהייתם מספרים לחבר.'}</p>${mic('story', 'להקליט משהו שקשה להסביר בכתב')}</div>${per}
    <div class="seg" role="group" aria-label="איך תרצו לספר את הסיפור?">${[['stations', 'לפי נושאים'], ['free', 'הכול בתיבה אחת'], ['doc', 'העלאת מסמך']].map(([v, l]) => `<button type="button" data-mode="${v}" aria-pressed="${s.mode === v}">${l}</button>`).join('')}</div>
    ${s.mode === 'stations' ? `<div class="wz-sec">${secs.map((st) => { const t = s.stations[st.id] || ''; const open = W.open === st.id; return `
      <div class="station"><button type="button" data-open="${st.id}" aria-expanded="${open}"><span class="ic">${ic(st.icon)}</span><b>${esc(st.label)}</b><span class="st-state ${t.trim().length > 20 ? 'badge ok' : 'muted'}">${t.trim().length > 20 ? '✓ נכתב' : 'לא חובה'}</span>${ic(open ? 'up' : 'down', 's')}</button>
      ${open ? `<div class="st-body"><div class="qbox">${ic('spark', 's')}<span class="grow">${esc(qOf(st))}</span>${st.qs.length > 1 ? `<button type="button" class="link" data-nextq="${st.id}">שאלה אחרת</button>` : ''}</div>
      <textarea class="in" data-station="${st.id}" aria-label="${esc(st.label)}" placeholder="כתבו כאן, אפילו בנקודות">${esc(t)}</textarea></div>` : ''}</div>`; }).join('')}
      <p class="f-help" style="margin-top:12px">לא חייבים למלא הכול. שניים־שלושה נושאים עם קצת פרטים כבר מספיקים לסרט טוב.</p></div>` : ''}
    ${s.mode === 'free' ? `<div class="wz-sec"><div class="qbox">${ic('spark', 's')}<span class="grow">${esc(ideas)}</span></div>
      <textarea class="in" data-bind="story.free" aria-label="הסיפור" style="min-height:260px" placeholder="ספרו את הסיפור מההתחלה, בקצב שלכם">${esc(s.free)}</textarea><p class="f-help" id="freeCount">${(typeof s.free === 'string' ? s.free.length : 0).toLocaleString('he-IL')} תווים</p></div>` : ''}
    ${s.mode === 'doc' ? `<div class="wz-sec">
      <span class="drop" data-for="docIn" role="button" tabindex="0"><span class="ic">${ic('doc', 'l')}</span><b>${s.doc ? 'החלפת המסמך' : 'בחירת מסמך'}</b><span class="muted small">Word, PDF או טקסט · עד 5MB</span></span>
      <input type="file" id="docIn" class="sr" tabindex="-1" aria-label="מסמך עם הסיפור" accept=".pdf,.txt,.docx,application/pdf,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document">
      ${s.doc ? `<div class="card flat" style="margin-top:12px"><div class="row">${ic('doc')}<b class="grow">${esc(s.doc.name)}</b><span class="muted small">${(s.doc.size / 1024).toFixed(0)}KB</span><button class="icon-btn" data-deldoc aria-label="הסרת המסמך">${ic('trash', 's')}</button></div>
      ${s.doc.text ? `<p class="small muted" style="margin-top:8px">חילצנו ${String(s.doc.text).length.toLocaleString('he-IL')} תווים מהמסמך. ${esc(String(s.doc.text).slice(0, 160))}…</p>` : `<p class="small muted" style="margin-top:8px">המסמך נשמר והסטודיו יקרא אותו.</p>`}</div>` : ''}
      <p id="docErr" class="err-msg" role="alert"></p></div>` : ''}`;
  }
  function musicBlock() {
    const o = W.o; const music = C.musicFor(o);
    return `${LM.flow.hasSong(o) ? songBriefForm(o) : ''}
      <div class="st-sec"><h4>${o.extras.includes('song') ? 'מוזיקת הרקע' : 'מוזיקה'}</h4><div class="pick-grid">${music.map((n) => `<button type="button" class="pick" data-music="${n.id}" aria-pressed="${o.style.music === n.id}">${esc(n.label)}</button>`).join('')}</div>
        ${o.style.music === 'special' ? `<input class="in sm" data-bind="style.song" aria-label="איזה שיר או אמן? (שם השיר והאמן)" value="${esc(o.style.song)}" placeholder="שם השיר והאמן"><p class="f-help">נלחין לסרט מוזיקת רקע מקורית בסגנון הזה. בשיר עצמו לא נשתמש, בגלל זכויות יוצרים.</p>` : ''}
      </div>
    `;
  }
  function styleBlock() {
    const o = W.o, tr = T();
    const narrOk = o.pkg !== 'story' || o.extras.includes('narration');
    const narr = C.narration.filter((n) => narrOk || !/^pro-/.test(n.id));
    return `
      <div class="st-sec"><h4>אווירה</h4><div class="pick-grid">${C.moodsFor(o).map((m) => `<button type="button" class="pick" data-mood="${m.id}" aria-pressed="${o.style.mood === m.id}">${m.label}</button>`).join('')}</div>${W.err.mood ? '<p class="err-msg" role="alert">בחרו אווירה</p>' : ''}</div>
      <div class="st-sec"><h4>קריינות</h4><div class="pick-grid">${narr.map((n) => `<button type="button" class="pick" data-narr="${n.id}" aria-pressed="${o.style.narration === n.id}">${n.label}</button>`).join('')}</div>${narrOk ? '' : '<p class="f-help">קריינות בקול AI כלולה בחבילות קלאסי ופרימיירה.</p>'}</div>
      ${C.qtyOf(o, 'dream') ? `<div class="st-sec"><h4>החלומות שמתגשמים: איזה חלום להגשים בכל סצנה?</h4>${Array.from({ length: C.qtyOf(o, 'dream') }, (_, i) => `<label class="f" for="sDream${i}">חלום ${i + 1}</label><textarea class="in" id="sDream${i}" data-bind="style.dreams.${i}" rows="2" placeholder="${i ? 'חלום נוסף' : 'למשל: להבקיע בגמר בטדי, להטיס מטוס קרב, לשיר על במה בקיסריה'}">${esc(LM.dreamText(o, i))}</textarea>`).join('')}</div>` : ''}
      ${tr ? '' : `<div class="st-sec"><h4>הומור</h4><div class="pick-grid four">${C.humor.map((h, i) => `<button type="button" class="pick" data-hum="${i}" aria-pressed="${i === +o.style.humor}">${h}</button>`).join('')}</div></div>`}
      <div class="st-sec"><h4>מה ייכנס לסרט</h4><div class="chips">${C.elements.map((e) => `<button type="button" class="chip" data-el="${e.id}" aria-pressed="${o.style.elements.includes(e.id)}">${esc(e.label)}</button>`).join('')}</div></div>
      <div class="st-sec"><h4><label for="sNotes">חשוב שיופיע</label> <span class="muted">(לא חובה)</span></h4><input class="in sm" id="sNotes" data-bind="style.notes" value="${esc(o.style.notes)}" placeholder="רגע, אדם או מקום"></div>
      <div class="st-sec"><h4><label for="sAvoid">חשוב שלא יופיע</label> <span class="muted">(לא חובה)</span></h4><input class="in sm" id="sAvoid" data-bind="style.avoid" value="${esc(o.style.avoid)}" placeholder="נושאים רגישים"></div>
      <div class="st-sec"><h4><label for="sEnd">משפט לסיום</label> <span class="muted">(לא חובה)</span></h4><input class="in sm" id="sEnd" data-bind="style.ending" value="${esc(o.style.ending)}" placeholder="${tr ? g('{אבא, תודה על כל מה שנתת לנו|אמא, תודה על כל מה שנתת לנו|תודה על כל מה שנתתם לנו}') : g('{אבא, תודה שאתה תמיד שם בשבילנו|אמא, תודה שאת תמיד שם בשבילנו|תודה שאתם תמיד שם בשבילנו}')}"></div>`;
  }

  /* --- step 3: photos by event-aware categories (recommendations, each with a counter) --- */
  function photosStep() {
    const o = W.o; const all = U.vals(o.photos).sort((a, b) => (a.addedAt > b.addedAt ? 1 : -1));
    const c = LM.completeness(o); const pk = LM.pkg(o.pkg || 'classic', S.cfg);
    const cats = C.photoCatsFor(o, pk.photos);
    const known = new Set(cats.map((x) => x.id));
    const of = (id) => all.filter((p) => (id === 'other' ? !p.cat || p.cat === 'other' || !known.has(p.cat) : p.cat === id));
    return `<h2>תמונות וחומרים</h2><p class="sub">לוחצים "הוספה" ליד נושא ובוחרים תמונות מהגלריה. מומלץ ${c.minPhotos}–${pk.photos} תמונות בסך הכול.</p>
    <p class="f-help" style="margin-top:6px">הנושאים הם המלצה בלבד. אין תמונות לנושא מסוים? פשוט מדלגים.</p>
    <p class="f-help">${ic('shield', 's')} מעלים רק חומרים שיש לך רשות להשתמש בהם, כמפורט ב<a href="#declaration" target="_blank" rel="noopener">הצהרת המזמין<span class="sr-only"> (נפתח בלשונית חדשה)</span></a>.</p>
    <input type="file" id="phIn" class="sr" tabindex="-1" aria-label="העלאת תמונות" accept="image/*" multiple>
    <div class="ph-total"><b>${all.length}</b> תמונות<div class="meter ${all.length >= c.minPhotos ? 'ok' : ''}"><i style="width:${Math.min(100, (all.length / c.minPhotos) * 100)}%"></i></div></div>
    <div class="per-list">${cats.map((ct) => { const ps = of(ct.id); const lbl = ct.id === 'other' ? 'תמונות נוספות' : ct.label; return `
      <section class="per" data-cat="${ct.id}"><div class="per-h"><b>${esc(lbl)}</b>${ct.optional && ct.id !== 'other' ? ' <span class="muted tiny">לא חובה</span>' : ''}<span class="cnt ${ct.rec && ps.length >= ct.rec ? 'ok' : ''}">${ct.rec ? `${ps.length}/${ct.rec}<span class="sr-only"> מתוך ${ct.rec} מומלצות</span>` : ps.length}</span><span class="ph-add" data-for="phIn" data-addto="${ct.id}" role="button" tabindex="0">${ic('plus', 's')} הוספה<span class="sr-only"> של תמונות: ${esc(lbl)}</span></span></div>
        <div class="per-row">${ps.map((p) => `<div class="ph" data-ph="${esc(p.id)}">${ui.img(p.url, '')}<button type="button" class="ph-x" data-rm="${esc(p.id)}" aria-label="הסרת התמונה">${ic('x', 's')}</button></div>`).join('')}<span id="upSlots-${ct.id}" class="slot-end"></span></div>
      </section>`; }).join('')}</div>
    <p class="notice wz-sec">${ic('doc', 's')}<span>יש מסמך, מכתב או סיפור כתוב? אפשר להעלות אותו בשלב "הסיפור", בחלק השאלות והסיפור.</span></p>
    <p class="ph-note">${ic('shield', 's')} התמונות נשמרות באחסון פרטי ומוצגות רק לכם ולצוות ההפקה.</p>`;
  }

  /* --- step 4: summary, final price, pay --- */
  const memLabel = (o) => ((C.memorial.find((m) => m[0] === (o.event && o.event.memorial)) || [])[1] || '');
  const evText = (o) => { const ev = C.events.find((e) => e.id === o.event.type); if (!ev) return '—'; const nm = o.event.type === 'other' ? (o.event.custom || ev.label) : ev.label; const d = o.event.date ? ' · ' + U.fmtDay(o.event.date) : ''; return C.isTribute(o) ? `${nm}${memLabel(o) ? ' · ' + memLabel(o) : ''}${d}` : nm + d; };
  const payTotal = (o) => { if (W.coupon && W.coupon.oid === o.id) return W.coupon.total; const t = LM.pricing(o, S.cfg).total; return t - LM.launchOff(t); }; // a coupon, or the launch price (never both)
  function summaryStep() {
    const o = W.o; const pr = LM.pricing(o, S.cfg); const pk = LM.pkg(o.pkg, S.cfg);
    const row = (t, v, step) => `<div class="sum-sec"><dl style="margin:0"><dt>${t}</dt><dd>${v}</dd></dl><button type="button" class="link" data-go="${step}">עריכה<span class="sr-only">: ${t}</span></button></div>`;
    return `<h2>תשלום</h2><p class="sub">בודקים שהכול נכון, ומשלמים. המחיר כאן הוא המחיר הסופי.</p>
    <div class="wz-sec card pay-card"><div>
      ${row('חבילה', pk ? `${esc(pk.name)} · ${esc(pk.minutes)} · ${U.money(pk.price)}` : '—', S_START)}
      ${pr.extras.map((e) => `<div class="sum-sec"><span>${esc(e.label)}${e.qty > 1 ? ` <span class="muted">(${e.qty} × ${U.money(e.unit)})</span>` : ''}</span><b>${U.money(e.price)}</b></div>`).join('')}
      ${row('פרטי קשר', esc(o.contact.name || '—') + ' · <span class="ltr">' + esc(o.contact.phone || '') + '</span>', S_START)}
      ${pk ? `<div class="sum-sec"><span>גרסה ראשונה<br><span class="small muted">מהיום שתסיימו להעלות את החומרים</span></span><span>תוך ${esc(C.timeLabel(pk.days))}</span></div>` : ''}
      ${W.coupon && W.coupon.oid === o.id ? `<div class="sum-sec"><span>קופון ${esc(W.coupon.code)} <button type="button" class="link small" data-couponoff>הסרה</button></span><b>${U.money(W.coupon.total - pr.total)}</b></div>` : LM.launchOff(pr.total) ? `<div class="sum-sec"><span>${C.launch.label} ${C.launch.pct}%<br><span class="small muted">עד 27 בדצמבר ב־20:00</span></span><b dir="ltr">-${U.money(LM.launchOff(pr.total))}</b></div>` : ''}
      <div class="sum-sec"><b>סך הכול לתשלום</b><b class="pay-total">${U.money(payTotal(o))}</b></div>
      ${C.couponsOn && LM.data.coupon && !(W.coupon && W.coupon.oid === o.id) ? `<details class="coupon"><summary class="link small">יש לי קוד קופון</summary><div class="row" style="gap:8px;margin-top:8px"><label class="sr-only" for="couponIn">קוד קופון</label><input class="in" id="couponIn" dir="ltr" autocomplete="off" maxlength="30" style="max-width:180px"><button type="button" class="btn ghost sm" data-coupon>הפעלה</button></div>${W.err.coupon ? `<p class="err-msg" role="alert">${esc(W.err.coupon)}</p>` : ''}</details>` : ''}
    </div>
    <p class="small muted pay-note">${ic('card', 's')} תשלום מאובטח. לא מזינים כאן פרטי כרטיס. המחיר לא משתנה אחרי התשלום.</p>
    <p class="notice" style="margin-top:12px">${ic('clock', 's')}<span>מיד אחרי התשלום ממלאים את הסיפור ומעלים תמונות, מהטלפון או מהמחשב, ואפשר גם לעצור ולהמשיך אחר כך. הסטודיו מתחיל לעבוד כשתסמנו שסיימתם.</span></p>
    ${C.isTribute(o) ? '' : awarePay(o)}
    ${W.err.pay ? `<p class="err-msg" role="alert">${esc(W.err.pay)}</p>` : ''}</div>`;
  }
  // the orderer's declaration about the person in the film (declaration, section 5), asked here when payment comes before the story
  function awarePay(o) {
    const who = String(o.hero.name || '').trim(); const A = o.hero.aware;
    return `<fieldset class="aware wz-sec ${W.err.aware ? 'err' : ''}"><legend class="f">${who ? esc(who) + ' יודע/ת' : 'מי שהסרט עליו יודע/ת'} על הסרט?</legend>
      <label class="check"><input type="radio" name="heroAware" value="knows" ${A === 'knows' ? 'checked' : ''}><span>יודע/ת על הסרט והסכים/ה לו</span></label>
      <label class="check"><input type="radio" name="heroAware" value="surprise" ${A === 'surprise' ? 'checked' : ''}><span>הסרט הוא הפתעה. אספר על הסרט עם המסירה, ואגיד שאפשר לבקש מ-LifeMovie להסיר את הסרט ולמחוק את החומרים בלי עלות.</span></label>
      ${o.event.type ? '' : '<label class="check"><input type="radio" name="heroAware" value="tribute"><span>הסרט הוא לזכר מישהו שנפטר</span></label>'}
      ${W.err.aware ? '<p class="err-msg" role="alert">בחרו אחת מהאפשרויות לפני התשלום</p>' : ''}</fieldset>`;
  }
  function body(id) {
    if (id === 'start') return startStep();
    if (id === 'story') return storyStep();
    if (id === 'photos') return photosStep();
    if (id === 'pay') return summaryStep();
    return '';
  }

  /* --- wizard behaviour --- */
  const setPath = (path, v) => { const ks = path.split('.'); let t = W.o; ks.slice(0, -1).forEach((k) => (t = t[k] = t[k] || {})); t[ks[ks.length - 1]] = v; };
  // a professional narrator chosen in the style needs it in the package (or the paid extra on the story package)
  const dropProNarr = (o) => { if (o.pkg === 'story' && !o.extras.includes('narration') && /^pro-/.test(o.style.narration || '')) o.style.narration = ''; };
  // event changes reshape the order: tribute drops the trailer and the cheerful defaults
  function onEventType(o) {
    if (o.event.type === 'tribute') {
      o.extras = o.extras.filter((x) => x !== 'trailer');
      if (['joyful', 'epic'].includes(o.style.mood)) o.style.mood = '';
      if (o.style.music === 'upbeat' || o.style.music === 'israeli' || o.style.music === 'orchestral') o.style.music = 'piano';
      o.style.humor = 0;
    }
    if (o.event.type === 'anniversary' && o.hero.gender !== 'p' && !o.hero.name) setGender('p');
  }
  function bindWizard(id) {
    const body = document.getElementById('wzBody'); const o = W.o;
    body.addEventListener('input', (e) => {
      const t = e.target;
      if (t.dataset.bind) { setPath(t.dataset.bind, t.type === 'checkbox' ? t.checked : t.value); if (/^hero\.people\./.test(t.dataset.bind)) syncCouple(); if (t.type === 'checkbox' && t.dataset.bind === 'event.unknownDate') { if (t.checked) o.event.date = ''; save(); return redraw(); } if (W.created) save(); if (t.dataset.bind === 'story.free') { const fc = document.getElementById('freeCount'); if (fc) fc.textContent = t.value.length.toLocaleString('he-IL') + ' תווים'; } }
      if (t.dataset.station) { o.story.stations[t.dataset.station] = t.value; save(); }
      if (id === 'story') refreshBlocks(true);
    });
    body.addEventListener('change', (e) => {
      const t = e.target;
      if (t.dataset.consent) { setConsent(o, t.dataset.consent, t.checked); if (W.err.consent && consentsOk(o)) { delete W.err.consent; } if (W.created) save(); if (W.err.consent || !t.checked) redraw(); return; }
      if (t.name === 'heroAware') { if (t.value === 'tribute') { o.event.type = 'tribute'; delete o.hero.aware; } else o.hero.aware = t.value; delete W.err.aware; save(); if (STEPS[W.step].id === 'pay') return redraw(); refreshBlocks(); return; }
      if (t.dataset.extra) { o.extras = t.checked ? [...new Set([...o.extras, t.dataset.extra])] : o.extras.filter((x) => x !== t.dataset.extra); dropProNarr(o); save(); paintPrice(); }
      if (t.id === 'evDate' || t.id === 'evAge' || t.id === 'hYear' || t.id === 'hName' || /^p\dName$/.test(t.id)) { save(); refreshBlocks(); }
      if (t.id === 'phIn') { upload(Array.from(t.files || [])); t.value = ''; }
      if (t.id === 'hpIn') { heroPhoto(t.files && t.files[0]); t.value = ''; }
      if (t.id === 'docIn') { handleDoc(t.files && t.files[0]); t.value = ''; }
    });
    body.addEventListener('click', (e) => {
      const hp = e.target.closest('[data-hpfor]'); if (hp) { W.hpIdx = +hp.dataset.hpfor; return; }
      const add = e.target.closest('[data-addto]'); if (add) { W.upCat = add.dataset.addto; return; }
      const b = e.target.closest('button'); if (!b) return;
      const d = b.dataset;
      if (d.qstep) { const [id, st] = d.qstep.split(':'); setQty(id, C.qtyOf(o, id) + +st); if (b.disabled) b.parentElement.querySelector('button:not([disabled])')?.focus(); return; }
      if (d.blk) { if (W.blk.has(d.blk)) W.blk.delete(d.blk); else W.blk.add(d.blk); if (!W.blk.size) W.blk.add('__none'); redraw(); }
      else if (d.ev) { o.event.type = d.ev; onEventType(o); W.err = {}; save(); redraw(); if (d.ev === 'other') setTimeout(() => document.getElementById('evCustom')?.focus(), 30); }
      else if (d.mem) { o.event.memorial = o.event.memorial === d.mem ? '' : d.mem; save(); redraw(); }
      else if (d.pk) { o.pkg = d.pk; o.extras = o.extras.filter((x) => C.extrasFor(o).some((e2) => e2.id === x)); dropProNarr(o); W.err = {}; save(); redraw(); }
      else if (d.gender) { setGender(d.gender); save(); redraw(); }
      else if (d.addhero != null) { heroes().push({ name: '', nickname: '', birthYear: '' }); save(); redraw(); setTimeout(() => document.getElementById('p' + heroes().length + 'Name')?.focus(), 30); }
      else if (d.rmhero != null) { { const vs = o.voices || {}; const n = heroes().length; const nv = {}; const gone = vs['p' + d.rmhero]; for (let i = +d.rmhero; i < n; i++) nv['p' + i] = vs['p' + (i + 1)] || null; o.voices = { ...vs, ...nv }; if (W.created) LM.data.patch(LM.data.uid, o.id, { voices: nv }).catch(() => {}); if (gone && gone.assetId) LM.storage.remove(gone.assetId); }
        heroes().splice(+d.rmhero, 1); const sp = o.story.people; if (sp) { const arr = heroes().map((_, i) => sp[i >= +d.rmhero ? i + 1 : i] || ''); o.story.people = Object.assign({}, arr); } W.err = {}; syncCouple(); save(); redraw(); }
      else if (d.trait) { const tr = o.hero.traits; if (tr.includes(d.trait)) o.hero.traits = tr.filter((x) => x !== d.trait); else if (tr.length < 4) o.hero.traits = [...tr, d.trait]; else return ui.toast('אפשר לבחור עד 4 תכונות', 'err'); save(); redraw(); }
      else if (d.mode) { o.story.mode = d.mode; save(); redraw(); }
      else if (d.open) { W.open = W.open === d.open ? null : d.open; redraw(); if (W.open) setTimeout(() => document.querySelector(`[data-station="${W.open}"]`)?.focus(), 30); }
      else if (d.nextq) { W.qi[d.nextq] = (W.qi[d.nextq] || 0) + 1; redraw(); }
      else if (d.mood) { o.style.mood = d.mood; W.err = {}; save(); redraw(); }
      else if (d.narr) { o.style.narration = d.narr; save(); redraw(); }
      else if (d.hum != null) { o.style.humor = +d.hum; save(); redraw(); }
      else if (d.music) { o.style.music = d.music; save(); redraw(); }
      else if (d.mic) micStart(d.mic);
      else if (d.micstop) { if (W.rec && W.rec.rec.state === 'recording') W.rec.rec.stop(); }
      else if (d.micdel) micDel(d.micdel);
      else if (d.sb && C.songBrief[d.sb]) { o.style[d.sb] = o.style[d.sb] === d.v ? '' : d.v; save(); redraw(); }
      else if (d.el) { const el = o.style.elements; o.style.elements = el.includes(d.el) ? el.filter((x) => x !== d.el) : [...el, d.el]; save(); redraw(); }
      else if (d.rm) { if (o.photos[d.rm]) { o.photos[d.rm].removed = true; LM.data.patch(LM.data.uid, o.id, { photos: { [d.rm]: { removed: true } } }); redraw(); ui.toast('התמונה הוסרה'); } }
      else if (d.deldoc != null) { o.story.doc = null; save(['story']); redraw(); }
    });
    const top = document.querySelector('.wz');
    top.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => go(+b.dataset.go)));
    top.querySelector('[data-prev]')?.addEventListener('click', () => { const steps = stepList(); go(steps[steps.indexOf(W.step) - 1]); });
    top.querySelector('[data-next]')?.addEventListener('click', next);
    top.querySelector('[data-later]')?.addEventListener('click', later);
    body.querySelectorAll('[data-otp]').forEach((b) => b.addEventListener('click', () => { const k = b.dataset.otp; if (k === 'change') { W.otp = null; return redraw(); } if (k === 'sms') return sendCode('sms', true); sendCode(k === 'alt' ? (W.otp.channel === 'email' ? 'sms' : 'email') : W.otp.channel, W.otp.channel === 'sms'); }));
    body.querySelector('#otpCode')?.addEventListener('input', (e) => { const v = e.target.value.replace(/\D/g, '').slice(0, 6); e.target.value = v; if (W.otp) W.otp.code = v; if (v.length === 6) checkCode(); });
    top.querySelector('[data-paybar]')?.addEventListener('click', (e) => pay(e.currentTarget));
    body.querySelector('[data-couponoff]')?.addEventListener('click', () => { W.coupon = null; redraw(); });
    body.querySelector('[data-coupon]')?.addEventListener('click', async (e) => {
      const b = e.currentTarget; const code = (body.querySelector('#couponIn').value || '').trim(); if (!code) return;
      b.disabled = true; W.err.coupon = '';
      try { const r = await LM.data.coupon(W.o.id, code); if (r.valid) { W.coupon = { oid: W.o.id, code: r.code, total: r.total }; ui.toast('הקופון הופעל'); } else W.err.coupon = r.launch ? 'מחיר ההשקה כבר נמוך מהקופון, ולכן הוא נשאר' : 'הקוד לא תקף'; }
      catch (er) { W.err.coupon = 'לא הצלחנו לבדוק את הקוד. נסו שוב'; }
      redraw();
    });
  }
  // refresh the ✓ marks and the event-aware questions without repainting the control being used
  function refreshBlocks(marksOnly) {
    const o = W.o; const st = { event: eventOk(o), hero: heroOk(o) && awareOk(o), tale: storyOk(o), music: musicOk(o), style: !!o.style.mood };
    Object.entries(st).forEach(([k, v]) => { const el = document.querySelector(`[data-blk="${k}"] .st-state`); if (el) { el.className = 'st-state ' + (v ? 'badge ok' : 'muted'); el.textContent = v ? '✓ הושלם' : 'עוד לא הושלם'; } });
    const tb = !marksOnly && document.getElementById('bb-tale'); if (tb && !tb.contains(document.activeElement)) tb.innerHTML = taleBlock();
  }
  const redraw = () => { const y = window.scrollY; renderWizard(); window.scrollTo({ top: y }); };
  function validate(id) {
    const o = W.o; W.err = {};
    if (id === 'start') {
      if (!o.pkg) W.err.pkg = 1;
      if (!o.contact.name.trim()) W.err.cname = 1; if (!/^0(5\d|7\d)[-\s]?\d{3}[-\s]?\d{4}$/.test(o.contact.phone.trim())) W.err.phone = 1; if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(o.contact.email || '').trim())) W.err.email = 1; if (!consentsOk(o)) W.err.consent = 1;
    }
    if (id === 'story') {
      if (!o.event.type) W.err.event = 1; if (o.event.type === 'other' && !o.event.custom.trim()) W.err.custom = 1;
      if (o.hero.gender === 'p') heroes().forEach((x, i) => { if (!(x.name || '').trim()) W.err['pp' + i] = 1; }); else if (!o.hero.name.trim()) W.err.name = 1;
      if (W.err.event || W.err.custom) W.blk.add('event');
      if (!awareOk(o)) W.err.aware = 1;
      if (W.err.name || W.err.aware || Object.keys(W.err).some((k) => k.startsWith('pp'))) W.blk.add('hero');
    }
    return !Object.keys(W.err).length;
  }
  const focusErr = () => setTimeout(() => { const f = document.querySelector('#wzBody .in.err, #wzBody .err input, #wzBody [aria-invalid=true]'); const m = document.querySelector('#wzBody .err-msg, #wzBody .err'); if (f) f.focus({ preventScroll: true }); else if (m) { const b = m.closest('.blk'); const bt = b && b.querySelector('.card-pick'); if (bt) bt.focus({ preventScroll: true }); } (f || m || {}).scrollIntoView?.({ block: 'center', behavior: 'smooth' }); }, 30);
  const sendErr = (e) => (e && e.code === 'wait' ? 'קוד נשלח לפני רגע. אפשר לבקש שוב בעוד חצי דקה' : e && e.code === 'rate' ? 'נשלחו יותר מדי קודים. נסו שוב בעוד שעה' : e && e.code === 'busy' ? 'שליחת קודים מושהית כרגע. נסו שוב מאוחר יותר' : 'שליחת הקוד נכשלה, נסו שוב');
  async function sendCode(channel, sms) {
    const o = W.o; const to = channel === 'email' ? String(o.contact.email).trim().toLowerCase() : U.normPhone(o.contact.phone);
    const btn = document.querySelector('[data-next]'); if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spin"></span> שולחים קוד…'; }
    try { const r = await LM.auth.send({ channel, to, sms }); W.otp = { channel: r.channel || channel, to, mock: r.mockCode || '', code: '', err: '' }; if (LM.track) LM.track.event('code_sent'); }
    catch (e) { console.error(e); ui.toast(sendErr(e), 'err'); }
    redraw(); setTimeout(() => document.getElementById('otpCode')?.focus(), 50);
    if (W.otp && W.otp.channel === 'sms') LM.auth.listenSms();
  }
  async function checkCode() {
    const o = W.o; const code = (document.getElementById('otpCode') || {}).value || '';
    if (!/^\d{6}$/.test(code.trim())) { W.otp.err = 'הקוד הוא 6 ספרות'; return redraw(); }
    const r = await LM.auth.verify({ to: W.otp.to, code, order: o.id });
    if (!r.ok) { if (LM.track) LM.track.event('code_wrong'); W.otp.err = r.reason === 'expired' ? 'הקוד פג תוקף. שלחו קוד חדש' : r.reason === 'tries' ? 'יותר מדי ניסיונות. שלחו קוד חדש' : 'הקוד לא נכון'; W.otp.code = code; return redraw(); }
    if (LM.track) LM.track.event('code_ok');
    o.contact.verified = { to: W.otp.to, via: W.otp.channel, at: U.now() };
    LM.auth.setSession({ to: W.otp.to, via: W.otp.channel, at: U.now(), token: r.token || null });
    W.otp = null; await save(['contact'], true); go(S_PAY);
  }
  async function next() {
    const id = STEPS[W.step].id;
    if (id === 'start' && !W.edit && W.otp) return checkCode();
    if (!validate(id)) { if (!W.edit && LM.track) LM.track.event('form_error_' + id); redraw(); focusErr(); return; }
    const steps = stepList(); const i = steps.indexOf(W.step);
    if (W.edit) { if (i === steps.length - 1) return finish(); return go(steps[i + 1]); }
    if (id === 'start') { if (!verified(W.o) && byLogin(W.o)) { const t = LM.auth.session().to; W.o.contact.verified = { to: t, via: t.includes('@') ? 'email' : 'sms', at: U.now() }; if (W.created) await save(['contact'], true); } if (!W.created) await save(null, true); if (!verified(W.o)) return sendCode('sms'); }
    if (i < steps.length - 1) go(steps[i + 1]);
  }
  async function go(i) {
    if (i == null || !stepList().includes(i)) return;
    if (!W.edit && i > 0 && !(W.created && verified(W.o))) { W.step = 0; if (validate('start')) { if (!W.created) await save(null, true); return sendCode('sms'); } redraw(); focusErr(); return; }
    W.step = i; if (!W.edit) W.o.step = i; W.sel.clear(); W.filter = 'all'; W.otp = null; W.err = {};
    await save(null, true);
    renderWizard();
    const hd = document.querySelector('#wzBody h2'); if (hd) { hd.setAttribute('tabindex', '-1'); hd.focus({ preventScroll: true }); }
  }
  // "אמשיך אחר כך": the draft is already on the server; say how to come back
  async function later() {
    await flush(); await save(null, true);
    const paid = W.edit;
    if (!paid && LM.track) LM.track.event('saved_for_later');
    ui.modal(`<div class="mh"><h2>${paid ? 'השינויים נשמרו' : 'הטיוטה נשמרה'}</h2><button class="icon-btn" data-close aria-label="סגירה">${ic('x')}</button></div>
      <ul class="later-list">${paid ? '<li>אפשר להמשיך להשלים את הסיפור והתמונות מדף ההזמנה, בכל זמן.</li>' : `<li>כל מה שמילאתם שמור בחשבון שלכם.</li><li>כדי לחזור: נכנסים ל"ההזמנות שלי" עם קוד שנשלח לטלפון, ולוחצים "המשך".</li><li>טיוטה שלא שולמה נמחקת ${DRAFT_DAYS} יום אחרי השינוי האחרון, יחד עם התמונות שהועלו.</li>`}</ul>
      <div class="row" style="margin-top:18px;justify-content:flex-end"><button class="btn ghost" data-close>להמשיך עכשיו</button><a class="btn" href="${paid ? '#track-' + esc(W.o.id) : '#my'}" data-close>${paid ? 'לדף ההזמנה' : 'להזמנות שלי'}</a></div>`);
  }

  async function finish() {
    const o = W.o; const first = !o.materialsSubmittedAt;
    await save(null, true);
    let missing = false;
    if (first) { const ex = S.mine.find((x) => x.id === o.id) || {}; const done = LM.flow.materialsDone({ ...ex, ...U.clone(o) }, S.cfg); missing = done.status === 'materials'; await LM.data.patch(LM.data.uid, o.id, done); }
    ui.toast(missing ? 'נשלח לסטודיו. חסרים עוד כמה פרטים, והם מחכים בעמוד ההזמנה' : first ? 'נשלח לסטודיו. העבודה מתחילה' : 'נשמר. הסטודיו קיבל עדכון');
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
    if (done) { ui.toast(`${done} תמונות נוספו`); if (!W.edit && LM.track) LM.track.event('photos_added'); }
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
  const loadZip = async () => { if (!window.JSZip) await new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'vendor/jszip.min.js'; s.onload = res; s.onerror = rej; document.head.appendChild(s); }); return window.JSZip; };
  async function docxText(f) {
    const JSZip = await loadZip();
    const zip = await JSZip.loadAsync(f); const xml = await zip.file('word/document.xml').async('string');
    return xml.replace(/<\/w:p>/g, '\n').replace(/<w:tab\/>/g, ' ').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/\n{3,}/g, '\n\n').trim();
  }

  async function pay(btn) {
    const o = W.o;
    if (!validate('start') || !verified(o)) { W.step = S_START; renderWizard(); focusErr(); return; }
    if (!awareOk(o)) { W.err = { aware: 1 }; renderWizard(); focusErr(); return; } // asked on the pay step when the story step was skipped
    btn.disabled = true; btn.innerHTML = '<span class="spin"></span> מעבירים לתשלום…';
    if (LM.track) LM.track.event('pay_clicked');
    try {
      await save(null, true);
      let res;
      if (LM.data.pay) res = await LM.data.pay(o.id, LM.flow.pay(o, S.cfg, { status: 'paid' }), W.coupon && W.coupon.oid === o.id ? W.coupon.code : null); // the server records the payment
      else res = await LM.pay.charge({ amount: payTotal(o), order: o.id });
      if (res && res.redirect) { if (LM.track) LM.track.event('pay_redirect'); location.href = res.redirect; return; } // the card is paid on Cardcom's page; it comes back to #paid-<id>
      const patch = LM.flow.pay(o, S.cfg, res);
      if (!LM.data.pay) await LM.data.patch(LM.data.uid, o.id, patch);
      let merged = U.merge(U.merge(U.clone(o), patch), { status: 'materials' });
      const paid = patch.payment.status === 'paid';
      S.mine = S.mine.map((x) => (x.id === o.id ? merged : x)); // cloud docs are frozen: replace, never mutate
      if (paid && LM.track) LM.track.purchase(o, patch.payment.amount != null ? patch.payment.amount : LM.pricing(o, S.cfg).total); // ad measurement, only with consent
      W.o = null; location.hash = paid ? '#edit-' + o.id + '-' + S_STORY : '#track-' + o.id;
      ui.modal(`<div style="text-align:center;padding:10px 4px"><div class="empty" style="padding:6px"><div class="ic" style="background:var(--okBg);color:var(--ok)">${ic('check', 'l')}</div></div>
        <h2 style="font-size:26px">${paid ? 'התשלום התקבל' : 'ההזמנה התקבלה'}</h2><p class="muted" style="margin:10px 0 18px">מספר הזמנה: ${U.ltr(o.code)}. ${paid ? 'עכשיו ממלאים את הסיפור ומעלים תמונות. הסטודיו מתחיל לעבוד כשתסמנו שסיימתם, ואפשר לעצור ולהמשיך מדף ההזמנה.' : 'נעדכן אתכם כשהתשלום יאושר.'}</p>
        <button class="btn gold block" data-close>${paid ? 'לסיפור ולתמונות' : 'לדף ההזמנה'}</button></div>`);
    } catch (e) {
      if (e && e.code === 'coupon') { W.coupon = null; W.err.coupon = 'הקופון כבר לא תקף. המחיר חזר למחיר הרגיל'; btn.disabled = false; redraw(); return; }
      if (e && (e.code === 'provider' || e.code === 'provider_setup')) { // payment is not open yet: the order stays saved as a draft
        if (LM.track) LM.track.event('pay_not_open');
        btn.disabled = false; btn.innerHTML = `לתשלום · ${U.money(payTotal(o))}`;
        ui.modal(`<div style="text-align:center;padding:10px 4px"><h2 style="font-size:24px">התשלום באתר ייפתח בקרוב</h2>
          <p class="muted" style="margin:10px 0 18px">עדיין אי אפשר לשלם כאן, ולא חויבתם. ההזמנה שלכם שמורה, ואפשר לחזור אליה ולשלם דרך "ההזמנות שלי" ברגע שהתשלום ייפתח.</p>
          <button class="btn gold block" data-close>הבנתי</button></div>`);
        return;
      }
      console.error(e); if (LM.track) LM.track.event('pay_failed'); btn.disabled = false; btn.textContent = 'נסו שוב'; ui.toast('התשלום לא הושלם, נסו שוב', 'err');
    }
  }

  /* ---------- back from Cardcom's payment page (#paid-<id>, #rpaid-<id> for an extra round) ----------
     Coming back proves nothing: the page asks the server, the server asks Cardcom, and only then the order shows as paid.
     Until it does the page waits (Cardcom's own report can take a few seconds); after two minutes it says so. */
  const PW = {};
  LM.client.paid = (oid, kind) => {
    const o = S.mine.find((x) => x.id === oid);
    const hash = (kind === 'round' ? '#rpaid-' : '#paid-') + oid;
    const w = PW[hash] || (PW[hash] = { at: Date.now(), busy: false, paid: false, done: false });
    const ready = kind === 'round' ? w.paid && o : o && o.payment && o.payment.status === 'paid';
    if (ready && !w.done) {
      w.done = true;
      if (kind === 'round') { location.replace('#track-' + oid); ui.toast('התשלום התקבל ונוסף סבב תיקונים. אפשר לשלוח עוד רשימה'); return; }
      if (LM.track) LM.track.purchase(o, o.payment.amount != null ? o.payment.amount : LM.pricing(o, S.cfg).total); // ad measurement, only with consent
      location.replace(o.materialsSubmittedAt ? '#track-' + oid : '#edit-' + oid + '-' + S_STORY);
      ui.modal(`<div style="text-align:center;padding:10px 4px"><div class="empty" style="padding:6px"><div class="ic" style="background:var(--okBg);color:var(--ok)">${ic('check', 'l')}</div></div>
        <h2 style="font-size:26px">התשלום התקבל</h2><p class="muted" style="margin:10px 0 18px">מספר הזמנה: ${U.ltr(o.code)}. הקבלה תגיע במייל מ־Cardcom. עכשיו ממלאים את הסיפור ומעלים תמונות. הסטודיו מתחיל לעבוד כשתסמנו שסיימתם, ואפשר לעצור ולהמשיך מדף ההזמנה.</p>
        <button class="btn gold block" data-close>לסיפור ולתמונות</button></div>`);
      return;
    }
    if (w.done) { location.replace('#track-' + oid); return; }
    const late = Date.now() - w.at > 120000;
    app().innerHTML = header() + `<main class="loading"><div class="empty" role="status">${late
      ? `<h1 class="as-h3">התשלום עוד לא אושר אצלנו</h1><p>אם החיוב עבר, ההזמנה תתעדכן לבד בדקות הקרובות. אפשר לסגור את הדף ולחזור אליה דרך "ההזמנות שלי".</p><a class="btn" href="#my" style="margin-top:14px">ההזמנות שלי</a>`
      : `<h1 class="as-h3">מאשרים את התשלום</h1><p>זה לוקח כמה שניות. אל תסגרו את הדף.</p><div class="spin dark" style="margin-top:14px"></div>`}</div></main>`;
    if (late || w.busy || !LM.data.payCheck) return;
    w.busy = true;
    LM.data.payCheck(oid, kind).then((j) => { if (j && j.paid) w.paid = true; }).catch((e) => console.warn('pay check', e))
      .finally(() => { w.busy = false; setTimeout(() => { if (location.hash === hash) LM.client.route(); }, w.paid ? 600 : 3000); });
  };
  // Cardcom's page sent the customer back without a payment: nothing was charged, the order is where it was
  LM.client.payFail = (oid, kind) => {
    if (kind === 'round') { location.replace('#track-' + oid); ui.toast('התשלום לא הושלם ולא חויבתם. אפשר לנסות שוב', 'err'); return; }
    if (LM.track) LM.track.event('pay_failed');
    location.replace('#draft-' + oid);
    ui.modal(`<div style="text-align:center;padding:10px 4px"><h2 style="font-size:24px">התשלום לא הושלם</h2>
      <p class="muted" style="margin:10px 0 18px">לא חויבתם. ההזמנה שמורה, ואפשר לנסות לשלם שוב.</p>
      <button class="btn gold block" data-close>חזרה להזמנה</button></div>`);
  };

  // the customer's own originals as one ZIP (offered before materials are deleted)
  async function zipMine(o, btn) {
    const lbl = btn.innerHTML; btn.disabled = true; btn.innerHTML = '<span class="spin"></span> מכינים את הקובץ…';
    try {
      const JSZip = await loadZip(); const zip = new JSZip(); const photos = U.vals(o.photos); let i = 0;
      for (const p of photos) {
        try { const blob = await (await fetch(await U.fileUrl(p.url))).blob(); const folder = p.cat && p.cat !== 'other' ? C.secLabel(p.cat, o) : 'תמונות נוספות';
          zip.folder(folder.replace(/[\\/:*?"<>|]/g, '_')).file(`${String(++i).padStart(3, '0')}-${(p.name || 'photo').replace(/[\\/:*?"<>|]/g, '_')}${/\.(jpe?g|png|webp)$/i.test(p.name || '') ? '' : '.jpg'}`, blob); } catch (e) { console.warn(e); }
      }
      const blob = await zip.generateAsync({ type: 'blob' });
      await LM.files.save(`LifeMovie-${o.code}-photos.zip`, blob);
      ui.toast(`${i} תמונות נשמרו בקובץ ZIP`);
    } catch (e) { console.error(e); ui.toast('ההורדה לא הצליחה, נסו שוב', 'err'); }
    btn.disabled = false; btn.innerHTML = lbl;
  }

  /* ---------- my orders ---------- */
  LM.client.mine = () => {
    const list = U.sortBy(S.mine.filter((o) => o.status === 'draft' || ownedBy(o)), 'updatedAt', -1);
    app().innerHTML = header() + `<main class="wrap" style="padding-block:34px 80px;max-width:820px">
      <div class="row between" style="margin-bottom:18px"><h1 style="font-size:clamp(30px,5vw,40px)">ההזמנות שלי</h1><a class="btn sm gold" href="#start">${ic('plus', 's')} סרט חדש</a></div>
      ${!S.mineLoaded ? '<div class="loading" style="min-height:30vh"><div class="spin dark"></div></div>' : !list.length ? `<div class="card empty"><div class="ic">${ic('film', 'l')}</div><h3>עוד אין כאן סרטים</h3><p style="margin:6px 0 16px">כשתתחילו הזמנה היא תישמר כאן, ותוכלו להמשיך מכל מכשיר.</p><a class="btn gold" href="#start">מתחילים את הסרט</a></div>` :
      `<div class="mine">${list.map((o) => { const ph = U.vals(o.photos)[0]; const draft = o.status === 'draft'; const st = Math.max(0, Math.min(3, +o.step || 0)); const left = draft ? Math.max(0, DRAFT_DAYS - Math.floor((Date.now() - new Date(o.updatedAt || o.createdAt).getTime()) / 86400000)) : 0; const missing = !draft && o.payment && o.payment.status === 'paid' && ['new', 'materials'].includes(o.status) && !o.materialsSubmittedAt; return `<a class="card" href="${draft ? '#draft-' + esc(o.id) : '#track-' + esc(o.id)}">
        ${ph ? ui.img(ph.url, '', 'thumb') : `<span class="thumb" style="display:grid;place-items:center;color:var(--goldT)">${ic('film', 'l')}</span>`}
        <span class="grow"><b style="display:block;font-size:17px">${esc(o.hero && o.hero.name || 'סרט חדש')}</b><span class="small muted">${esc((C.events.find((e) => e.id === (o.event && o.event.type)) || {}).label || 'אירוע')}${o.event && o.event.date ? ' · ' + U.fmtShort(o.event.date) : ''} · ${U.ltr(o.code)}</span></span>
        <span style="text-align:left">${draft ? `<span class="badge mute">טיוטה · ${st > 0 && o.contact && o.contact.verified ? 'נשאר לשלם' : 'שלב 1 מתוך 2: חבילה ופרטים'}</span><br><span class="small" style="color:var(--goldT);font-weight:600">המשך ←</span><br><span class="tiny muted">נמחקת בעוד ${left} ימים אם לא תשולם</span>` : missing ? `<span class="badge warn">שולם · חסרים חומרים</span><br><span class="small" style="color:var(--goldT);font-weight:600">להשלמה ←</span>` : `<span class="badge ${C.status[o.status].tone}">${esc(C.status[o.status].client)}</span>`}${U.vals(o.requests).some((r) => r.status === 'open') ? '<br><span class="badge warn" style="margin-top:4px">יש בקשה מהסטודיו</span>' : ''}</span></a>`; }).join('')}</div>`}
      ${LM.data.mode === 'cloud' ? `<p class="small muted" style="margin-top:18px">${ic('lock', 's')} ההזמנות שמורות בחשבון שלך ומסונכרנות בין מכשירים.</p>` : `<p class="small muted" style="margin-top:18px">${ic('lock', 's')} ההזמנות שמורות בדפדפן הזה.</p>`}
      ${LM.auth.session() ? `<p class="small muted" style="margin-top:8px">מחוברים כ־<span class="ltr" dir="ltr">${esc(LM.auth.session().to)}</span> · <button type="button" class="link" data-logout>התנתקות</button></p>` : ''}
    </main>` + footer();
    bindScrollLinks();
    app().querySelector('[data-logout]')?.addEventListener('click', () => { LM.auth.logout(); location.hash = '#home'; });
  };
  // an order belongs to whoever proved the phone or email it was ordered with
  const ilDay = (iso) => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleDateString('he-IL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jerusalem' }); };
  const ownedBy = (o) => { const s = LM.auth.session(); if (!s || !o.contact) return false; return s.to === U.normPhone(o.contact.phone) || s.to === String(o.contact.email || '').trim().toLowerCase(); };
  LM.client.ownedBy = ownedBy;

  /* ---------- login: a one-time code by SMS or email ---------- */
  const L = { to: '', otp: null, err: '', gerr: '' };
  LM.client.login = (target, gerr) => {
    if (gerr !== undefined) L.gerr = gerr;
    const paint = () => {
      app().innerHTML = header() + `<main class="wrap login-wrap"><section class="card login-card">
        <h1>כניסה לאזור האישי</h1>
        ${L.otp ? LM.auth.box({ ...L.otp, alt: false }) + `<button class="btn block" data-lgo style="margin-top:14px">כניסה</button>` : `
          <p class="sub">נשלח אליכם קוד חד־פעמי. בלי סיסמה.</p>
          <label class="f" for="lgTo">טלפון נייד</label>
          <input class="in ltr ${L.err ? 'err' : ''}" id="lgTo" aria-required="true" value="${esc(L.to)}" placeholder="050-0000000" autocomplete="tel" inputmode="tel">
          ${L.err ? `<p class="err-msg" role="alert">${esc(L.err)}</p>` : ''}
          <button class="btn block" data-lsend style="margin-top:14px">שליחת קוד</button>
          ${LM.auth.google.on() ? `<p class="small muted" style="text-align:center;margin:14px 0 0">או</p>
          <button type="button" class="btn ghost block" data-lgoogle style="margin-top:10px">כניסה עם Google</button>
          ${L.gerr ? `<p class="err-msg" role="alert">${esc(L.gerr)}</p>` : ''}` : ''}`}
      </section></main>` + footer();
      const box = app();
      box.querySelector('[data-lsend]')?.addEventListener('click', send);
      box.querySelector('[data-lgoogle]')?.addEventListener('click', () => { L.gerr = ''; LM.auth.google.start(target || 'my'); });
      box.querySelector('#lgTo')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') send(); });
      box.querySelector('#lgTo')?.addEventListener('input', (e) => { L.to = e.target.value; });
      box.querySelector('[data-lgo]')?.addEventListener('click', check);
      box.querySelector('#otpCode')?.addEventListener('input', (e) => { const v = e.target.value.replace(/\D/g, '').slice(0, 6); e.target.value = v; L.otp.code = v; if (v.length === 6) check(); });
      box.querySelectorAll('[data-otp]').forEach((b) => b.addEventListener('click', () => { if (b.dataset.otp === 'change') { L.otp = null; return paint(); } send(b.dataset.otp === 'sms'); }));
      (box.querySelector('#otpCode') || box.querySelector('#lgTo'))?.focus();
    };
    const send = async (sms) => {
      const raw = L.otp ? L.otp.to : ((app().querySelector('#lgTo') || {}).value || '').trim(); L.to = raw;
      const mail = raw.includes('@');
      if (mail && !L.otp) { L.err = LM.auth.google.on() ? 'הקוד נשלח רק לנייד. אפשר גם להיכנס עם Google' : 'הקוד נשלח רק לנייד'; return paint(); }
      if (mail ? !U.isMail(raw) : !U.isMobile(raw)) { L.err = 'מספר נייד, למשל 050-1234567'; return paint(); }
      const to = mail ? raw.toLowerCase() : U.normPhone(raw); L.err = '';
      try { const r = await LM.auth.send({ channel: mail ? 'email' : 'sms', to, sms: sms === true || (L.otp && L.otp.channel === 'sms') }); L.otp = { channel: r.channel || (mail ? 'email' : 'sms'), to, mock: r.mockCode || '', code: '', err: '' }; }
      catch (e) { ui.toast(sendErr(e), 'err'); }
      paint();
      if (L.otp && L.otp.channel === 'sms') LM.auth.listenSms();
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

  /* ---------- back from Google (#google-<page>): the server keeps the login for 2 minutes, the page claims it ---------- */
  LM.client.googleDone = async (target) => {
    app().innerHTML = header() + `<main class="loading"><h1 class="sr-only">מתחברים</h1><div class="spin dark"></div><p>מתחברים עם Google…</p></main>`;
    const draft = /^draft-(.+)$/.exec(target);
    // the login can be claimed once: while it is claimed, a data refresh must not paint (or claim) again
    history.replaceState(null, '', '#' + target); LM.client.gBusy = true;
    let r; try { r = await LM.auth.google.claim(draft ? draft[1] : null); } finally { LM.client.gBusy = false; }
    if (!r.ok) return LM.client.login(target, 'הכניסה עם Google לא הושלמה. אפשר לנסות שוב או להיכנס עם קוד');
    L.gerr = ''; LM.client.route();
  };

  /* ---------- the studio's second step: a 6-digit code from an authenticator app ---------- */
  // The setup QR is drawn here in the browser (vendor/qrcode.js, MIT), so the key never goes to another site.
  const loadQr = () => window.qrcode ? Promise.resolve() : new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'vendor/qrcode.js'; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
  const drawQr = async (el, text) => {
    if (!el) return;
    try { await loadQr(); } catch (e) { el.remove(); return; }
    const q = window.qrcode(0, 'M'); q.addData(text); q.make();
    const n = q.getModuleCount(), m = 4, size = n + 2 * m; let d = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c + m} ${r + m}h1v1h-1z`;
    el.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" role="img" aria-label="קוד QR להגדרת אפליקציית האימות" shape-rendering="crispEdges" style="display:block;width:100%;height:auto;background:#fff;border-radius:8px"><path fill="#000" d="${d}"/></svg>`;
  };
  const M = { setup: null, loading: false, err: '', busy: false };
  LM.client.mfa = (target) => {
    const enroll = LM.data.mfa === 'enroll';
    const paint = () => {
      const s = M.setup;
      app().innerHTML = header() + `<main class="wrap login-wrap"><section class="card login-card">
        <h1>${enroll ? 'הגדרת אימות דו־שלבי לסטודיו' : 'כניסה לסטודיו'}</h1>
        ${enroll ? (s ? `<ol class="sub" style="padding-inline-start:18px;margin:0 0 12px">
            <li>פתחו אפליקציית אימות (Google Authenticator, Microsoft Authenticator או אחרת) והוסיפו חשבון.</li>
            <li>סרקו את הקוד:<div data-mqr style="margin:8px 0;width:200px;max-width:100%"></div></li>
            <li><a href="${esc(s.uri)}">פתיחה באפליקציה</a>, או הקלדה של המפתח: <b class="ltr" dir="ltr" style="word-break:break-all">${esc(s.secret.replace(/(.{4})/g, '$1 ').trim())}</b> <button type="button" class="link" data-mcopy>העתקה</button></li>
            <li>הקלידו כאן את הקוד בן 6 הספרות שהאפליקציה מציגה.</li></ol>
            <p class="sub" style="margin:0 0 12px">כבר הוספתם LifeMovie לאפליקציה קודם? מחקו שם את הרשומות הישנות של LifeMovie והוסיפו אותה מחדש מהמפתח שכאן. המפתח לא משתנה אם מרעננים את הדף.</p>` : `<p class="sub">מכינים את ההגדרה…</p>`)
          : `<p class="sub">הקלידו את הקוד בן 6 הספרות מאפליקציית האימות.</p>`}
        <label class="f" for="mfaCode">קוד מהאפליקציה</label>
        <input class="in otp-in ltr ${M.err ? 'err' : ''}" id="mfaCode" inputmode="numeric" autocomplete="one-time-code" placeholder="••••••" aria-required="true" maxlength="6">
        ${M.err ? `<p class="err-msg" role="alert">${esc(M.err)}</p>` : ''}
        <button class="btn block" data-mgo style="margin-top:14px" ${M.busy || (enroll && !s) ? 'disabled' : ''}>כניסה לסטודיו</button>
      </section></main>` + footer();
      const box = app();
      box.querySelector('[data-mcopy]')?.addEventListener('click', () => ui.copy(M.setup.secret));
      if (s) drawQr(box.querySelector('[data-mqr]'), s.uri);
      box.querySelector('#mfaCode')?.addEventListener('input', (e) => { const v = e.target.value.replace(/\D/g, '').slice(0, 6); e.target.value = v; if (v.length === 6) go(); });
      box.querySelector('[data-mgo]')?.addEventListener('click', go);
      box.querySelector('#mfaCode')?.focus();
    };
    const go = async () => {
      const code = ((app().querySelector('#mfaCode') || {}).value || '').replace(/\D/g, '');
      if (code.length !== 6 || M.busy) return;
      M.busy = true; const r = await LM.data.mfaVerify(code).catch(() => ({ ok: false, reason: 'server' })); M.busy = false;
      if (r.ok) return;
      if (r.reason === 'login') { LM.data.mfa = 'login'; M.err = ''; return LM.client.login(target); }
      M.err = r.reason === 'tries' ? 'יותר מדי ניסיונות. נסו שוב בעוד רבע שעה' : r.reason === 'setup' ? 'ההגדרה פגה. רעננו את הדף והתחילו שוב' : r.reason === 'wrong' ? (enroll ? 'הקוד לא נכון. ודאו שהקוד מגיע מהרשומה של LifeMovie שהוספתם מהמפתח שבדף הזה' : 'הקוד לא נכון') : 'משהו השתבש. נסו שוב';
      paint();
    };
    M.err = '';
    if (enroll && !M.setup && !M.loading) {
      M.loading = true; // one secret per visit, even if the page draws again meanwhile
      LM.data.mfaSetup().then((s) => { M.setup = s; paint(); }).catch((e) => {
        if (e && e.code === 'exists') { LM.data.mfa = 'need'; return LM.client.mfa(target); }
        if (e && e.status === 403) { LM.data.mfa = 'login'; return LM.client.login(target); }
        M.err = 'משהו השתבש. רעננו את הדף'; paint();
      });
    }
    paint();
  };

  /* ---------- tracking ---------- */
  /* ---- revision requests: the customer writes changes one by one while watching, then sends them as one round ----
     The list waits in this browser (per order and version) until it is sent, so leaving the page loses nothing. */
  const RVF = {}; // per order: the form being filled { t: seconds, text }
  const rvKey = (o, cur) => `lm-rvd-${o.id}-${cur ? cur.id : ''}`;
  const rvLoad = (o, cur) => { try { const a = JSON.parse(localStorage.getItem(rvKey(o, cur)) || '[]'); return Array.isArray(a) ? a.filter((x) => x && typeof x.text === 'string').slice(0, 20) : []; } catch (e) { return []; } };
  const rvSave = (o, cur, list) => { try { if (list.length) localStorage.setItem(rvKey(o, cur), JSON.stringify(list)); else localStorage.removeItem(rvKey(o, cur)); } catch (e) { /* private mode */ } };
  const mmss = (t) => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
  const rounds = (o, pk) => { const allowed = (+pk.revisions || 0) + (+o.extraRounds || 0); const used = U.vals(o.revisions).length; return { allowed, used, left: Math.max(0, allowed - used) }; };
  const roundPrice = (pk) => { const v = +(pk && pk.roundPrice); return v > 0 ? Math.round(v) : 0; };
  function revPanel(o, cur, pk) {
    const r = rounds(o, pk); const list = rvLoad(o, cur); const f = RVF[o.id] || (RVF[o.id] = { t: 0, text: '' });
    const price = roundPrice(pk); const canBuy = !r.left && price && LM.data.buyRound;
    const items = list.map((x, i) => `<li><button type="button" class="rv-at" dir="ltr" data-rvseek="${i}" title="מעבר לרגע הזה בסרט">${esc(x.time)}</button><p dir="rtl">${U.bidi(x.text)}</p><span class="rv-ops"><button type="button" class="link small" data-rvedit="${i}">עריכה</button><button type="button" class="link small" data-rvdel="${i}">הסרה</button></span></li>`).join('');
    return `<section class="rv-panel" id="rvPanel" aria-labelledby="rvH">
      <h3 class="as-h4" id="rvH">יש לכם תיקונים?</h3>
      <p class="small muted">${r.left ? `הוסיפו כמה תיקונים שתרצו, אחד אחד. כשתסיימו לחצו "סיימתי, שלח לתיקון", וכל הרשימה תישלח יחד כסבב תיקונים אחד. נותרו ${r.left} מתוך ${r.allowed} סבבים.` : `ניצלתם את ${r.allowed === 1 ? 'סבב התיקונים' : `כל ${r.allowed} סבבי התיקונים`} בחבילה.`}</p>
      ${r.left ? `<div class="rv-form">
        <div class="rv-tm"><span class="small">הרגע בסרט</span><div class="tm" dir="ltr" role="group" aria-label="הרגע בסרט, דקות ושניות">
          <button type="button" class="icon-btn" data-rvstep="-1" aria-label="שנייה אחורה">−</button>
          <input class="in" id="rvMin" inputmode="numeric" maxlength="2" value="${Math.floor(f.t / 60)}" aria-label="דקות">
          <b>:</b>
          <input class="in" id="rvSec" inputmode="numeric" maxlength="2" value="${String(f.t % 60).padStart(2, '0')}" aria-label="שניות">
          <button type="button" class="icon-btn" data-rvstep="1" aria-label="שנייה קדימה">+</button></div>
          <span class="tiny muted">מתעדכן לפי המקום שבו עצרתם את הסרט</span></div>
        <label class="f" for="rvNew">מה לשנות ברגע הזה?</label>
        <textarea class="in" id="rvNew" placeholder="לדוגמה: השם של הדוד כתוב לא נכון">${esc(f.text)}</textarea>
        <button type="button" class="btn sm" data-rvadd style="margin-top:8px" ${list.length >= 20 ? 'disabled' : ''}>${ic('plus', 's')} הוספה לרשימה</button>
      </div>
      ${list.length ? `<h4 class="small" style="margin-top:16px">הרשימה שלכם · ${list.length === 1 ? 'תיקון אחד' : list.length + ' תיקונים'}</h4><ol class="rv-ol">${items}</ol>` : ''}
      <button type="button" class="btn gold block" data-rvsend style="margin-top:14px" ${list.length ? '' : 'disabled'}>${ic('send', 's')} סיימתי, שלח לתיקון${list.length ? ` (${list.length})` : ''}</button>`
      : canBuy ? `<button type="button" class="btn block" data-buyround style="margin-top:10px">${ic('plus', 's')} קניית סבב תיקונים נוסף · ${U.money(price)}</button>` : ''}
    </section>`;
  }

  // a small mic next to a field: record how a name or a word sounds (optional, up to C.voiceMax seconds)
  const micOk = () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder) && (LM.data.mode !== 'cloud' || !!(LM.auth.session() && LM.data.assets));
  function mic(key, tip) {
    if (!micOk()) return '';
    const v = (W.o.voices || {})[key]; tip = tip || 'להקליט איך מבטאים';
    if (W.rec && W.rec.key === key) return `<button type="button" class="mic on" data-micstop="${key}" aria-label="עצירת ההקלטה"><i></i><span id="micT">0</span>/${C.voiceMax}</button>`;
    if (v && v.url) return `<span class="mic-has"><audio controls preload="none" src="${esc(U.safeUrl(v.url))}" aria-label="${esc(C.voiceLabel(key))}"></audio><button type="button" class="mic x" data-micdel="${key}" aria-label="מחיקת ההקלטה" title="מחיקת ההקלטה">×</button></span>`;
    return `<button type="button" class="mic" data-mic="${key}" title="${tip}" aria-label="${tip}">${ic('mic', 's')}</button>`;
  }
  const lab = (forId, text, key, tip) => `<div class="f-row"><label class="f" for="${forId}">${text}</label>${mic(key, tip)}</div>`;
  async function micStart(key) {
    if (W.rec) return;
    // the first recording asks once for the speaker's consent (consent_voice_recording); it is saved on the order with its time and version
    if (!consented(W.o, 'voice_recording')) {
      if (!(await ui.confirm('לפני ההקלטה', 'מי שמדבר בהקלטה הסכים שהיא תשמש להפקת הסרט. ידוע לי שרק צוות הסטודיו מאזין לה, שהיא לא מועלית לכלי בינה מלאכותית, שלא ייעשה ממנה שיבוט קול, ושהיא נמחקת עם שאר החומרים.', 'מאשר/ת, להקליט'))) return;
      setConsent(W.o, 'voice_recording', true); if (W.created) save(['consents'], true);
    }
    let stream; try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch (e) { ui.toast('אין גישה למיקרופון. אפשר לאשר אותה בהגדרות הדפדפן', 'err'); return; }
    const mt = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/webm'].find((t) => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t)) || '';
    let rec; try { rec = new MediaRecorder(stream, mt ? { mimeType: mt } : undefined); } catch (e) { stream.getTracks().forEach((t) => t.stop()); ui.toast('ההקלטה לא נתמכת בדפדפן הזה', 'err'); return; }
    const chunks = []; const R = { key, rec, t0: Date.now() }; W.rec = R;
    rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    rec.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop()); clearInterval(R.iv); W.rec = null;
      const dur = Math.round((Date.now() - R.t0) / 1000); const type = String(rec.mimeType || mt || 'audio/webm').split(';')[0];
      const blob = new Blob(chunks, { type });
      if (!blob.size || dur < 1) { redraw(); return; }
      await micSave(key, blob, type, Math.min(dur, C.voiceMax));
    };
    rec.start(250);
    R.iv = setInterval(() => { const sec = Math.floor((Date.now() - R.t0) / 1000); const el = document.getElementById('micT'); if (el) el.textContent = sec; if (sec >= C.voiceMax && rec.state === 'recording') rec.stop(); }, 250);
    redraw();
  }
  async function micSave(key, blob, type, dur) {
    const ext = type.includes('mp4') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm';
    const file = new File([blob], `voice-${key}.${ext}`, { type });
    try {
      const r = await LM.storage.putFile(file); const old = (W.o.voices || {})[key];
      const v = { id: key, key, url: r.url, assetId: r.assetId || null, dur, type, at: U.now() };
      W.o.voices = { ...(W.o.voices || {}), [key]: v };
      if (!W.created) await save(null, true); else await LM.data.patch(LM.data.uid, W.o.id, { voices: { [key]: v }, ...(W.edit ? { clientUpdatedAt: U.now() } : {}) });
      if (old && old.assetId) LM.storage.remove(old.assetId);
      ui.toast('ההקלטה נשמרה');
    } catch (e) { console.error(e); ui.toast('ההקלטה לא נשמרה. נסו שוב', 'err'); }
    redraw();
  }
  async function micDel(key) {
    const old = (W.o.voices || {})[key]; if (!old) return;
    W.o.voices = { ...W.o.voices, [key]: null };
    try { if (W.created) await LM.data.patch(LM.data.uid, W.o.id, { voices: { [key]: null } }); if (old.assetId) LM.storage.remove(old.assetId); } catch (e) { console.error(e); }
    redraw();
  }

  // what helps write the song: six plain questions, all optional; a tap picks and a second tap clears
  function songBriefForm(o) {
    const B = C.songBrief; const st = o.style; const inst = st.songVoice === 'none';
    const row = (k, ids) => `<div class="sb-row"><span class="f" id="sbl-${k}">${B[k].label}</span><div class="pick-grid" role="group" aria-labelledby="sbl-${k}">${B[k].opts.filter((x) => !ids || ids.includes(x[0])).map((x) => `<button type="button" class="pick" data-sb="${k}" data-v="${x[0]}" aria-pressed="${st[k] === x[0]}">${x[1]}</button>`).join('')}</div></div>`;
    const field = (k, label, ph, max, area, key) => `${key ? `<div class="f-row" style="margin-top:10px"><label class="f" for="sb-${k}">${label}</label>${mic(key)}</div>` : `<label class="f" for="sb-${k}" style="margin-top:10px">${label}</label>`}${area ? `<textarea class="in" id="sb-${k}" data-bind="style.${k}" rows="3" maxlength="${max}" placeholder="${ph}">${esc(st[k] || '')}</textarea>` : `<input class="in" id="sb-${k}" data-bind="style.${k}" maxlength="${max}" value="${esc(st[k] || '')}" placeholder="${ph}">`}`;
    return `<div class="st-sec"><h4>השיר המקורי: עזרו לנו לכתוב אותו <span class="muted small" style="font-weight:400">(הכול לא חובה)</span></h4>
      ${row('songGenre')}${st.songGenre === 'other' ? `<input class="in" id="sb-songGenreOther" data-bind="style.songGenreOther" maxlength="80" aria-label="איזה סגנון" placeholder="איזה סגנון? למשל: ג'אז, רגאיי, כמו שירי ארץ ישראל" value="${esc(st.songGenreOther || '')}" style="margin-top:8px">` : ''}${row('songVoice')}${row('songMood', C.songMoodsFor(o))}
      ${inst ? '' : field('songStories', 'למי השיר, ו-2-3 רגעים שתרצו שיסופרו בו', 'למשל: מהילדים לאמא. הטיול לאילת, הדירה הראשונה, הלידה של הנכדה', 1200, true)
        + field('songBrief', 'שמות ומילים שחייבים להופיע', 'שמות, כינויים, משפט שאומרים תמיד', 800, true, 'song')
        + field('songAvoid', 'משהו שלא להכניס?', 'נושא רגיש, שם, מילה', 300)}
    </div>`;
  }

  LM.client.track = (oid) => {
    const o = S.mine.find((x) => x.id === oid);
    if (!o) { app().innerHTML = header() + `<main class="loading">${S.mineLoaded ? `<div class="empty"><h1 class="as-h3">ההזמנה לא נמצאה</h1><p>ייתכן שהיא שייכת לחשבון אחר.</p><a class="btn" href="#my" style="margin-top:14px">ההזמנות שלי</a></div>` : '<h1 class="sr-only">טוען את ההזמנה</h1><div class="spin dark"></div>'}</main>`; return; }
    if (o.status === 'draft') { location.hash = '#draft-' + o.id; return; }
    if (!ownedBy(o)) { app().innerHTML = header() + `<main class="loading"><div class="empty"><h1 class="as-h3">ההזמנה לא שייכת לחשבון הזה</h1><p>התחברו עם הטלפון או המייל שאיתם הוזמן הסרט.</p><button class="btn" data-relog style="margin-top:14px">כניסה עם פרטים אחרים</button></div></main>`; app().querySelector('[data-relog]').onclick = () => { LM.auth.logout(); LM.client.login('track-' + oid); }; return; }
    const si = C.stepIndex(o.status); const c = LM.completeness(o); const ev = C.events.find((e) => e.id === (o.event && o.event.type));
    const reqs = U.sortBy(U.vals(o.requests), 'at', -1); const open = reqs.filter((r) => r.status === 'open');
    const versions = U.sortBy(LM.flow.sentVersions(o), 'n', -1); const cur0 = o.delivery && o.delivery.versions && o.delivery.versions[o.delivery.current]; const cur = cur0 && cur0.sent !== false ? cur0 : null;
    const pk = LM.pkg(o.pkg, S.cfg) || { revisions: 1 };
    const myRevs = U.sortBy(U.vals(o.revisions), 'at', -1);
    const days = o.event && o.event.date ? U.daysUntil(o.event.date) : null;
    const paid = !!(o.payment && o.payment.status === 'paid');
    const canEdit = paid && ['new', 'materials', 'script'].includes(o.status);
    const building = canEdit && !o.materialsSubmittedAt;
    const TR = C.isTribute(o); const gh = (t) => U.g(o.hero, t);
    const photosN = U.vals(o.photos).length; const keepDays = (S.cfg.retentionDays || 30) + (C.isTribute(o) ? 14 : 0); const keepUntil = o.deliveredAt ? U.addDays(String(o.deliveredAt).slice(0, 10), keepDays) : null; // a tribute keeps 14 days more (terms 7.4)
    const msgs = U.sortBy(U.vals(o.outbox), 'at', -1);
    // what the customer has not seen yet on this device; the first visit marks only the newest update
    const seenKey = 'lm-seen-' + o.id; let seen = SEEN[o.id];
    if (seen === undefined) { try { seen = localStorage.getItem(seenKey); } catch (e) { seen = null; } if (seen == null && msgs.length) seen = String(msgs[1] ? msgs[1].at : ''); SEEN[o.id] = seen; }
    const fresh = seen == null ? 0 : msgs.filter((m) => String(m.at || '') > seen).length;
    if (msgs.length) { try { localStorage.setItem(seenKey, String(msgs[0].at || '')); } catch (e) { /* private mode */ } }
    const explain = {
      new: 'ההזמנה אצלנו. הצוות עובר על החומרים ויתחיל בתסריט בימים הקרובים.', materials: 'כדי להתחיל להפיק אנחנו צריכים עוד כמה דברים קטנים. ריכזנו אותם כאן למטה.',
      script: 'אנחנו כותבים את התסריט על בסיס הסיפור שלכם. עוד אפשר להוסיף תמונות וסיפורים.', production: 'שחזור, הנפשה, קריינות ומוזיקה. נעדכן כשהגרסה הראשונה מוכנה.',
      review: 'הגרסה מוכנה לצפייה. אפשר לאשר או לבקש תיקונים.', revision: 'קיבלנו את ההערות ואנחנו מתקנים. נעדכן כשהגרסה החדשה תעלה.', delivered: TR ? 'הסרט מוכן ומאושר.' : 'הסרט מוכן ומאושר. מזל טוב!', archived: 'הסרט נמסר. הקובץ זמין להורדה.',
    }[o.status];
    app().innerHTML = header() + `
    <main class="trk-page"><div class="trk-head"><div class="wrap">
      <a href="#my" class="small" style="color:#c9cddd;text-decoration:none">${ic('right', 's')} ההזמנות שלי</a>
      <h1 style="margin-top:10px">${o.hero && (o.hero.nickname || o.hero.name) ? (TR ? gh('הסרט {לזכרו|לזכרה|לזכרם} של ') : 'הסרט של ') + esc(o.hero.nickname || o.hero.name) : 'הסרט שלכם'}</h1>
      <div class="meta"><span>${esc(ev ? (o.event.type === 'other' ? o.event.custom : ev.label) : '')}${TR && memLabel(o) ? ' · ' + esc(memLabel(o)) : ''}</span>${o.event && o.event.date ? `<span>${ic('cal', 's')} ${U.fmtDay(o.event.date)}${days != null && days >= 0 ? ` · עוד ${days} ימים` : ''}</span>` : ''}<span>הזמנה ${U.ltr(o.code)}</span></div>
    </div></div>
    <div class="wrap trk-main">
      <div class="stack" style="margin:0">
        <section class="card">
          <div class="row between"><h2 class="as-h3">${esc(C.status[o.status].client)}</h2>${o.deadline && si < 5 ? `<span class="small muted">מסירה משוערת: ${U.fmtShort(o.deadline)}</span>` : ''}</div>
          <div class="stepper" role="list" aria-label="שלבי ההזמנה">${C.clientSteps.map((s, i) => `<div role="listitem" class="${i < si ? 'done' : i === si ? 'cur' : ''}" ${i === si ? 'aria-current="step"' : ''}><i></i><span>${s.label}</span><span class="sr-only">${i < si ? ' (הושלם)' : i === si ? ' (השלב הנוכחי)' : ''}</span></div>`).join('')}</div>
          <p class="muted" style="margin-top:8px">${esc(building ? 'התשלום התקבל. אחרי שתשלימו את הסיפור והתמונות, הסטודיו מתחיל לעבוד.' : explain || '')}</p>
          ${o.status === 'production' && o.productionAt ? `<p class="small" style="margin-top:6px">הסרט בהפקה מ־${ilDay(o.productionAt)}.</p>` : ''}
        </section>

        ${building ? `<section class="card build-cta"><h2 class="as-h3">${ic('film')} ממשיכים לבנות את הסרט</h2><p class="muted" style="margin:6px 0 14px">התשלום התקבל. נשארו הסיפור והתמונות. הכול נשמר אוטומטית, ואפשר לעצור ולהמשיך בכל זמן.</p><a class="btn gold block" href="#edit-${esc(o.id)}-${LM.client.STEP.story}">השלמת הסיפור והתמונות ${ic('left', 's')}</a></section>` : ''}

        ${open.length && !building ? `<section class="card" id="reqs"><h2 class="as-h3" style="margin-bottom:12px">${ic('bell')} הסטודיו מבקש ממך</h2>
          ${open.map((r) => `<div class="req"><p dir="rtl">${U.bidi(r.text)}</p>
            <div class="row" style="margin-top:12px">
              ${r.kind === 'photos' ? `<span class="btn sm" data-for="rq-${esc(r.id)}" role="button" tabindex="0">${ic('upload', 's')} העלאת תמונות</span><input type="file" id="rq-${esc(r.id)}" class="sr" tabindex="-1" aria-label="העלאת תמונות" accept="image/*" multiple data-rqup="${esc(r.id)}">` : ''}
              ${r.kind === 'story' ? `<a class="btn sm" href="#edit-${esc(o.id)}-${LM.client.STEP.story}">${ic('edit', 's')} השלמת הסיפור</a>` : ''}
              <button class="btn sm ghost" data-reply="${esc(r.id)}">${r.kind === 'other' ? 'תשובה' : 'הוספת הערה'}</button>
              <button class="btn sm ghost" data-done="${esc(r.id)}">${ic('check', 's')} טופל</button>
            </div></div>`).join('')}
          <button class="btn gold block" style="margin-top:14px" data-alldone>סיימתי להשלים, אפשר להתחיל</button>
        </section>` : ''}

        ${cur ? `<section class="card" id="film">
          <div class="row between" style="margin-bottom:12px"><h2 class="as-h3">${ic('film')} ${esc(cur.name || 'הסרט')}</h2>${versions.length > 1 ? `<span class="badge mute">${versions.length} גרסאות</span>` : ''}</div>
          <div class="player"><video controls playsinline preload="metadata"  src="${esc(U.safeUrl(cur.url))}" id="vid"></video></div>
          ${cur.note ? `<p class="small muted" style="margin-top:10px">מהסטודיו: ${esc(cur.note)}</p>` : ''}
          ${o.status === 'review' ? `<div class="row" style="margin-top:14px"><button class="btn gold grow" data-approve>${ic('check', 's')} מאשרים את הסרט</button></div>${revPanel(o, cur, pk)}` : ''}
          ${o.status === 'revision' ? `<div class="notice warn" style="margin-top:12px">${ic('clock', 's')}<span>בקשת התיקון התקבלה. נעדכן כשהגרסה המתוקנת מוכנה.</span></div>` : ''}
          ${['delivered', 'archived'].includes(o.status) ? `<div class="row" style="margin-top:14px"><button class="btn gold grow" data-dl>${ic('download', 's')} הורדת הסרט</button></div><p class="small muted" style="margin-top:8px">הקישור פרטי. שמרו את הקובץ אצלכם: החומרים יימחקו ${keepDays} יום אחרי המסירה.</p>` : ''}
        </section>` : ''}

        ${songCard(o, paid)}

        ${['delivered', 'archived'].includes(o.status) && photosN && !o.materialsDeletedAt ? `<section class="card ${TR ? 'keep-card' : ''}"><h2 class="as-h3">${ic('photo')} התמונות המקוריות</h2>
          <p class="muted" style="margin:6px 0 14px">${TR ? 'לפני שהחומרים יימחקו, אפשר לשמור אצלכם את כל התמונות שהמשפחה העלתה.' : 'אפשר לשמור אצלכם את כל התמונות שהעליתם, לפני שהן יימחקו.'} ${keepUntil ? `החומרים יימחקו אוטומטית ב־${U.fmtDay(keepUntil)}.` : ''}</p>
          <button class="btn ${TR ? 'gold' : 'ghost'} block" data-zipme>${ic('download', 's')} הורדת ${photosN} התמונות המקוריות (ZIP)</button></section>` : ''}

        ${!['delivered', 'archived'].includes(o.status) ? `<section class="card">
          <div class="row between"><h2 class="as-h3">החומרים שלכם</h2><span class="small">${c.score}%</span></div>
          <div class="meter ${c.score === 100 ? 'ok' : ''}" style="margin:10px 0 14px"><i style="width:${c.score}%"></i></div>
          <ul class="chk">${c.items.map((i) => `<li class="${i.ok ? 'y' : 'n'}"><span class="dot">${i.ok ? ic('check', 's') : '!'}</span><span>${esc(i.label)}${!i.ok && i.hint ? ` <span class="muted small">· ${esc(i.hint)}</span>` : ''}</span></li>`).join('')}</ul>
          ${canEdit ? `<div class="row" style="margin-top:16px"><a class="btn sm" href="#edit-${esc(o.id)}-${LM.client.STEP.photos}">${ic('photo', 's')} תמונות וחומרים</a><a class="btn sm ghost" href="#edit-${esc(o.id)}-${LM.client.STEP.story}">${ic('edit', 's')} הסיפור, האירוע והסגנון</a></div>` : '<p class="small muted" style="margin-top:12px">ההפקה בעיצומה, ולכן החומרים נעולים לעריכה. צריכים לשנות משהו? כתבו לנו דרך בקשת התיקון.</p>'}
        </section>` : ''}
      </div>

      <aside class="stack" style="margin:0">
        <section class="card upd-card"><h2 class="as-h3">עדכונים מהסטודיו${fresh ? ` <span class="badge gold">${fresh} ${fresh === 1 ? 'חדש' : 'חדשים'}</span>` : ''}</h2>
          ${LM.updates.list(msgs, { show: 3, seenAt: seen, empty: 'עוד אין עדכונים. נכתוב לכם כאן על כל שלב בהפקה.' })}
        </section>
        ${myRevs.length ? `<section class="card"><h2 class="as-h3">התיקונים ששלחתם</h2>${myRevs.map((r, ri) => { const its = Array.isArray(r.items) && r.items.length ? r.items : [{ time: r.time, text: r.text }]; return `<div class="rv-sent"><div class="row between"><b class="small">סבב ${myRevs.length - ri} · ${U.fmtTime(r.at)}</b><span class="badge ${r.status === 'done' ? 'ok' : 'warn'}">${r.status === 'done' ? 'טופל' : 'בטיפול'}</span></div><ol class="rv-ol">${its.map((x) => `<li>${x.time ? `<span class="rv-at" dir="ltr">${esc(x.time)}</span>` : ''}<p dir="rtl">${U.bidi(x.text)}</p></li>`).join('')}</ol></div>`; }).join('')}</section>` : ''}
        <section class="card"><h2 class="as-h3" style="margin-bottom:10px">ההזמנה</h2>
          <dl class="kv"><dt>חבילה</dt><dd>${esc(pk.name || '')}</dd><dt>סכום</dt><dd>${U.money(o.payment && o.payment.amount)}</dd><dt>תשלום</dt><dd>${!o.payment ? '—' : o.payment.status === 'pending' ? '<span class="badge warn">ממתין לתשלום</span>' : '<span class="badge ok">שולם</span>'}</dd><dt>מספר הזמנה</dt><dd>${U.ltr(o.code || '')}</dd>${o.payment && o.payment.ref ? `<dt>אסמכתת תשלום</dt><dd>${U.ltr(o.payment.ref)}</dd>` : ''}</dl>
          ${paid && !['delivered', 'archived'].includes(o.status) ? (o.cancelRequestedAt ? `<p class="small" style="margin-top:10px;color:var(--ok)">בקשת הביטול התקבלה (${U.fmtShort(String(o.cancelRequestedAt).slice(0, 10))}). נחזור אליך עם פרטי ההחזר, וההחזר יגיע לאמצעי התשלום תוך 14 יום.</p>` : '<button class="link small" style="margin-top:10px" data-cancelreq>ביטול הזמנה</button>') : ''}
        </section>
        ${o.txDoc ? `<section class="card"><h2 class="as-h3" style="margin-bottom:6px">${ic('doc')} מסמך פרטי העסקה</h2><details><summary class="small">הצגת המסמך</summary><div class="txdoc" dir="rtl">${esc(LM.client.txText(o.txDoc))}</div></details></section>` : ''}
        <section class="card"><h2 class="as-h3" style="margin-bottom:10px">פרטיות</h2><p class="small muted">התמונות והסיפור נגישים רק לכם ולצוות ההפקה, ונמחקים אוטומטית ${keepDays} יום אחרי המסירה. לפני כן אפשר להוריד את התמונות המקוריות.</p>
          ${o.deleteRequestedAt ? '<p class="small" style="margin-top:8px;color:var(--ok)">בקשת המחיקה התקבלה ותטופל.</p>' : '<button class="link small" style="margin-top:8px" data-delreq>בקשה למחיקת החומרים עכשיו</button>'}</section>
      </aside>
    </div></main>` + footer();
    bindTrack(o);
  };

  // the song for the film: heard and approved here before it goes into the film
  function songCard(o, paid) {
    if (!paid || !LM.flow.hasSong(o)) return '';
    const sg = LM.flow.song(o);
    if (!sg.cur) return ['delivered', 'archived'].includes(o.status) ? '' : `<section class="card" id="song"><h2 class="as-h3">${ic('music')} השיר לסרט</h2><p class="muted" style="margin-top:6px">כשהשיר יהיה מוכן נשלח אותו לכאן, כדי שתשמעו ותאשרו אותו לפני שנשלב אותו בסרט.</p></section>`;
    const c = sg.cur;
    return `<section class="card" id="song"><div class="row between" style="margin-bottom:10px"><h2 class="as-h3">${ic('music')} השיר לסרט</h2>${sg.versions.filter((v) => v.sent === true).length > 1 ? `<span class="badge mute">גרסה ${esc(String(c.n))}</span>` : ''}</div>
      <audio controls preload="metadata" src="${esc(U.safeUrl(c.url))}" style="width:100%"></audio>
      ${c.note ? `<p class="small muted" style="margin-top:10px">מהסטודיו: ${esc(c.note)}</p>` : ''}
      ${sg.state === 'review' ? `<div class="row" style="margin-top:14px"><button class="btn gold grow" data-songok>${ic('check', 's')} מאשרים את השיר</button>${sg.left ? `<button class="btn ghost" data-songfix>${ic('edit', 's')} מבקשים שינוי</button>` : ''}</div>
        <p class="tiny muted" style="margin-top:8px">${sg.left ? `אפשר לבקש עד ${sg.left === 1 ? 'שינוי אחד נוסף' : sg.left + ' שינויים'} בשיר.` : 'השתמשתם בכל בקשות השינוי בשיר. לשאלות אפשר לכתוב לנו.'}</p>` : ''}
      ${sg.state === 'changes' ? `<div class="notice warn" style="margin-top:12px">${ic('clock', 's')}<span>ביקשתם שינוי: "${esc(sg.open.text.slice(0, 200))}". נעדכן כאן כשהגרסה החדשה מוכנה.</span></div>` : ''}
      ${sg.state === 'approved' ? `<div class="notice" style="margin-top:12px;background:var(--okBg);color:var(--ok)">${ic('check', 's')}<span>אישרתם את השיר. הוא ייכנס לסרט.</span></div>` : ''}
    </section>`;
  }

  function bindTrack(o) {
    const root = app().querySelector('main'); const p = (patch) => LM.data.patch(LM.data.uid, o.id, patch);
    const pk = LM.pkg(o.pkg, S.cfg) || { revisions: 1 }; const cur0 = o.delivery && o.delivery.versions && o.delivery.versions[o.delivery.current]; const cur = cur0 && cur0.sent !== false ? cur0 : null;
    const vid = root.querySelector('#vid');
    const rvForm = () => RVF[o.id] || (RVF[o.id] = { t: 0, text: '' });
    const maxT = () => (vid && Number.isFinite(vid.duration) && vid.duration > 0 ? Math.floor(vid.duration) : 99 * 60 + 59);
    const clampT = (t) => Math.max(0, Math.min(maxT(), Math.floor(+t || 0)));
    const showT = () => { const f = rvForm(); const m = root.querySelector('#rvMin'), sEl = root.querySelector('#rvSec'); if (m) m.value = Math.floor(f.t / 60); if (sEl) sEl.value = String(f.t % 60).padStart(2, '0'); };
    const readT = () => { const m = root.querySelector('#rvMin'), sEl = root.querySelector('#rvSec'); if (!m || !sEl) return; const f = rvForm(); f.t = clampT((parseInt(m.value, 10) || 0) * 60 + Math.min(59, parseInt(sEl.value, 10) || 0)); showT(); };
    const rvRefresh = () => { const el = root.querySelector('#rvPanel'); if (el && o.status === 'review') el.outerHTML = revPanel(o, cur, pk); };
    if (vid) { const sync = () => { if (!root.querySelector('#rvMin')) return; rvForm().t = clampT(vid.currentTime); showT(); }; vid.addEventListener('pause', sync); vid.addEventListener('seeked', () => { if (vid.paused) sync(); }); }
    root.addEventListener('input', (e) => {
      const t = e.target;
      if (t.id === 'rvMin' || t.id === 'rvSec') t.value = t.value.replace(/\D/g, '').slice(0, 2);
      if (t.id === 'rvNew') { rvForm().text = t.value; t.classList.remove('err'); }
    });
    root.addEventListener('focusout', (e) => { if (e.target.id === 'rvMin' || e.target.id === 'rvSec') readT(); });
    root.addEventListener('keydown', (e) => { if ((e.target.id === 'rvMin' || e.target.id === 'rvSec') && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); readT(); const f = rvForm(); f.t = clampT(f.t + (e.key === 'ArrowUp' ? 1 : -1)); showT(); } });
    root.addEventListener('change', async (e) => {
      const t = e.target; if (!t.dataset.rqup) return;
      const files = Array.from(t.files || []); if (!files.length) return;
      const label = root.querySelector(`[data-for="${t.id}"]`); label.innerHTML = '<span class="spin"></span> מעלים…';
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
      if (d.songok != null) {
        if (!(await ui.confirm('לאשר את השיר?', 'אחרי האישור נשלב את השיר בסרט, ולא יהיה אפשר לבקש בו שינויים.', 'מאשרים'))) return;
        b.disabled = true; try { await p(LM.flow.approveSong(o)); ui.toast('תודה! השיר אושר'); } catch (err) { b.disabled = false; ui.toast('האישור לא נשלח. נסו שוב', 'err'); }
      }
      if (d.songfix != null) {
        const m = ui.modal(`<div class="mh"><h3>מה לשנות בשיר?</h3><button class="icon-btn" data-close aria-label="סגירה">${ic('x')}</button></div><p class="small muted" style="margin-bottom:8px">כתבו בכמה מילים, למשל: קצב איטי יותר, בלי תופים, להזכיר את השם בפזמון.</p><textarea class="in" id="sgtext" maxlength="2000" aria-label="מה לשנות בשיר"></textarea><div class="row" style="margin-top:14px;justify-content:flex-end"><button class="btn" id="sgsend">שליחה לסטודיו</button></div>`);
        m.el.querySelector('#sgsend').onclick = async (ev2) => { const v = m.el.querySelector('#sgtext').value.trim(); if (!v) return; ev2.target.disabled = true; try { await p(LM.flow.songNote(o, v)); m.close(); ui.toast('הבקשה נשלחה לסטודיו'); } catch (err) { ev2.target.disabled = false; ui.toast('השליחה נכשלה. נסו שוב', 'err'); } };
      }
      if (d.alldone != null) { await p(LM.flow.clientDone(o)); ui.toast('מעולה! הסטודיו קיבל עדכון'); }
      if (d.approve != null) { const pend = rvLoad(o, cur).length; if (await ui.confirm('לאשר את הסרט?', (pend ? `ברשימה שלכם ${pend === 1 ? 'תיקון אחד שלא נשלח' : pend + ' תיקונים שלא נשלחו'}, והם לא יישלחו. ` : '') + 'אחרי האישור הסרט יהיה זמין להורדה, וההפקה תיסגר.', 'כן, מאשרים')) { rvSave(o, cur, []); await p(LM.flow.approve(o, S.cfg)); ui.toast(C.isTribute(o) ? 'הסרט אושר ומוכן להורדה' : 'מזל טוב! הסרט מאושר ומוכן להורדה'); } }
      if (d.rvstep) { const f = rvForm(); f.t = clampT(f.t + +d.rvstep); showT(); }
      if (d.rvadd != null) {
        const f = rvForm(); readT(); const ta = root.querySelector('#rvNew'); f.text = ta.value; const text = f.text.trim();
        if (!text) { ta.classList.add('err'); ta.focus(); return; }
        const list = rvLoad(o, cur); if (list.length >= 20) return;
        list.push({ t: f.t, time: mmss(f.t), text: text.slice(0, 2000) }); list.sort((a, b) => (+a.t || 0) - (+b.t || 0)); rvSave(o, cur, list); f.text = '';
        rvRefresh(); root.querySelector('#rvNew')?.focus(); ui.toast(`נוסף לרשימה (${list.length})`);
      }
      if (d.rvdel != null) { const list = rvLoad(o, cur); list.splice(+d.rvdel, 1); rvSave(o, cur, list); rvRefresh(); }
      if (d.rvedit != null) {
        const list = rvLoad(o, cur); const x = list.splice(+d.rvedit, 1)[0]; if (!x) return; const f = rvForm();
        if (f.text.trim()) list.push({ t: f.t, time: mmss(f.t), text: f.text.trim() }); // what was in the form goes back to the list
        f.t = clampT(+x.t || 0); f.text = x.text; rvSave(o, cur, list); rvRefresh(); root.querySelector('#rvNew')?.focus();
      }
      if (d.rvseek != null) { const x = rvLoad(o, cur)[+d.rvseek]; const v = root.querySelector('#vid'); if (x && v) { v.currentTime = +x.t || 0; v.scrollIntoView({ block: 'center', behavior: 'smooth' }); } }
      if (d.rvsend != null) {
        const list = rvLoad(o, cur); const f = rvForm(); const ta = root.querySelector('#rvNew'); if (ta) f.text = ta.value;
        if (f.text.trim()) { readT(); list.push({ t: f.t, time: mmss(f.t), text: f.text.trim().slice(0, 2000) }); }
        if (!list.length) return;
        const r = rounds(o, pk);
        if (!(await ui.confirm(`לשלוח ${list.length === 1 ? 'תיקון אחד' : list.length + ' תיקונים'} לסטודיו?`, `זה סבב התיקונים ה-${r.used + 1} מתוך ${r.allowed}. אחרי השליחה אי אפשר להוסיף לסבב הזה, והסטודיו יתחיל לעבוד על גרסה מתוקנת.`, 'שליחה לתיקון'))) { if (f.text.trim()) { rvSave(o, cur, list); f.text = ''; rvRefresh(); } return; }
        b.disabled = true;
        try { await p(LM.flow.revise(o, list.map((x) => ({ time: x.time, text: x.text })))); rvSave(o, cur, []); RVF[o.id] = { t: 0, text: '' }; ui.toast('בקשת התיקון נשלחה לסטודיו'); }
        catch (err) { b.disabled = false; rvSave(o, cur, list); ui.toast('השליחה נכשלה. הרשימה נשמרה, נסו שוב', 'err'); }
      }
      if (d.buyround != null) {
        const price = roundPrice(pk); if (!price || !LM.data.buyRound) return;
        if (!(await ui.confirm(`לקנות סבב תיקונים נוסף ב-${U.money(price)}?`, 'אחרי התשלום ייפתח לכם סבב נוסף, ותוכלו לשלוח עוד רשימת תיקונים.', `לתשלום · ${U.money(price)}`))) return;
        b.disabled = true;
        try { const res = await LM.data.buyRound(o.id); if (res && res.redirect) { location.href = res.redirect; return; } ui.toast('נוסף סבב תיקונים. אפשר לשלוח עוד רשימה'); }
        catch (err) { b.disabled = false; ui.toast(err && (err.code === 'provider' || err.code === 'provider_setup') ? 'התשלום באתר ייפתח בקרוב. עדיין אי אפשר לקנות סבב, ולא חויבתם' : err && err.code === 'price' ? 'אי אפשר לקנות סבב כרגע' : 'התשלום לא הצליח. נסו שוב', 'err'); }
      }
      if (d.dl != null) { const cur = o.delivery.versions[o.delivery.current]; b.disabled = true; try { await LM.files.save(`LifeMovie-${o.code}.mp4`, U.safeUrl(cur.url)); if (!o.delivery.downloadedAt) p({ delivery: { downloadedAt: U.now() } }); } catch (err) { ui.toast('ההורדה בוטלה או נחסמה', 'err'); } b.disabled = false; }
      if (d.zipme != null) zipMine(o, b);
      if (d.cancelreq != null) {
        if (await ui.confirm('לבטל את ההזמנה?', 'לפני תחילת העבודה, תוך 14 יום מהעסקה, ההחזר הוא מלוא הסכום בניכוי דמי ביטול של 5% או 100 ₪, הנמוך מביניהם. אחרי שהעבודה התחילה מנוכה גם חלק מהמחיר, לפי השלב שהסרט נמצא בו עכשיו (סעיף 6.3 בתקנון). נחזור אליך עם פרטי ההחזר.', 'כן, לבקש ביטול', true)) {
          await p({ cancelRequestedAt: U.now(), timeline: LM.flow.ev('cancel-request', 'הלקוח ביקש לבטל את ההזמנה', 'client') }); ui.toast('בקשת הביטול התקבלה');
        }
      }
      if (d.delreq != null) { if (await ui.confirm('למחוק את החומרים?', 'נמחק את התמונות והמסמכים שהעליתם. הסרט עצמו יישאר זמין עד סוף תקופת השמירה.', 'כן, לבקש מחיקה', true)) { await p({ deleteRequestedAt: U.now(), timeline: LM.flow.ev('delete-request', 'הלקוח ביקש מחיקת חומרים', 'client') }); ui.toast('הבקשה נשלחה'); } }
    });
  }
  // ---- legal pages: the texts live in legal/*.md (version LEGAL_VER). The osek number comes only from studio settings. ----
  const LEGAL_VER = '3.5', LEGAL_DATE = '30.12.2026';
  LM.client.LEGAL_VER = LEGAL_VER;
  // the site's address as the legal texts name it: the host the page is on, with www. dropped (the site has one address)
  const siteHost = () => location.host.replace(/^www\./, '');
  const LEGAL = { terms: 'תקנון', privacy: 'מדיניות פרטיות', accessibility: 'הצהרת נגישות', declaration: 'הצהרת המזמין', music: 'מדיניות מוזיקה', takedown: 'בקשה להסרת תוכן' };
  const legalCache = {};
  const legalFill = (s) => {
    const l = (S.cfg && S.cfg.legal) || {}; const osek = String(l.bizId || '').replace(/[^\d]/g, '');
    return s.replace(/ מס' \{\{osek\}\}/g, osek ? ` מס' ${osek}` : '').replace(/\{\{site\}\}/g, siteHost());
  };
  // a small renderer for the texts' own markdown: bold lines as headings, paragraphs, lists, check boxes, tables, **bold**
  function mdHtml(src) {
    const inl = (t) => esc(t).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g, (m) => `<a href="mailto:${m}" class="ltr" dir="ltr">${m}</a>`);
    const out = []; let list = null; let tbl = null;
    const close = () => { if (list) { out.push(`</${list}>`); list = null; } if (tbl) { out.push(tbl.join('') + '</tbody></table></div>'); tbl = null; } };
    for (const raw of src.split('\n')) {
      const ln = raw.replace(/\s+$/, '');
      if (!ln.trim()) { close(); continue; }
      if (/^\|/.test(ln)) {
        if (/^\|[\s:|-]+\|$/.test(ln)) continue;
        const cells = ln.replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
        if (!tbl) { close(); tbl = [`<div class="tbl-wrap"><table class="legal-tbl"><thead><tr>${cells.map((c) => `<th scope="col">${inl(c)}</th>`).join('')}</tr></thead><tbody>`]; }
        else tbl.push(`<tr>${cells.map((c) => `<td>${inl(c)}</td>`).join('')}</tr>`);
        continue;
      }
      if (tbl) close();
      let m;
      if ((m = ln.match(/^\*\*([^*]+)\*\*$/)) || (m = ln.match(/^#{1,4} (.+)$/))) { close(); out.push(`<h2>${inl(m[1])}</h2>`); continue; }
      if ((m = ln.match(/^\s*- \[ \] (.+)$/))) { if (list !== 'ul') { close(); out.push('<ul class="boxes">'); list = 'ul'; } out.push(`<li><span aria-hidden="true">☐</span> ${inl(m[1])}</li>`); continue; }
      if ((m = ln.match(/^\s*- (.+)$/))) { if (list !== 'ul') { close(); out.push('<ul>'); list = 'ul'; } out.push(`<li>${inl(m[1])}</li>`); continue; }
      if ((m = ln.match(/^(\d+)\. (.+)$/))) { if (list !== 'ol') { close(); out.push('<ol>'); list = 'ol'; } out.push(`<li value="${m[1]}">${inl(m[2])}</li>`); continue; }
      if (list) { out.push(`<li class="cont">${inl(ln.trim())}</li>`); continue; }
      out.push(`<p>${inl(ln)}</p>`);
    }
    close();
    return out.join('');
  }
  const legalNav = () => Object.entries(LEGAL).map(([k, t]) => `<a href="#${k}">${t}</a>`).join(' · ');
  LM.client.legal = async (name) => {
    if (!LEGAL[name]) return;
    const show = (title, body) => {
      app().innerHTML = header() + `<main class="wrap legal" style="padding-block:34px 80px;max-width:820px">
        <h1 style="font-size:clamp(28px,5vw,38px);margin-bottom:6px">${esc(title)}</h1>
        <p class="small muted" style="margin-bottom:24px">גרסה ${LEGAL_VER} · עודכן ${LEGAL_DATE}</p>
        <div class="card legal-body">${body}</div>
        <p class="small muted" style="margin-top:18px">${legalNav()}</p>
      </main>` + footer();
      bindScrollLinks();
    };
    let src = legalCache[name];
    if (!src) {
      show(LEGAL[name], '<p class="muted">טוען…</p>');
      try { const r = await fetch(`legal/${name}.md?v=${LEGAL_VER}`, { cache: 'no-cache' }); if (!r.ok) throw new Error(r.status); src = legalCache[name] = await r.text(); }
      catch (e) { if (location.hash === '#' + name) show(LEGAL[name], `<p>לא הצלחנו לטעון את העמוד. נסו לרענן, או כתבו לנו: <span class="ltr" dir="ltr">${esc(LM.client.biz().email)}</span></p>`); return; }
      if (location.hash !== '#' + name) return;
    }
    const tm = src.match(/^<!-- title: (.+?) -->/);
    show(tm ? tm[1] : LEGAL[name], mdHtml(legalFill(src.replace(/^<!--.*?-->\n?/, ''))));
  };
  LM.client.terms = () => LM.client.legal('terms');
  LM.client.privacy = () => LM.client.legal('privacy');
  LM.client.accessibility = () => LM.client.legal('accessibility');
  // the business details for the transaction document, the footer and contact lines: studio settings, else the published ones
  LM.client.txText = (t) => C.txText(t, siteHost()); // the same text goes out by email (worker, catalog.js)
  LM.client.biz = () => {
    const l = (S.cfg && S.cfg.legal) || {};
    return { name: l.bizName || 'נועם ברששת', city: l.address || 'נהריה', phone: l.phone || '052-5867077', email: l.email || 'support@lifemovie.co.il', osek: String(l.bizId || '').replace(/[^\d]/g, ''), hours: "א' עד ה', 9:00 עד 17:00" };
  };
})();
