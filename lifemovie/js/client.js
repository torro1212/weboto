/* LifeMovie — customer experience */
window.LM = window.LM || {};
(() => {
  const { U, C, ui } = LM; const ic = ui.ic, esc = U.esc;
  const S = LM.state;
  const app = () => document.getElementById('app');

  /* ---------- shared chrome ---------- */
  const header = () => `
  <header class="top"><div class="wrap">
    <a href="#home" aria-label="LifeMovie — דף הבית"><img class="logo" src="media/brand/logo-light.png" alt="LifeMovie"></a>
    <nav aria-label="ניווט ראשי">
      <a class="hide-sm" href="#home" data-scroll="how">איך זה עובד</a>
      <a class="hide-sm" href="#home" data-scroll="packages">חבילות</a>
      <a href="#my">${ic('film', 's')}<span>ההזמנות שלי</span></a>
      ${LM.data.isStudio ? `<a href="#studio">${ic('dash', 's')}<span>סטודיו</span></a>` : ''}
    </nav>
  </div></header>`;
  const footer = () => `
  <footer class="foot"><div class="wrap">
    <div class="stack"><img src="media/brand/logo-light.png" alt="LifeMovie"><p>כשהחיים הופכים לסרט. סרטי חיים קולנועיים בהתאמה אישית.</p></div>
    <div class="stack small"><p>${ic('shield', 's')} החומרים נשמרים באחסון פרטי, נגישים רק לכם ולצוות ההפקה, ונמחקים אוטומטית לאחר המסירה לפי המדיניות.</p>
    <p>© LifeMovie · כל הזכויות שמורות</p></div>
  </div></footer>`;

  LM.client = {};
  /* ---------- demo film: Yossi (fictional) ---------- */
  const YOSSI = [[2.6, "", "מלך המנגל", "2009", "תכירו את יוסי בן עמי. שבעים שנה הוא נוהג בחיים. והשיפוד הזה? עליו עוד נדבר."], [11.64, "תחנה 1", "חיפה", "1963", "יוסי גדל בחיפה. בגיל שבע הוא כבר שלט בכל רחוב בשכונה, ואמא שלו שלטה בכל המרפסות."], [26.73, "תחנה 2", "הרדיו של אבא", "1969", "בגיל שלוש עשרה הוא פירק את הרדיו של אבא. להרכיב אותו בחזרה? זה כבר סיפור אחר. ומאחורי ההגה, אבא הבין שנולד נהג."], [42.02, "תחנה 3", "ההגה הגדול", "1976", "בגיל עשרים הוא קיבל את ההגה הגדול באמת: אוטובוס. מאותו יום, הכביש הפך לבית השני שלו."], [56.85, "תחנה 4", "הדייט הראשון", "1978", "בדייט הראשון עם רונית הוא שפך קפה על כל השולחן. היא צחקה, והוא הבין שזאת היא."], [66.06, "תחנה 5", "החתונה", "1980", "שנתיים אחר כך, בחצר מקושטת, הוא רקד כאילו אף אחד לא מסתכל. כולם הסתכלו."], [82.31, "תחנה 6", "נועה נולדת", "1983", "ואז נולדה נועה, ויוסי גילה ששינה היא מותרות, ושהחלפת חיתול היא מבחן נהיגה קשה במיוחד."], [97.77, "תחנה 7", "הנהג שכולם מכירים", "1995", "בבית, בדרך לחופש ובקו של כל בוקר, יוסי היה הנהג שכולם מכירים, עם בדיחה לכל נוסע."], [112.43, "תחנה 8", "חופש בים", "1999", "בחוף הים הוא נלחם בשמשייה. השמשייה ניצחה. כל הקיץ."], [121.68, "תחנה 9", "סבא בפעם הראשונה", "2009", "נועה עזבה את הבית, הנכד הראשון הגיע, ויוסי קיבל תפקיד חדש: מלך המנגל. גם כשהבשר יוצא קצת שרוף."], [134.1, "תחנה 10", "הנסיעה האחרונה", "2016", "אחרי ארבעים שנה על הקו, החברים מהתחנה נפרדו ממנו בעוגה."], [141.02, "תחנה 11", "סבא יוסי", "2019", "והנכדים גילו שהילד השובב מחיפה עדיין שם, עם טריק קלפים שאף פעם לא עובד."], [150.52, "תחנה 12", "רגע של שקט", "2025", "היום, מול הים, יוסי ורונית יודעים שהנסיעה הכי יפה הייתה ביחד."], [162.14, "תחנה אחרונה", "שבעים", "2026", "ובתחנה השבעים, כל הנוסעים שלו חיכו לו. מזל טוב, יוסי."]].map(([at, no, h, y, say], i) => ({ i, at, no, h, y, say }));
  const yossiSrc = () => { const c = navigator.connection; const small = Math.min(screen.width, screen.height) * (window.devicePixelRatio || 1) < 1000 || window.innerWidth < 900 || (c && (c.saveData || /2g|3g/.test(c.effectiveType || ''))); return 'media/demo/yossi/yossi-' + (small ? '720' : '1080') + '.mp4'; };
  // one player at a time: the popup pauses the hero (trailer or film) and resumes the trailer on close
  const playYossi = (at) => {
    const hv = ui.$('.screen video'); const wasTrailer = hv && !hv.dataset.full && !hv.paused;
    if (hv) { hv.dataset.hold = '1'; hv.pause(); }
    ui.video(yossiSrc(), 'יוסי, הנהג של החיים', at, 'media/demo/yossi/poster.jpg', () => { if (hv) { delete hv.dataset.hold; if (wasTrailer) hv.play().catch(() => {}); } });
  };
  // the hero screen turns into the film player in place (no popup, trailer stops)
  const playHero = () => {
    const scr = ui.$('.screen'); const v = scr && scr.querySelector('video'); if (!v) return playYossi();
    if (!v.dataset.full) {
      v.dataset.full = '1'; v.pause(); v.loop = false; v.muted = false; v.controls = true; v.removeAttribute('aria-hidden');
      v.poster = 'media/demo/yossi/poster.jpg'; v.src = yossiSrc(); scr.classList.add('playing');
      scr.removeAttribute('role'); scr.removeAttribute('tabindex');
    }
    ui.$$('.film video').forEach((o) => o.pause());
    v.play().catch(() => {}); if (scr.getBoundingClientRect().top < 0 || scr.getBoundingClientRect().bottom > innerHeight) scr.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };
  const DAPHNA = { len: '4:06' };
  const daphnaSrc = () => yossiSrc().replace('yossi/yossi-', 'daphna/daphna-');
  const mmss = (t) => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');
  // muted preview loop: only when visible, never on data-saver or reduced motion
  function trailer() {
    const v = ui.$('video.trailer'); if (!v) return;
    const c = navigator.connection; if ((c && c.saveData) || matchMedia('(prefers-reduced-motion: reduce)').matches) { v.removeAttribute('autoplay'); return; }
    if (!('IntersectionObserver' in window)) { v.play().catch(() => {}); return; }
    const io = new IntersectionObserver(([en]) => { if (!document.body.contains(v) || v.dataset.full) return io.disconnect(); if (v.dataset.hold) return; if (en.isIntersecting) { v.preload = 'auto'; v.play().catch(() => {}); } else v.pause(); }, { threshold: 0.25 });
    io.observe(v);
  }

  LM.client.yossi = () => {
    app().innerHTML = header() + `
    <main>
      <section class="hero yossi-hero"><div class="wrap" style="display:block;max-width:980px">
        <a class="small" href="#home" style="color:var(--gold2)">${ic('right', 's')} לדף הבית</a>
        <p class="eyebrow" style="color:var(--gold2);margin-top:14px">יום הולדת 70</p>
        <h1>יוסי, <em>הנהג של החיים</em></h1>
        <p class="lead">ילד שובב מחיפה שפירק את הרדיו של אבא, נהג אוטובוס ארבעים שנה, בעל של רונית, אבא של נועה וסבא שמחזיק את השיפוד. 70 שנה ב־14 תחנות, ובסוף אלבום התמונות המשפחתי שמתעורר לחיים.</p>
        <div class="player yossi-player"><video id="yv" controls playsinline preload="metadata" poster="media/demo/yossi/poster.jpg" src="${yossiSrc()}"></video></div>
      </div></section>
      <section class="band"><div class="wrap" style="max-width:980px">
        <div class="sec-head"><p class="eyebrow">המסלול</p><h2>14 תחנות של חיים אחד</h2><p>לחצו על תחנה כדי לקפוץ אליה בסרט.</p></div>
        <ol class="route">${YOSSI.map((x) => `<li><button data-seek="${x.at}"><img src="media/demo/yossi/st-${x.i}.jpg" alt="" loading="lazy" width="480" height="270"><span><span class="k">${esc(x.no || 'פתיחה')} · ${x.y} · ${mmss(x.at)}</span><b>${esc(x.h)}</b><span class="q">${esc(x.say)}</span></span></button></li>`).join('')}</ol>
      </div></section>
      <section class="band" style="background:var(--paper)"><div class="wrap" style="max-width:820px">
        <div class="sec-head"><p class="eyebrow">מה היה כאן</p><h2>ככה נבנה סרט כזה</h2></div>
        <div class="feat-grid">${[['doc', 'תסריט מהזיכרונות', 'כל תחנה נכתבה מסיפור קטן ומשפחתי: הרדיו של אבא, הקפה שנשפך, השמשייה שניצחה.'], ['mic', 'קריין והומור', 'משפטים קצרים, בגובה העיניים, עם קריצה. כמו שהמשפחה מספרת.'], ['music', 'מוזיקה ותחנות', 'פסקול מקורי, שלטי תחנה לכל תקופה, כתוביות ופתיח ממותג.']].map(([i, h, p]) => `<div class="fx"><span class="ic">${ic(i)}</span><div><h3>${h}</h3><p class="muted">${p}</p></div></div>`).join('')}</div>
      </div></section>
      <section class="band cta-band"><div class="wrap">
        <h2>לכל אחד מגיע סרט על החיים שלו</h2>
        <p>אבא, אמא, סבתא או מישהו שאתם אוהבים. ספרו לנו את הסיפור, ואנחנו נהפוך אותו לסרט.</p>
        <a class="btn gold" href="#start">אני רוצה סרט כזה ${ic('left', 's')}</a>
      </div></section>
    </main>` + footer();
    const v = ui.$('#yv');
    const mark = () => { let cur = 0; YOSSI.forEach((x, i) => { if (v.currentTime + 0.3 >= x.at) cur = i; }); ui.$$('.route button').forEach((b, i) => b.classList.toggle('on', i === cur && v.currentTime > 0)); };
    v.addEventListener('timeupdate', mark);
    ui.$$('[data-seek]').forEach((b) => b.addEventListener('click', () => {
      const t = +b.dataset.seek; const go = () => { try { v.currentTime = t; } catch (e) {} v.play().catch(() => {}); };
      if (v.readyState >= 1) go(); else { v.addEventListener('loadedmetadata', go, { once: true }); v.load(); }
      v.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }));
  };

  /* ---------- landing ---------- */
  LM.client.home = () => {
    const pk = C.packages.map((p) => LM.pkg(p.id, S.cfg));
    app().innerHTML = header() + `
    <main>
      <section class="hero home-hero"><div class="wrap">
        <div>
          <p class="kicker">${ic('film', 's')} סרט קולנועי אישי לאירוע</p>
          <h1>כשהחיים <em>הופכים לסרט</em></h1>
          <p class="lead">מעלים תמונות מכל התקופות ומספרים את הסיפור. אנחנו מחיים את התמונות ושוזרים אותן לסרט עם תסריט, קריינות ומוזיקה.</p>
          <div class="cta"><a class="btn gold lg" href="#start">מתחילים את הסרט ${ic('left', 's')}</a><button class="btn ghost lg" data-play>${ic('play', 's')} צפו בסרט · 4:05</button></div>
          <ul class="trust">
            <li>${ic('doc', 's')}<span><b>תסריט אישי</b>נכתב מהסיפור שלכם</span></li>
            <li>${ic('photo', 's')}<span><b>תמונות שמתעוררות</b>שחזור, צבע ותנועה</span></li>
            <li>${ic('eye', 's')}<span><b>צפייה לפני מסירה</b>ותיקונים עד שמושלם</span></li>
            <li>${ic('clock', 's')}<span><b>מוכן בזמן לאירוע</b>מ־10 ימי עבודה</span></li>
          </ul>
        </div>
        <div class="hero-media">
          <img class="peek p1" src="media/demo/daphna/poster.jpg" alt="" aria-hidden="true">
          <img class="peek p2" src="media/demo/yossi/poster-grill.jpg" alt="" aria-hidden="true">
          <div class="screen" data-play role="button" tabindex="0" aria-label="ניגון הסרט: יוסי, הנהג של החיים">
            <video class="trailer" muted loop playsinline autoplay preload="none" poster="media/demo/yossi/poster.jpg" aria-hidden="true"><source src="media/demo/yossi/yossi-trailer.mp4" type="video/mp4"></video>
            <div class="play"><span>${ic('play', 'l')}</span></div>
            <div class="cap"><span><b>יוסי, הנהג של החיים</b></span><span>4:05</span></div>
          </div>
        </div>
      </div></section>

      <section class="band" id="films"><div class="wrap">
        <div class="sec-head center"><p class="eyebrow">הסרטים שלנו</p><h2>סיפור אחד. <em>סרט אחד</em>. רגע שלא שוכחים.</h2><p>לחצו כדי לצפות כאן, עם קול.</p></div>
        <div class="films">
          ${[['yossi', 'יוסי, הנהג של החיים', 'יום הולדת 70', '4:05', 'media/demo/yossi/poster.jpg'], ['daphna', 'דפנה, הצלצול האחרון', 'פרישה לגמלאות', DAPHNA.len, 'media/demo/daphna/poster.jpg']].map(([id, h, ev, len, poster]) => `
          <article class="film" data-film="${id}">
            <div class="th" role="button" tabindex="0" aria-label="ניגון: ${h}"><img src="${poster}" alt="" loading="lazy" width="1280" height="720"><span class="pl"><span>${ic('play', 'l')}</span></span><span class="t">${len}</span><span class="ev">${ev}</span></div>
            <div class="tx"><b>${h}</b></div>
          </article>`).join('')}
        </div>
        <p class="center" style="margin-top:18px"><a class="story-link" href="#yossi" style="color:var(--navy)">${ic('left', 's')} הסיפור של יוסי, תחנה אחרי תחנה</a></p>
      </div></section>

      <section class="band" style="background:var(--paper)"><div class="wrap">
        <div class="sec-head"><p class="eyebrow">מה נכנס לסרט</p><h2>כל מה שהופך סיפור לסרט</h2></div>
        <div class="feat-grid">
          ${[['doc', 'תסריט אישי', 'אנחנו כותבים את הסיפור מהזיכרונות שלכם, ומחלקים אותו לפרקים לפי תחנות החיים.'], ['mic', 'קריינות', 'קריין מקצועי שמספר את הסיפור, או הקול של מישהו מהמשפחה.'], ['wand', 'שחזור סצנות', 'רגעים שאין להם תמונה, כמו הריקוד הראשון, נבנים מחדש מהסיפור, בסגנון התקופה.'], ['heart', 'ברכות מהמשפחה', 'משפטים או סרטונים קצרים מהילדים והנכדים, שנשזרים בסוף הסרט.'], ['music', 'מוזיקה ועריכה', 'פסקול שמתאים לאווירה, ועריכה קולנועית עם תנועת מצלמה ומעברים.'], ['photo', 'תמונות שמתעוררות', 'גם תמונה דהויה או מקופלת נכנסת לסרט: משוחזרת, צבועה ובתנועה.']].map(([i, h, p]) => `<div class="fx"><span class="ic">${ic(i)}</span><div><h3>${h}</h3><p class="muted">${p}</p></div></div>`).join('')}
        </div>
      </div></section>

      <section class="band" id="restore"><div class="wrap restore-grid">
        <div class="compare" style="--cut:50%">
          <img src="media/demo/farm-before.jpg" alt="תמונה ישנה ודהויה של זוג ליד טרקטור">
          <img class="after" src="media/demo/farm-after.jpg" alt="אותה תמונה אחרי שחזור וצביעה">
          <span class="lbl" style="left:12px">לפני</span><span class="lbl" style="right:12px">בסרט</span>
          <div class="bar"></div><div class="knob">${ic('left', 's')}${ic('right', 's')}</div>
          <input type="range" dir="ltr" min="0" max="100" value="50" aria-label="השוואת התמונה המקורית לתמונה בסרט">
        </div>
        <div>
          <div class="sec-head"><p class="eyebrow">יש לכם רק תמונות ישנות?</p><h2>זה בדיוק החומר שממנו בונים את הסרט</h2>
          <p>התמונה הזו של משה ורחל במושב הייתה דהויה ומקופלת. בסרט היא הפכה לפרק "בונים בית". את התמונות הישנות אנחנו משחזרים כחלק מההפקה, כדי שהסיפור יקבל את התמונות שמגיעות לו. גררו את הקו כדי לראות.</p></div>
          <a class="btn ghost" href="#" data-sample-at="59.9">${ic('play', 's')} לצפייה בפרק בסרט של משה ורחל</a>
        </div>
      </div></section>

      <section class="band" id="how" style="background:var(--paper)"><div class="wrap">
        <div class="sec-head"><p class="eyebrow">איך זה עובד</p><h2>בלי טפסים ארוכים ובלי טלפונים</h2><p>כ־20 דקות של מילוי מהטלפון, מתי שנוח. השאר עלינו.</p></div>
        <div class="steps4">
          <div class="card flat"><h3>מספרים את הסיפור</h3><p class="muted">שאלות מנחות עוזרות להיזכר. אפשר לכתוב לפי תחנות חיים, הכול בתיבה אחת, או להעלות מסמך.</p></div>
          <div class="card flat"><h3>מעלים תמונות</h3><p class="muted">בוחרים כמה תמונות בבת אחת ומשייכים אותן לתקופות. גם ישנות ופגומות מתאימות.</p></div>
          <div class="card flat"><h3>אנחנו מפיקים</h3><p class="muted">תסריט, שחזור, הנפשה, קריינות ומוזיקה. אתם רואים כל שלב בדף המעקב.</p></div>
          <div class="card flat"><h3>צופים, מאשרים, חוגגים</h3><p class="muted">צופים בגרסה, מבקשים תיקונים בלחיצה, ומורידים את הסרט לאירוע.</p></div>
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
    const cmp = ui.$('.compare'); const rng = cmp.querySelector('input');
    rng.addEventListener('input', () => cmp.style.setProperty('--cut', rng.value + '%'));
    // films play in place: the card turns into a player; any other playing video pauses
    const playFilm = (card) => {
      const th = card.querySelector('.th'); let v = th.querySelector('video');
      if (!v) {
        const id = card.dataset.film, src = id === 'daphna' ? daphnaSrc() : yossiSrc();
        v = document.createElement('video'); v.controls = true; v.playsInline = true; v.preload = 'auto'; v.poster = th.querySelector('img').src; v.src = src;
        th.classList.add('playing'); th.removeAttribute('role'); th.removeAttribute('tabindex'); th.innerHTML = ''; th.appendChild(v);
        v.addEventListener('play', () => ui.$$('video').forEach((o) => { if (o !== v && !o.paused) { if (o.classList.contains('trailer') && !o.dataset.full) o.dataset.hold = '1'; o.pause(); } }));
      }
      v.play().catch(() => {});
    };
    ui.$$('.film .th').forEach((th) => { th.addEventListener('click', () => { if (!th.classList.contains('playing')) playFilm(th.closest('.film')); }); th.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && !th.classList.contains('playing')) { e.preventDefault(); playFilm(th.closest('.film')); } }); });
    ui.$$('[data-sample-at]').forEach((b) => b.addEventListener('click', (e) => { e.preventDefault(); ui.video('media/demo/sample-film.mp4', 'סרט דוגמה · משה ורחל', +b.dataset.sampleAt); }));
    trailer();
    ui.$$('[data-pkg]').forEach((a) => a.addEventListener('click', () => { try { sessionStorage.setItem('lm-pkg', a.dataset.pkg); } catch (e) {} }));
    bindScrollLinks();
  };
  function bindScrollLinks() {
    ui.$$('[data-scroll]').forEach((a) => a.addEventListener('click', (e) => { const t = document.getElementById(a.dataset.scroll); if (t) { e.preventDefault(); t.scrollIntoView({ behavior: 'smooth' }); } }));
  }

  /* ---------- wizard ---------- */
  const STEPS = [
    { id: 'event', label: 'האירוע' }, { id: 'pkg', label: 'חבילה' }, { id: 'hero', label: 'גיבור הסרט' }, { id: 'story', label: 'הסיפור' },
    { id: 'photos', label: 'תמונות' }, { id: 'style', label: 'סגנון' }, { id: 'contact', label: 'פרטים' }, { id: 'summary', label: 'סיכום ותשלום' },
  ];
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
      W.o = U.merge(blank(), U.clone(ex)); W.created = true; W.step = step != null ? step : Math.min(ex.step || 0, 7);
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
    const steps = W.edit ? [3, 4, 5] : STEPS.map((_, i) => i);
    const pos = steps.indexOf(W.step);
    const pct = W.edit ? ((pos + 1) / steps.length) * 100 : ((W.step + 1) / STEPS.length) * 100;
    app().innerHTML = `
    <div class="wz">
      <div class="wz-top"><div class="wrap">
        <a href="${W.edit ? '#track-' + o.id : '#home'}" aria-label="יציאה">${W.edit ? `<span class="row small" style="text-decoration:none">${ic('right', 's')} חזרה למעקב</span>` : '<img src="media/brand/logo.png" alt="LifeMovie">'}</a>
        <span id="wzSave" class="wz-save"></span>
      </div>
      <div class="prog"><i style="width:${pct}%"></i></div>
      <div class="wrap"><div class="wz-steps" role="tablist">${steps.map((i) => `<button type="button" data-go="${i}" class="${i === W.step ? 'on' : i < W.step || stepDone(i) ? 'done' : ''}" ${!W.created && i > 0 && !W.edit ? 'disabled' : ''}>${stepDone(i) && i !== W.step ? '✓ ' : ''}${STEPS[i].label}</button>`).join('')}</div></div></div>
      <div class="wz-body" id="wzBody">${body(st.id)}</div>
      <div class="wz-bar"><div class="in-bar">
        ${pos > 0 ? `<button class="btn ghost" data-prev>${ic('right', 's')} הקודם</button>` : ''}
        ${st.id === 'summary' ? `<button class="btn gold next" data-paybar ${!LM.pkg(o.pkg, S.cfg) || !o.hero.name || !o.contact.phone ? 'disabled' : ''}>שליחת ההזמנה · ${U.money(LM.pricing(o, S.cfg).total)}</button>` : `<button class="btn next" data-next>${W.edit && pos === steps.length - 1 ? 'שמירה וחזרה למעקב' : nextLabel(st.id)} ${ic('left', 's')}</button>`}
      </div></div>
    </div>`;
    paintSave(); bindWizard(st.id);
    window.scrollTo({ top: 0 });
    ui.centerTab(document.querySelector('.wz-steps .on'));
  }
  const nextLabel = (id) => ({ story: 'המשך לתמונות', photos: 'המשך לסגנון', contact: 'לסיכום ההזמנה' }[id] || 'המשך');
  function stepDone(i) {
    const o = W.o; const id = STEPS[i].id;
    if (id === 'event') return !!o.event.type; if (id === 'pkg') return !!o.pkg; if (id === 'hero') return !!o.hero.name;
    if (id === 'story') return LM.completeness(o).items.find((x) => x.id === 'story').ok;
    if (id === 'photos') return U.vals(o.photos).length > 0; if (id === 'style') return !!o.style.mood;
    if (id === 'contact') return !!(o.contact.name && o.contact.phone && o.contact.consent); return false;
  }

  const g = (t) => U.g(W.o.hero, t);
  const heroName = () => W.o.hero.nickname || W.o.hero.name.split(' ')[0] || g('{הוא|היא}');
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
      ${dateNote()}`;
    if (id === 'pkg') {
      const pr = LM.pricing(o, S.cfg);
      return `<h2>איזו חבילה מתאימה?</h2><p class="sub">אפשר לשדרג גם אחר כך. המחירים כוללים מע״מ.</p>
      <div class="wz-sec pk-pick">${C.packages.map((p0) => { const p = LM.pkg(p0.id, S.cfg); return `<button type="button" class="card-pick" data-pk="${p.id}" aria-pressed="${o.pkg === p.id}">
        <div class="top-row"><div><b style="font-size:19px">${esc(p.name)}</b> ${p.featured ? '<span class="badge gold">הכי פופולרי</span>' : ''}<div class="muted small">${esc(p.tagline)} · ${esc(p.minutes)}</div></div><span class="price">${U.money(p.price)}</span></div>
        <ul>${p.features.map((f) => `<li>${esc(f)}</li>`).join('')}<li>עד ${p.days} ימי עבודה</li></ul></button>`; }).join('')}</div>
      ${W.err.pkg ? '<p class="err-msg">בחרו חבילה כדי להמשיך</p>' : ''}
      <div class="wz-sec"><h3 style="margin-bottom:10px">תוספות <span class="muted small" style="font-weight:400">(לא חובה)</span></h3><div class="extras">${C.extras.map((e) => { const price = S.cfg.extraPrices && S.cfg.extraPrices[e.id] != null ? +S.cfg.extraPrices[e.id] : e.price; return `<label class="extra"><input type="checkbox" data-extra="${e.id}" ${o.extras.includes(e.id) ? 'checked' : ''}><span class="grow"><b>${e.label}</b><span>${e.desc}</span></span><b>+${U.money(price)}</b></label>`; }).join('')}</div>
      <div class="total-line"><span>סך הכול</span><b id="pkTotal">${U.money(pr.total)}</b></div></div>`;
    }
    if (id === 'hero') return `
      <h2>ספרו לנו על גיבור הסרט</h2><p class="sub">רק כמה פרטים בסיסיים. את הסיפור נבנה בשלב הבא.</p>
      <div class="wz-sec stack">
        <div><label class="f">הסרט הוא על</label><div class="seg" style="max-width:320px">${[['m', 'הוא'], ['f', 'היא']].map(([v, l]) => `<button type="button" data-gender="${v}" aria-pressed="${o.hero.gender === v}">${l}</button>`).join('')}</div><p class="f-help">כך נוכל לנסח את השאלות נכון. לזוג, בחרו את מי שנכתוב עליו קודם.</p></div>
        <div class="grid2">
          <div><label class="f" for="hName">שם מלא</label><input class="in ${W.err.name ? 'err' : ''}" id="hName" data-bind="hero.name" value="${esc(o.hero.name)}" placeholder="לדוגמה: יוסף כהן" autocomplete="off">${W.err.name ? '<p class="err-msg">נשמח לדעת את שם גיבור הסרט</p>' : ''}</div>
          <div><label class="f" for="hNick">איך קוראים ${g('{לו|לה}')} במשפחה?</label><input class="in" id="hNick" data-bind="hero.nickname" value="${esc(o.hero.nickname)}" placeholder="סבא יוסי, אמא, דבי"></div>
          <div><label class="f" for="hYear">שנת לידה <span class="muted">(בערך זה בסדר)</span></label><input class="in" id="hYear" inputmode="numeric" maxlength="4" data-bind="hero.birthYear" value="${esc(o.hero.birthYear)}" placeholder="1946"></div>
          <div><label class="f" for="hRel">מה הקשר שלך ${g('{אליו|אליה}')}?</label><select class="in" id="hRel" data-bind="hero.relation"><option value="">בחירה</option>${C.relations.map((r) => `<option ${o.hero.relation === r ? 'selected' : ''}>${r}</option>`).join('')}</select></div>
        </div>
        <div><label class="f">${g('{איך הוא|איך היא}')} בשלוש מילים? <span class="muted">(עד 4)</span></label><div class="chips">${C.traits.map((t) => `<button type="button" class="chip" data-trait="${esc(t)}" aria-pressed="${o.hero.traits.includes(t)}">${esc(t)}</button>`).join('')}</div></div>
        <div><label class="f" for="hAbout">משפט אחד ${g('{שמתאר אותו|שמתאר אותה}')} <span class="muted">(לא חובה)</span></label><input class="in" id="hAbout" data-bind="hero.about" value="${esc(o.hero.about)}" placeholder="${g('{הוא האיש שתמיד יש לו|היא האישה שתמיד יש לה}')} קפה ובדיחה מוכנה"></div>
      </div>`;
    if (id === 'story') return storyStep();
    if (id === 'photos') return photosStep();
    if (id === 'style') return `
      <h2>איך הסרט ירגיש?</h2><p class="sub">בחירות מהירות. אם לא בטוחים, ברירת המחדל שלנו עובדת מצוין.</p>
      <div class="wz-sec"><h3 style="margin-bottom:10px">אווירה</h3><div class="mood-grid">${C.moods.map((m) => `<button type="button" class="card-pick mood" data-mood="${m.id}" aria-pressed="${o.style.mood === m.id}"><img src="${m.img}" alt=""><div><b>${m.label}</b><span>${m.desc}</span></div></button>`).join('')}</div>${W.err.mood ? '<p class="err-msg">בחרו אווירה</p>' : ''}</div>
      <div class="wz-sec"><h3 style="margin-bottom:10px">קריינות</h3><div class="chips">${C.narration.map((n) => `<button type="button" class="chip" data-narr="${n.id}" aria-pressed="${o.style.narration === n.id}">${n.label}</button>`).join('')}</div>${o.style.narration === 'family' ? '<p class="f-help">נשלח לכם קובץ טקסט והנחיות להקלטה בטלפון, אחרי שהתסריט יאושר.</p>' : ''}</div>
      <div class="wz-sec"><h3 style="margin-bottom:10px">מוזיקה</h3><div class="chips">${C.music.map((n) => `<button type="button" class="chip" data-music="${n.id}" aria-pressed="${o.style.music === n.id}">${n.label}</button>`).join('')}</div>
        ${o.style.music === 'special' ? `<input class="in" style="margin-top:10px" data-bind="style.song" value="${esc(o.style.song)}" placeholder="שם השיר והאמן">` : ''}</div>
      <div class="wz-sec"><h3 style="margin-bottom:4px">כמה הומור?</h3><input type="range" min="0" max="3" step="1" value="${o.style.humor}" data-humor aria-label="רמת הומור"><div class="humor-lbls">${C.humor.map((h, i) => `<span ${i === +o.style.humor ? 'style="color:var(--ink);font-weight:700"' : ''}>${h}</span>`).join('')}</div></div>
      <div class="wz-sec"><h3 style="margin-bottom:10px">מה לשלב בסרט</h3><div class="chips">${C.elements.map((n) => `<button type="button" class="chip" data-el="${n.id}" aria-pressed="${o.style.elements.includes(n.id)}">${n.label}</button>`).join('')}</div></div>
      <div class="wz-sec grid2">
        <div><label class="f" for="sNotes">חשוב שיופיע</label><textarea class="in" id="sNotes" data-bind="style.notes" placeholder="משפט, רגע, אדם, מקום">${esc(o.style.notes)}</textarea></div>
        <div><label class="f" for="sAvoid">חשוב שלא יופיע</label><textarea class="in" id="sAvoid" data-bind="style.avoid" placeholder="נושאים רגישים, אנשים, תקופות">${esc(o.style.avoid)}</textarea></div>
      </div>
      <div class="wz-sec"><label class="f" for="sEnd">משפט לסיום הסרט <span class="muted">(לא חובה)</span></label><input class="in" id="sEnd" data-bind="style.ending" value="${esc(o.style.ending)}" placeholder="${g('{אבא, תודה שאתה תמיד שם בשבילנו|אמא, תודה שאת תמיד שם בשבילנו}')}"></div>`;
    if (id === 'contact') return `
      <h2>לאן לשלוח עדכונים?</h2><p class="sub">נעדכן רק כשיש משהו חשוב: אישור, בקשת השלמה, והסרט עצמו.</p>
      <div class="wz-sec grid2">
        <div><label class="f" for="cName">שם מלא</label><input class="in ${W.err.cname ? 'err' : ''}" id="cName" data-bind="contact.name" value="${esc(o.contact.name)}" autocomplete="name">${W.err.cname ? '<p class="err-msg">נשמח לשם שלך</p>' : ''}</div>
        <div><label class="f" for="cPhone">טלפון נייד</label><input class="in ltr ${W.err.phone ? 'err' : ''}" id="cPhone" type="tel" inputmode="tel" data-bind="contact.phone" value="${esc(o.contact.phone)}" placeholder="050-0000000" autocomplete="tel">${W.err.phone ? '<p class="err-msg">מספר נייד ישראלי, לדוגמה 050-1234567</p>' : ''}</div>
        <div><label class="f" for="cMail">אימייל <span class="muted">(לקבלה)</span></label><input class="in ltr ${W.err.email ? 'err' : ''}" id="cMail" type="email" data-bind="contact.email" value="${esc(o.contact.email)}" placeholder="name@example.com" autocomplete="email">${W.err.email ? '<p class="err-msg">כתובת אימייל לא תקינה</p>' : ''}</div>
        <div><label class="f">איך נוח לקבל עדכונים?</label><div class="seg">${[['whatsapp', 'וואטסאפ'], ['email', 'אימייל'], ['both', 'שניהם']].map(([v, l]) => `<button type="button" data-chan="${v}" aria-pressed="${o.contact.channel === v}">${l}</button>`).join('')}</div></div>
      </div>
      ${!o.event.date && !o.event.unknownDate ? `<div class="wz-sec"><label class="f" for="cDate">תאריך האירוע</label><input class="in" type="date" id="cDate" data-bind="event.date" value="${esc(o.event.date)}" min="${U.todayStr()}"></div>` : ''}
      <div class="wz-sec"><label class="check"><input type="checkbox" data-bind="contact.consent" ${o.contact.consent ? 'checked' : ''}><span>אני מאשר/ת ש־LifeMovie תשתמש בתמונות ובמידע רק לצורך הפקת הסרט, ותמחק אותם ${S.cfg.retentionDays || 60} יום אחרי המסירה. ${W.err.consent ? '<b style="color:var(--bad)">· נדרש אישור</b>' : ''}</span></label></div>`;
    if (id === 'summary') return summaryStep();
    return '';
  }
  function dateNote() {
    const o = W.o; if (!o.event.date) return '';
    const d = U.daysUntil(o.event.date); const pk = LM.pkg(o.pkg || 'classic', S.cfg);
    if (d != null && d < Math.ceil(pk.days * 7 / 5) + 3) return `<div class="wz-sec notice warn">${ic('clock', 's')}<span>האירוע בעוד ${d} ימים. זה אפשרי, ומומלץ להוסיף הפקה מזורזת בשלב הבא.</span></div>`;
    return `<div class="wz-sec notice">${ic('cal', 's')}<span>מעולה, יש מספיק זמן. הסרט יימסר לפחות 3 ימים לפני האירוע.</span></div>`;
  }

  function storyStep() {
    const o = W.o, s = o.story;
    const qs = (st) => { const i = W.qi[st.id] || 0; return g(st.q[i % st.q.length]); };
    return `<h2>הסיפור של ${esc(heroName())}</h2><p class="sub">אין צורך לכתוב יפה. כתבו כמו שהייתם מספרים לחבר. השאלות המנחות כאן כדי לעזור להיזכר.</p>
    <div class="wz-sec seg" role="tablist">${[['stations', 'לפי תחנות חיים'], ['free', 'הכול בתיבה אחת'], ['doc', 'העלאת מסמך']].map(([v, l]) => `<button type="button" data-mode="${v}" aria-pressed="${s.mode === v}">${l}</button>`).join('')}</div>
    ${s.mode === 'stations' ? `<div class="wz-sec">${C.stations.map((st) => { const t = s.stations[st.id] || ''; const open = W.open === st.id; return `
      <div class="station"><button type="button" data-open="${st.id}" aria-expanded="${open}"><span class="ic">${ic(st.icon)}</span><b>${st.label}</b><span class="st-state ${t.trim().length > 20 ? 'badge ok' : 'muted'}">${t.trim().length > 20 ? '✓ נכתב' : 'לא חובה'}</span>${ic(open ? 'up' : 'down', 's')}</button>
      ${open ? `<div class="st-body"><div class="qbox">${ic('spark', 's')}<span class="grow">${esc(qs(st))}</span><button type="button" class="link" data-nextq="${st.id}">שאלה אחרת</button></div>
      <textarea class="in" data-station="${st.id}" placeholder="כתבו כאן, אפילו בנקודות">${esc(t)}</textarea></div>` : ''}</div>`; }).join('')}
      <p class="f-help" style="margin-top:12px">לא חייבים למלא הכול. שתיים־שלוש תחנות עם קצת פרטים כבר מספיקות לסרט מצוין.</p></div>` : ''}
    ${s.mode === 'free' ? `<div class="wz-sec"><div class="qbox">${ic('spark', 's')}<span class="grow">רעיונות: ${esc(g('איפה {נולד|נולדה}? איך {הכיר|הכירה} את בן או בת הזוג? מה {עשה|עשתה} רוב השנים? איזה סיפור מצחיק מספרים {עליו|עליה}? מה הכי חשוב {לו|לה}?'))}</span></div>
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
    const list = W.filter === 'all' ? all : W.filter === 'none' ? all.filter((p) => !p.cat) : all.filter((p) => p.cat === W.filter);
    const counts = {}; all.forEach((p) => (counts[p.cat || 'none'] = (counts[p.cat || 'none'] || 0) + 1));
    const c = LM.completeness(o); const pk = LM.pkg(o.pkg || 'classic', S.cfg);
    const sel = W.sel.size;
    return `<h2>התמונות</h2><p class="sub">בחרו כמה תמונות בבת אחת, ואחר כך סמנו קבוצה ושייכו אותה לתקופה. מומלץ ${c.minPhotos}–${pk.photos} תמונות.</p>
    <div class="wz-sec"><label class="drop" for="phIn" id="drop"><span class="ic">${ic('upload', 'l')}</span><b>בחירת תמונות מהגלריה</b><span class="muted small">אפשר לבחור הרבה בבת אחת · JPG, PNG, HEIC</span></label>
    <input type="file" id="phIn" class="sr" accept="image/*" multiple>
    <div class="row between" style="margin-top:12px"><span class="small"><b>${all.length}</b> תמונות${all.length ? ` · ${all.filter((p) => p.cat).length} משויכות` : ''}</span><div class="meter ${all.length >= c.minPhotos ? 'ok' : ''}" style="width:140px"><i style="width:${Math.min(100, (all.length / c.minPhotos) * 100)}%"></i></div></div></div>
    ${all.length ? `<div class="ph-tools">
      ${sel ? `<div class="selbar"><b>${sel} נבחרו · שייכו ל:</b><div class="chips">${C.photoCats.map((ct) => `<button type="button" class="chip" data-assign="${ct.id}">${ct.label}</button>`).join('')}</div><button type="button" class="btn sm light" data-clearsel>ביטול</button><button type="button" class="btn sm light" data-delsel>${ic('trash', 's')} הסרה</button></div>`
        : `<div class="row between"><span class="small muted">טיפ: הקישו על תמונות כדי לבחור כמה יחד</span><button type="button" class="link" data-selall>בחירת הכול${W.filter !== 'all' ? ' בתצוגה' : ''}</button></div>`}
      <div class="chips" style="flex-wrap:nowrap;overflow-x:auto;padding-bottom:2px">${[['all', 'הכול', all.length], ['none', 'ללא שיוך', counts.none || 0]].concat(C.photoCats.filter((ct) => counts[ct.id]).map((ct) => [ct.id, ct.label, counts[ct.id]])).map(([v, l, n]) => `<button type="button" class="chip ${W.filter === v ? 'on' : ''}" data-filter="${v}" style="flex:none">${l} <span class="cnt">${n}</span></button>`).join('')}</div>
    </div>
    <div class="ph-grid" id="phGrid">${list.map((p) => `<button type="button" class="ph ${W.sel.has(p.id) ? 'on' : ''}" data-ph="${p.id}" aria-pressed="${W.sel.has(p.id)}" aria-label="תמונה ${esc(p.name)}">${ui.img(p.url, '')}<span class="sel">${W.sel.has(p.id) ? ic('check', 's') : ''}</span><span class="tag ${p.cat ? '' : 'none'}">${p.cat ? esc((C.photoCats.find((x) => x.id === p.cat) || {}).label || '') : 'ללא שיוך'}</span></button>`).join('')}<span id="upSlots"></span></div>
    ${!list.length ? '<p class="empty">אין תמונות בסינון הזה</p>' : ''}` : '<div class="ph-grid" id="phGrid"><span id="upSlots"></span></div>'}
    <div class="wz-sec notice">${ic('shield', 's')}<span>התמונות נשמרות באחסון פרטי ומוצגות רק לכם ולצוות ההפקה. </span></div>`;
  }

  function summaryStep() {
    const o = W.o; const pr = LM.pricing(o, S.cfg); const pk = LM.pkg(o.pkg, S.cfg); const c = LM.completeness(o);
    const ev = C.events.find((e) => e.id === o.event.type);
    const row = (t, v, step) => `<div class="sum-sec"><div><dt>${t}</dt><dd>${v}</dd></div><button type="button" class="link" data-go="${step}">עריכה</button></div>`;
    const missing = c.items.filter((i) => !i.ok);
    return `<h2>סיכום ההזמנה</h2><p class="sub">בדקו שהכול נכון. אחרי התשלום תקבלו דף מעקב אישי.</p>
    <div class="wz-sec card"><dl style="margin:0">
      ${row('האירוע', esc(ev ? (o.event.type === 'other' ? o.event.custom || 'אחר' : ev.label) : '—') + ' · ' + (o.event.date ? U.fmtDay(o.event.date) : 'תאריך טרם נקבע'), 0)}
      ${row('חבילה', pk ? `${esc(pk.name)} · ${esc(pk.minutes)}${pr.extras.length ? ' · ' + pr.extras.map((e) => esc(e.label)).join(', ') : ''}` : '—', 1)}
      ${row('גיבור הסרט', esc(o.hero.name || '—') + (o.hero.nickname ? ` (${esc(o.hero.nickname)})` : ''), 2)}
      ${row('סיפור', o.story.mode === 'doc' ? (o.story.doc ? 'מסמך: ' + esc(o.story.doc.name) : 'טרם הועלה מסמך') : `${c.storyLen.toLocaleString('he-IL')} תווים${o.story.mode === 'stations' ? ` · ${c.filled.length} תחנות` : ''}`, 3)}
      ${row('תמונות', `${c.photos} תמונות`, 4)}
      ${row('סגנון', o.style.mood ? esc((C.moods.find((m) => m.id === o.style.mood) || {}).label) + ' · ' + esc((C.narration.find((n) => n.id === o.style.narration) || {}).label || '') + ' · הומור: ' + C.humor[o.style.humor] : 'טרם נבחר', 5)}
      ${row('פרטי קשר', esc(o.contact.name || '—') + ' · <span class="ltr">' + esc(o.contact.phone || '') + '</span>', 6)}
    </dl></div>
    <div class="wz-sec card">
      <div class="row between"><b>מוכנות החומרים</b><span class="small">${c.score}%</span></div><div class="meter ${c.score === 100 ? 'ok' : ''}" style="margin:8px 0 12px"><i style="width:${c.score}%"></i></div>
      ${missing.length ? `<p class="small muted">חסרים עוד: ${missing.map((m) => esc(m.label)).join(' · ')}. אין בעיה להשלים אחרי התשלום: נבקש בדיוק מה שחסר, ותוכלו להשלים מהטלפון.</p>` : '<p class="small" style="color:var(--ok)">כל החומרים במקום. אפשר להתחיל להפיק מיד אחרי התשלום.</p>'}
    </div>
    <div class="wz-sec card">
      <div class="sum-sec"><span>${esc(pk ? 'חבילת ' + pk.name : '')}</span><b>${U.money(pr.base)}</b></div>
      ${pr.extras.map((e) => `<div class="sum-sec"><span>${esc(e.label)}</span><b>${U.money(e.price)}</b></div>`).join('')}
      <div class="sum-sec"><b>סך הכול לתשלום</b><b style="font:500 26px var(--display)">${U.money(pr.total)}</b></div>
      <div class="paybox" style="margin-top:12px"><div class="row" style="margin-bottom:6px;gap:8px;font-weight:600">${ic('card', 's')} תשלום מאובטח</div>
        <p class="small muted">אחרי שליחת ההזמנה נשלח אליכם קישור לתשלום מאובטח. לא מזינים כאן פרטי כרטיס, וההפקה מתחילה עם התשלום.</p>
        <button type="button" class="btn gold block" style="margin-top:12px" data-pay ${!pk || !o.hero.name || !o.contact.phone ? 'disabled' : ''}>שליחת ההזמנה · ${U.money(pr.total)}</button>
        ${!pk || !o.hero.name || !o.contact.phone ? '<p class="err-msg">כדי לשלוח את ההזמנה צריך לבחור חבילה, למלא שם לגיבור הסרט וטלפון.</p>' : ''}
      </div>
    </div>`;
  }

  /* --- wizard behaviour --- */
  const setPath = (path, v) => { const ks = path.split('.'); let t = W.o; ks.slice(0, -1).forEach((k) => (t = t[k] = t[k] || {})); t[ks.at(-1)] = v; };
  function bindWizard(id) {
    const body = document.getElementById('wzBody'); const o = W.o;
    body.addEventListener('input', (e) => {
      const t = e.target;
      if (t.dataset.bind) { setPath(t.dataset.bind, t.type === 'checkbox' ? t.checked : t.value); if (t.type === 'checkbox' && t.dataset.bind === 'event.unknownDate') { if (t.checked) o.event.date = ''; return redraw(); } if (W.created) save(); if (t.dataset.bind === 'story.free') { const fc = document.getElementById('freeCount'); if (fc) fc.textContent = t.value.length.toLocaleString('he-IL') + ' תווים'; } }
      if (t.dataset.station) { o.story.stations[t.dataset.station] = t.value; save(); }
      if (t.dataset.humor != null) { o.style.humor = +t.value; save(); redraw(); }
    });
    body.addEventListener('change', (e) => {
      const t = e.target;
      if (t.dataset.extra) { o.extras = t.checked ? [...new Set([...o.extras, t.dataset.extra])] : o.extras.filter((x) => x !== t.dataset.extra); save(); const el = document.getElementById('pkTotal'); if (el) el.textContent = U.money(LM.pricing(o, S.cfg).total); }
      if (t.id === 'evDate') { redraw(); }
      if (t.id === 'phIn') { upload(Array.from(t.files || [])); t.value = ''; }
      if (t.id === 'docIn') { handleDoc(t.files && t.files[0]); t.value = ''; }
    });
    body.addEventListener('click', (e) => {
      const b = e.target.closest('button,[data-ph]'); if (!b) return;
      const d = b.dataset;
      if (d.ev) { o.event.type = d.ev; W.err = {}; save(); redraw(); if (d.ev === 'other') setTimeout(() => document.getElementById('evCustom')?.focus(), 30); }
      else if (d.pk) { o.pkg = d.pk; W.err = {}; save(); redraw(); }
      else if (d.gender) { o.hero.gender = d.gender; save(); redraw(); }
      else if (d.trait) { const tr = o.hero.traits; if (tr.includes(d.trait)) o.hero.traits = tr.filter((x) => x !== d.trait); else if (tr.length < 4) o.hero.traits = [...tr, d.trait]; else return ui.toast('אפשר לבחור עד 4 תכונות', 'err'); save(); redraw(); }
      else if (d.mode) { o.story.mode = d.mode; save(); redraw(); }
      else if (d.open) { W.open = W.open === d.open ? null : d.open; redraw(); if (W.open) setTimeout(() => document.querySelector(`[data-station="${W.open}"]`)?.focus(), 30); }
      else if (d.nextq) { W.qi[d.nextq] = (W.qi[d.nextq] || 0) + 1; redraw(); }
      else if (d.mood) { o.style.mood = d.mood; W.err = {}; save(); redraw(); }
      else if (d.narr) { o.style.narration = d.narr; save(); redraw(); }
      else if (d.music) { o.style.music = d.music; save(); redraw(); }
      else if (d.el) { const el = o.style.elements; o.style.elements = el.includes(d.el) ? el.filter((x) => x !== d.el) : [...el, d.el]; save(); redraw(); }
      else if (d.chan) { o.contact.channel = d.chan; save(); redraw(); }
      else if (d.ph) { W.sel.has(d.ph) ? W.sel.delete(d.ph) : W.sel.add(d.ph); redraw(); }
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
    top.querySelector('[data-prev]')?.addEventListener('click', () => { const steps = W.edit ? [3, 4, 5] : STEPS.map((_, i) => i); go(steps[steps.indexOf(W.step) - 1]); });
    top.querySelector('[data-next]')?.addEventListener('click', next);
    top.querySelector('[data-paybar]')?.addEventListener('click', (e) => pay(e.currentTarget));
  }
  const redraw = () => { const y = window.scrollY; renderWizard(); window.scrollTo({ top: y }); };
  function validate(id) {
    const o = W.o; W.err = {};
    if (id === 'event') { if (!o.event.type) W.err.event = 1; if (o.event.type === 'other' && !o.event.custom.trim()) W.err.custom = 1; }
    if (id === 'pkg' && !o.pkg) W.err.pkg = 1;
    if (id === 'hero' && !o.hero.name.trim()) W.err.name = 1;
    if (id === 'contact') { if (!o.contact.name.trim()) W.err.cname = 1; if (!/^0(5\d|7\d)[-\s]?\d{3}[-\s]?\d{4}$/.test(o.contact.phone.trim())) W.err.phone = 1; if (o.contact.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(o.contact.email)) W.err.email = 1; if (!o.contact.consent) W.err.consent = 1; }
    return !Object.keys(W.err).length;
  }
  async function next() {
    const id = STEPS[W.step].id;
    if (!validate(id)) { redraw(); setTimeout(() => (document.querySelector('.err, .err-msg') || {}).scrollIntoView?.({ block: 'center', behavior: 'smooth' }), 30); return; }
    if (W.edit) { const steps = [3, 4, 5]; const i = steps.indexOf(W.step); if (i === steps.length - 1) { await save(null, true); ui.toast('נשמר. הסטודיו קיבל עדכון'); location.hash = '#track-' + W.o.id; return; } return go(steps[i + 1]); }
    go(W.step + 1);
  }
  async function go(i) {
    if (i == null || i < 0 || i >= STEPS.length) return;
    if (!W.created && !W.edit) { if (i > 0 && !validate('event')) return redraw(); }
    W.step = i; W.o.step = Math.max(W.o.step || 0, i); W.sel.clear(); W.filter = 'all';
    await save(null, true);
    renderWizard();
  }

  async function upload(files) {
    if (!files.length) return;
    if (!W.created) await save(null, true);
    const slots = document.getElementById('upSlots');
    const big = files.filter((f) => f.size > 40 * 1024 * 1024); if (big.length) ui.toast(`${big.length} קבצים גדולים מדי (מעל 40MB) דולגו`, 'err');
    const list = files.filter((f) => f.size <= 40 * 1024 * 1024 && (f.type.startsWith('image/') || /\.(heic|heif)$/i.test(f.name)));
    let done = 0, failed = 0;
    const ph = list.map(() => { const el = document.createElement('div'); el.className = 'ph up'; el.innerHTML = '<span class="spin dark"></span>'; slots && slots.before(el); return el; });
    const cat = W.filter !== 'all' && W.filter !== 'none' ? W.filter : '';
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
    if (done) ui.toast(`${done} תמונות הועלו${cat ? '' : '. עכשיו סמנו ושייכו לתקופות'}`);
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
    if (!validate('contact')) { W.step = 6; renderWizard(); return; }
    btn.disabled = true; btn.innerHTML = '<span class="spin"></span> שולחים את ההזמנה…';
    try {
      await save(null, true);
      const res = await LM.pay.charge({ amount: LM.pricing(o, S.cfg).total, order: o.id });
      const patch = LM.flow.pay(o, S.cfg, res);
      await LM.data.patch(LM.data.uid, o.id, patch);
      W.o = null; location.hash = '#track-' + o.id;
      ui.modal(`<div style="text-align:center;padding:10px 4px"><div class="empty" style="padding:6px"><div class="ic" style="background:var(--okBg);color:var(--ok)">${ic('check', 'l')}</div></div>
        <h3 style="font-size:26px">ההזמנה התקבלה!</h3><p class="muted" style="margin:10px 0 18px">מספר ההזמנה: ${U.ltr(res.ref)}. בקרוב יגיע אליכם קישור לתשלום מאובטח. ${patch.status === 'materials' ? 'ריכזנו בדף המעקב את מה שעוד חסר, כדי שתוכלו להשלים בקצב שלכם.' : 'הסטודיו כבר קיבל את כל החומרים.'}</p>
        <button class="btn gold block" data-close>מעולה</button></div>`);
    } catch (e) { console.error(e); btn.disabled = false; btn.textContent = 'נסו שוב'; ui.toast('שליחת ההזמנה נכשלה, נסו שוב', 'err'); }
  }

  /* ---------- my orders ---------- */
  LM.client.mine = () => {
    const list = U.sortBy(S.mine, 'updatedAt', -1);
    app().innerHTML = header() + `<main class="wrap" style="padding-block:34px 80px;max-width:820px">
      <div class="row between" style="margin-bottom:18px"><h1 style="font-size:clamp(30px,5vw,40px)">ההזמנות שלי</h1><a class="btn sm gold" href="#start">${ic('plus', 's')} סרט חדש</a></div>
      ${!S.mineLoaded ? '<div class="loading" style="min-height:30vh"><div class="spin dark"></div></div>' : !list.length ? `<div class="card empty"><div class="ic">${ic('film', 'l')}</div><h3>עוד אין כאן סרטים</h3><p style="margin:6px 0 16px">כשתתחילו הזמנה היא תישמר כאן, ותוכלו להמשיך מכל מכשיר.</p><a class="btn gold" href="#start">מתחילים את הסרט</a></div>` :
      `<div class="mine">${list.map((o) => { const ph = U.vals(o.photos)[0]; const draft = o.status === 'draft'; return `<a class="card" href="${draft ? '#draft-' + esc(o.id) : '#track-' + esc(o.id)}">
        ${ph ? ui.img(ph.url, '', 'thumb') : `<span class="thumb" style="display:grid;place-items:center;color:var(--goldT)">${ic('film', 'l')}</span>`}
        <span class="grow"><b style="display:block;font-size:17px">${esc(o.hero && o.hero.name || 'סרט חדש')}</b><span class="small muted">${esc((C.events.find((e) => e.id === (o.event && o.event.type)) || {}).label || 'אירוע')}${o.event && o.event.date ? ' · ' + U.fmtShort(o.event.date) : ''} · ${U.ltr(o.code)}</span></span>
        <span style="text-align:left">${draft ? `<span class="badge mute">טיוטה · שלב ${(o.step || 0) + 1}/8</span><br><span class="small" style="color:var(--goldT);font-weight:600">המשך מילוי ←</span>` : `<span class="badge ${C.status[o.status].tone}">${esc(C.status[o.status].client)}</span>`}${U.vals(o.requests).some((r) => r.status === 'open') ? '<br><span class="badge warn" style="margin-top:4px">יש בקשה מהסטודיו</span>' : ''}</span></a>`; }).join('')}</div>`}
      ${LM.data.mode === 'cloud' ? `<p class="small muted" style="margin-top:18px">${ic('lock', 's')} ההזמנות שמורות בחשבון שלך ומסונכרנות בין מכשירים.</p>` : `<p class="small muted" style="margin-top:18px">${ic('lock', 's')} ההזמנות שמורות בדפדפן הזה.</p>`}
    </main>` + footer();
    bindScrollLinks();
  };

  /* ---------- tracking ---------- */
  LM.client.track = (oid) => {
    const o = S.mine.find((x) => x.id === oid);
    if (!o) { app().innerHTML = header() + `<div class="loading">${S.mineLoaded ? `<div class="empty"><h3>ההזמנה לא נמצאה</h3><p>ייתכן שהיא שייכת לחשבון אחר.</p><a class="btn" href="#my" style="margin-top:14px">ההזמנות שלי</a></div>` : '<div class="spin dark"></div>'}</div>`; return; }
    if (o.status === 'draft') { location.hash = '#draft-' + o.id; return; }
    const si = C.stepIndex(o.status); const c = LM.completeness(o); const ev = C.events.find((e) => e.id === (o.event && o.event.type));
    const reqs = U.sortBy(U.vals(o.requests), 'at', -1); const open = reqs.filter((r) => r.status === 'open');
    const versions = U.sortBy(U.vals(o.delivery && o.delivery.versions), 'n', -1); const cur = o.delivery && o.delivery.versions && o.delivery.versions[o.delivery.current];
    const pk = LM.pkg(o.pkg, S.cfg) || { revisions: 1 };
    const usedRev = U.vals(o.revisions).length; const leftRev = Math.max(0, pk.revisions - usedRev);
    const days = o.event && o.event.date ? U.daysUntil(o.event.date) : null;
    const canEdit = ['new', 'materials', 'script'].includes(o.status);
    const msgs = U.sortBy(U.vals(o.outbox), 'at', -1);
    const explain = {
      new: 'ההזמנה אצלנו. הצוות עובר על החומרים ויתחיל בתסריט בימים הקרובים.', materials: 'כדי להתחיל להפיק אנחנו צריכים עוד כמה דברים קטנים. ריכזנו אותם כאן למטה.',
      script: 'אנחנו כותבים את התסריט על בסיס הסיפור שלכם. עוד אפשר להוסיף תמונות וסיפורים.', production: 'שחזור, הנפשה, קריינות ומוזיקה. נעדכן כשהגרסה הראשונה מוכנה.',
      review: 'הגרסה מוכנה! צפו, ואשרו או בקשו תיקונים.', revision: 'קיבלנו את ההערות ואנחנו מתקנים. נעדכן כשהגרסה החדשה תעלה.', delivered: 'הסרט מוכן ומאושר. מזל טוב!', archived: 'הסרט נמסר. הקובץ זמין להורדה.',
    }[o.status];
    app().innerHTML = header() + `
    <div class="trk-head"><div class="wrap">
      <a href="#my" class="small" style="color:#c9cddd;text-decoration:none">${ic('right', 's')} ההזמנות שלי</a>
      <h1 style="margin-top:10px">הסרט של ${esc(o.hero && (o.hero.nickname || o.hero.name))}</h1>
      <div class="meta"><span>${esc(ev ? (o.event.type === 'other' ? o.event.custom : ev.label) : '')}</span>${o.event && o.event.date ? `<span>${ic('cal', 's')} ${U.fmtDay(o.event.date)}${days != null && days >= 0 ? ` · עוד ${days} ימים` : ''}</span>` : ''}<span>הזמנה ${U.ltr(o.code)}</span></div>
    </div></div>
    <main class="wrap trk-main">
      <div class="stack" style="margin:0">
        <section class="card">
          <div class="row between"><h3>${esc(C.status[o.status].client)}</h3>${o.deadline && si < 5 ? `<span class="small muted">מסירה משוערת: ${U.fmtShort(o.deadline)}</span>` : ''}</div>
          <div class="stepper">${C.clientSteps.map((s, i) => `<div class="${i < si ? 'done' : i === si ? 'cur' : ''}"><i></i><span>${s.label}</span></div>`).join('')}</div>
          <p class="muted" style="margin-top:8px">${esc(explain || '')}</p>
        </section>

        ${open.length ? `<section class="card" id="reqs"><h3 style="margin-bottom:12px">${ic('bell')} הסטודיו מבקש ממך</h3>
          ${open.map((r) => `<div class="req"><p>${esc(r.text)}</p>
            <div class="row" style="margin-top:12px">
              ${r.kind === 'photos' ? `<label class="btn sm" for="rq-${esc(r.id)}">${ic('upload', 's')} העלאת תמונות</label><input type="file" id="rq-${esc(r.id)}" class="sr" accept="image/*" multiple data-rqup="${esc(r.id)}">` : ''}
              ${r.kind === 'story' ? `<a class="btn sm" href="#edit-${esc(o.id)}-3">${ic('edit', 's')} השלמת הסיפור</a>` : ''}
              <button class="btn sm ghost" data-reply="${esc(r.id)}">${r.kind === 'other' ? 'תשובה' : 'הוספת הערה'}</button>
              <button class="btn sm ghost" data-done="${esc(r.id)}">${ic('check', 's')} טופל</button>
            </div></div>`).join('')}
          <button class="btn gold block" style="margin-top:14px" data-alldone>סיימתי להשלים, אפשר להתחיל</button>
        </section>` : ''}

        ${cur ? `<section class="card" id="film">
          <div class="row between" style="margin-bottom:12px"><h3>${ic('film')} ${esc(cur.name || 'הסרט')}</h3>${versions.length > 1 ? `<span class="badge mute">${versions.length} גרסאות</span>` : ''}</div>
          <div class="player"><video controls playsinline preload="metadata" ${/sample-film/.test(cur.url) ? 'poster="media/demo/film-poster.jpg"' : ''} src="${esc(U.safeUrl(cur.url))}" id="vid"></video></div>
          ${cur.note ? `<p class="small muted" style="margin-top:10px">מהסטודיו: ${esc(cur.note)}</p>` : ''}
          ${o.status === 'review' ? `<div class="row" style="margin-top:14px"><button class="btn gold grow" data-approve>${ic('check', 's')} מאשרים את הסרט</button><button class="btn ghost grow" data-revise ${leftRev ? '' : 'disabled'}>${ic('edit', 's')} בקשת תיקון</button></div><p class="small muted" style="margin-top:8px">נותרו ${leftRev} מתוך ${pk.revisions} סבבי תיקונים בחבילה.</p>` : ''}
          ${o.status === 'revision' ? `<div class="notice warn" style="margin-top:12px">${ic('clock', 's')}<span>בקשת התיקון התקבלה. נעדכן כשהגרסה המתוקנת מוכנה.</span></div>` : ''}
          ${['delivered', 'archived'].includes(o.status) ? `<div class="row" style="margin-top:14px"><button class="btn gold grow" data-dl>${ic('download', 's')} הורדת הסרט</button></div><p class="small muted" style="margin-top:8px">הקישור פרטי. שמרו את הקובץ אצלכם: החומרים יימחקו ${S.cfg.retentionDays || 60} יום אחרי המסירה.</p>` : ''}
        </section>` : ''}

        ${!['delivered', 'archived'].includes(o.status) ? `<section class="card">
          <div class="row between"><h3>החומרים שלכם</h3><span class="small">${c.score}%</span></div>
          <div class="meter ${c.score === 100 ? 'ok' : ''}" style="margin:10px 0 14px"><i style="width:${c.score}%"></i></div>
          <ul class="chk">${c.items.map((i) => `<li class="${i.ok ? 'y' : 'n'}"><span class="dot">${i.ok ? ic('check', 's') : '!'}</span><span>${esc(i.label)}${!i.ok && i.hint ? ` <span class="muted small">· ${esc(i.hint)}</span>` : ''}</span></li>`).join('')}</ul>
          ${canEdit ? `<div class="row" style="margin-top:16px"><a class="btn sm" href="#edit-${esc(o.id)}-4">${ic('photo', 's')} תמונות</a><a class="btn sm ghost" href="#edit-${esc(o.id)}-3">${ic('edit', 's')} הסיפור</a><a class="btn sm ghost" href="#edit-${esc(o.id)}-5">${ic('star', 's')} סגנון</a></div>` : '<p class="small muted" style="margin-top:12px">ההפקה בעיצומה, ולכן החומרים נעולים לעריכה. צריכים לשנות משהו? כתבו לנו דרך בקשת התיקון.</p>'}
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
})();
