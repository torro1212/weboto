/* LifeMovie — the helper on the order screens: quick answers to what people ask while ordering, and a message to the studio
 * when the answer is not there (POST /api/support, worker/support.js). The answers read prices, packages and times from the
 * catalog and the studio's settings, so they stay right when those change. Opened from the button in the wizard (data-help). */
window.LM = window.LM || {};
(() => {
  const U = LM.U, C = LM.C, ui = LM.ui, S = LM.state; const ic = ui.ic; const esc = (v) => U.esc(v);
  const MAIL = 'support@lifemovie.co.il';
  const cfg = () => S.cfg || {};
  const pkgs = () => C.packages.map((p) => LM.pkg(p.id, cfg()));
  const cur = () => (LM.wz && LM.wz.o) || null;
  const curPkg = () => { const o = cur(); return o && o.pkg ? LM.pkg(o.pkg, cfg()) : null; };
  const list = (rows) => `<ul class="hl-list">${rows.map((r) => `<li>${r}</li>`).join('')}</ul>`;
  const firstName = (n) => String(n || '').trim().split(/\s+/)[0] || '';

  // where the customer is: a wizard step, the login code, or completing materials after payment
  function where() {
    const W = LM.wz; const h = (location.hash || '').slice(1);
    if (!W || !W.o || !(h === 'start' || h.startsWith('draft-') || h.startsWith('edit-'))) return 'other';
    if (W.edit) return 'edit';
    if (W.otp) return 'code';
    return ((LM.client.STEPS || [])[W.step] || {}).id || 'other';
  }

  const TOPICS = [['login', 'כניסה וקוד'], ['order', 'החבילה וההזמנה'], ['story', 'הסיפור'], ['photos', 'תמונות'], ['pay', 'מחיר ותשלום'], ['after', 'אחרי ההזמנה']];
  // [id, topic, the steps where it comes first, question, answer (html)]
  const FAQ = [
    ['code-missing', 'login', ['code', 'start'], 'הקוד לא מגיע. מה עושים?',
      () => 'קודם בודקים שמספר הנייד נכון. קוד חדש אפשר לבקש אחרי חצי דקה, בלחיצה על "שליחה שוב". עדיין לא מגיע? כתבו לנו כאן למטה, ונעזור לכם להיכנס.'],
    ['code-wrong', 'login', ['code'], 'כתוב שהקוד שגוי',
      () => 'הקוד בתוקף 10 דקות, ורק הקוד האחרון שנשלח עובד. ביקשתם כמה קודים? מקלידים את האחרון. עברו 10 דקות? מבקשים קוד חדש.'],
    ['why-code', 'login', ['start', 'code'], 'למה צריך קוד?',
      () => 'הקוד פותח לכם חשבון אישי, וההזמנה נשמרת בו. ככה רק אתם רואים אותה, ואפשר להמשיך מכל מכשיר עם אותו מספר.'],
    ['which-pkg', 'order', ['start'], 'איזו חבילה מתאימה לנו?',
      () => { const ps = pkgs(); const f = ps.find((p) => p.featured);
        return `בקצרה:${list(ps.map((p) => `<b>${esc(p.name)}:</b> ${esc(p.minutes)}, עד ${esc(p.photos)} תמונות, ${U.money(p.price)}`))}${f ? `החבילה הכי מומלצת: ${esc(f.name)}. ` : ''}אפשר להחליף חבילה עד התשלום.`; }],
    ['change-pkg', 'order', ['start', 'pay'], 'אפשר להחליף חבילה אחר כך?',
      () => 'כן, עד התשלום: חוזרים לשלב "חבילה ופרטים" ובוחרים אחרת, והמחיר מתעדכן. אחרי התשלום החבילה כבר לא משתנה.'],
    ['extras', 'order', ['start'], 'מה אפשר להוסיף לחבילה?',
      () => { const o = cur() || { pkg: '', extras: [] }; return `התוספות לא חובה:${list(C.extrasFor(o).map((e) => `<b>${esc(e.label)}:</b> ${esc(e.desc)}. ${U.money(LM.extraUnit(e, o, cfg()))}${e.unit ? ' ' + esc(e.unit) : ''}`))}`; }],
    ['narration', 'order', ['start', 'story'], 'יש קריינות בסרט?',
      () => { const ps = pkgs(); const w = ps.filter((p) => p.features.some((f) => /קריינות/.test(f))).map((p) => esc(p.name)); const wo = ps.filter((p) => !p.features.some((f) => /קריינות/.test(f))).map((p) => esc(p.name));
        return `קריינות בקול AI, בקול גברי או נשי לבחירתכם, כלולה ב${w.join(' וב')}.${wo.length ? ` ב${wo.join(' וב')} אין קריינות: הסיפור מסופר בכתוביות ובמוזיקה.` : ''} יש שם או מילה שחשוב שייאמרו נכון? לוחצים על המיקרופון הקטן ליד השדה ומקליטים אותם, והקריינות תגה אותם כמו שאתם אומרים. ההקלטות משמשות רק להפקה, ונמחקות עם שאר החומרים.`; }],
    ['price', 'pay', ['start', 'pay'], 'המחיר למטה הוא המחיר הסופי?',
      () => 'כן. הוא כולל את החבילה ואת התוספות שבחרתם, בלי תוספות נסתרות. משנים חבילה או תוספת? הוא מתעדכן מיד.'],
    ['later', 'order', ['story', 'photos', 'start', 'event'], 'אפשר לעצור ולהמשיך אחר כך?',
      () => 'בטח. הכול נשמר אוטומטית תוך כדי. לפני התשלום חוזרים מתי שנוח דרך "ההזמנות שלי". אחרי התשלום, בסיפור ובתמונות, לוחצים "אמשיך אחר כך" וחוזרים מדף ההזמנה. אחרי אימות הנייד אפשר להמשיך גם ממכשיר אחר. הזמנה שלא שולמה נשמרת 30 יום מהשינוי האחרון.'],
    ['surprise', 'order', ['event', 'start', 'story'], 'זו הפתעה. הוא או היא ידעו על הסרט?',
      () => 'רק אם תספרו. כל ההודעות על ההזמנה מגיעות אליכם: לאזור האישי שלכם, וב-SMS לנייד שלכם כשהסרט מוכן.'],
    ['story-little', 'story', ['story', 'edit'], 'לא זוכרים מספיק לסיפור',
      () => 'זה בסדר גמור. עונים על מה שזוכרים, ומדלגים על השאר. גם כמה מילים בכל שאלה מספיקות, ואנחנו בונים מהן תסריט. יש מכתב, ברכה או סיפור כתוב? מעלים אותו בחלק "השאלות והסיפור".'],
    ['tribute', 'story', ['event', 'story'], 'הסרט לזכר מישהו. זה מתאים?',
      () => 'כן. באירוע בוחרים "מחווה והנצחה", והשאלות משתנות בהתאם. ההודעות שתקבלו יהיו מנוסחות בהתאם.'],
    ['photos-count', 'photos', ['photos', 'edit'], 'כמה תמונות צריך?',
      () => { const p = curPkg(); const c = p && cur() ? LM.completeness(cur()) : null;
        return `${p && c ? `בחבילת ${esc(p.name)} מומלץ ${c.minPhotos} עד ${esc(p.photos)} תמונות. ` : `זה תלוי בחבילה:${list(pkgs().map((x) => `<b>${esc(x.name)}:</b> עד ${esc(x.photos)} תמונות`))}`}אין תמונות לנושא מסוים? פשוט מדלגים. גם תמונות ישנות, דהויות או מקופלות מתאימות.`; }],
    ['photos-fail', 'photos', ['photos', 'edit'], 'התמונות לא עולות',
      () => 'בודקים שהחיבור לאינטרנט יציב, ומעלים כמה תמונות בכל פעם ולא את כל הגלריה. כל תמונה יכולה להיות עד 40MB. תמונה שמסומנת "לא נתמך"? שומרים אותה כ-JPG או PNG ומעלים שוב. עדיין נתקע? כתבו לנו מה מופיע על המסך.'],
    ['photos-album', 'photos', ['photos'], 'התמונות שלי באלבום, לא בטלפון',
      () => 'מצלמים אותן עם הטלפון: באור יום, בלי פלאש, ומלמעלה, כדי שלא תהיה השתקפות. אנחנו משפרים ומשחזרים תמונות ישנות.'],
    ['photos-later', 'photos', ['photos', 'pay', 'edit'], 'אפשר להוסיף תמונות אחרי התשלום?',
      () => 'כן, ככה זה עובד: מיד אחרי התשלום ממלאים את הסיפור ומעלים תמונות. זמן ההפקה נספר מהרגע שלוחצים "שליחה לסטודיו", ואפשר להוסיף תמונות מדף ההזמנה גם אחרי זה.'],
    ['privacy', 'photos', ['photos'], 'מי רואה את התמונות שלנו?',
      () => `רק אתם וצוות ההפקה. הן נשמרות באחסון פרטי. כדי לשחזר ולהנפיש אותן, התמונות שבחרנו עוברות לכלי AI של ספקים שמעבדים בשבילנו רק לצורך ההפקה, כמפורט במדיניות הפרטיות. הן נמחקות אוטומטית ${esc(cfg().retentionDays || 30)} יום אחרי מסירת הסרט (בסרט הנצחה, 14 יום נוספים), ולפני כן אפשר להוריד אותן.`],
    ['pay-how', 'pay', ['pay'], 'איך משלמים?',
      () => 'אחרי בחירת החבילה ואימות הנייד לוחצים "לתשלום", ומשלמים בעמוד תשלום מאובטח. את פרטי הכרטיס לא מקלידים אצלנו באתר. מופיעה הודעה שהתשלום עוד לא נפתח? ההזמנה שמורה, ואפשר לחזור ולשלם דרך "ההזמנות שלי".'],
    ['time', 'after', ['event', 'pay', 'start'], 'תוך כמה זמן הסרט מוכן?',
      () => `לפי החבילה:${list(pkgs().map((p) => `<b>${esc(p.name)}:</b> ${esc(C.timeLabel(p.days))}`))}הזמן הוא עד הגרסה הראשונה, בימי עסקים (א'–ה', בלי חגים וערבי חג), מהרגע שסימנתם שסיימתם להעלות את החומרים. הזמן שבו אתם צופים ומבקשים תיקונים לא נספר.`],
    ['cancel', 'after', ['pay'], 'אפשר לבטל את ההזמנה?',
      () => 'עד התשלום אין מה לבטל: פשוט לא משלמים, וטיוטה שלא שולמה נמחקת 30 יום אחרי השינוי האחרון. אחרי התשלום, ולפני שהתחלנו לעבוד, אפשר לבטל תוך 14 יום ולקבל את הכסף בחזרה, בניכוי 5% או 100 ₪ (הנמוך מביניהם). אחרי שהעבודה התחילה ועד מסירת הסרט עדיין אפשר לבטל, והניכוי תלוי בשלב שהסרט נמצא בו, כמו שמוצג באזור האישי. מבטלים בכפתור "ביטול הזמנה" באזור האישי. כל הפרטים בסעיף 6 ב<a href="#terms" target="_blank" rel="noopener">תקנון<span class="sr-only"> (נפתח בלשונית חדשה)</span></a>.'],
    ['delivery', 'after', ['pay', 'edit'], 'איך מקבלים את הסרט?',
      () => 'כשהגרסה הראשונה מוכנה, נשלח לכם SMS. צופים בה באזור האישי, ומאשרים או מבקשים תיקונים. כשהסרט נמסר, מורידים אותו מאותו מקום.'],
    ['revisions', 'after', ['pay'], 'אפשר לבקש תיקונים?',
      () => `כן. מסמנים את הרגע בסרט וכותבים מה לשנות. סבבי התיקונים הכלולים:${list(pkgs().map((p) => `<b>${esc(p.name)}:</b> ${+p.revisions === 1 ? 'סבב אחד' : esc(p.revisions) + ' סבבים'}${+p.roundPrice > 0 ? `, וכל סבב נוסף ${U.money(p.roundPrice)}` : ''}`))}`],
  ];
  const plain = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  // a search word matches at the start of a word, also after the usual Hebrew prefix letters (ו, ש, מ, ה, ב, ל, כ): "שיר" finds "השיר", not "מכשיר"
  const hit = (text, q) => { const t = text.toLowerCase(); return q.split(/\s+/).filter(Boolean).every((w) => { const x = w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); return new RegExp('(^|[^\u05d0-\u05eaa-z0-9])(?:[וש][ובהלמכ]?|מ[הב]?|[הבלכ])?' + x).test(t); }); };

  const H = { view: 'faq', q: '', form: null, sending: false, err: {}, sentTo: null, opened: 0 };
  let dlg = null;

  const item = ([id, , , q, a]) => `<details class="hl-q" data-q="${id}"><summary>${esc(q)}</summary><div class="hl-a">${a()}</div></details>`;
  function faqBody() {
    const at = where(); const s = H.q.trim().toLowerCase();
    const found = s ? FAQ.filter((f) => hit(f[3] + ' ' + plain(f[4]()), s)) : null;
    const here = FAQ.filter((f) => f[2].includes(at)).slice(0, 4);
    const rest = FAQ.filter((f) => !here.includes(f));
    const body = found
      ? (found.length ? found.map(item).join('') : `<p class="hl-none">לא מצאתי תשובה ל"${esc(H.q.trim())}". כתבו לנו, ונענה אישית.</p>`)
      : `${here.length ? `<h3 class="hl-h">שואלים הכי הרבה בשלב הזה</h3>${here.map(item).join('')}` : ''}
         ${TOPICS.map(([t, label]) => { const fs = rest.filter((f) => f[1] === t); return fs.length ? `<h3 class="hl-h">${label}</h3>${fs.map(item).join('')}` : ''; }).join('')}`;
    return body;
  }
  function faqView() {
    return `<div class="hl-hello"><img src="media/brand/helper.webp" alt="" width="84" height="89"><div><p class="hl-hi">היי! אני כאן כדי שלא תיתקעו.</p><p class="small muted">בחרו שאלה או חפשו. לא מצאתם? כתבו לנו בתחתית.</p></div></div>
      <div class="hl-search">${ic('search', 's')}<input class="in" id="hlSearch" type="search" placeholder="חיפוש: קוד, תמונות, תשלום…" aria-label="חיפוש בשאלות" value="${esc(H.q)}" autocomplete="off"></div>
      <div id="hlList">${faqBody()}</div><p class="sr-only" id="hlCount" aria-live="polite"></p>
      <div class="hl-write"><p><b>לא מצאתם תשובה?</b><br><span class="small muted">נחזור אליכם עד יום עסקים אחד.</span></p><button type="button" class="btn gold" data-hl="form">${ic('chat', 's')} כתבו לנו</button></div>`;
  }

  function prefill() {
    const o = cur(); const s = LM.auth && LM.auth.session && LM.auth.session();
    const c = (o && o.contact) || {};
    return { name: c.name || '', reply: c.phone || c.email || (s && s.to) || '', msg: '' };
  }
  function formView() {
    const f = H.form || (H.form = prefill()); const e = H.err;
    return `<p class="hl-hi" style="margin-top:0">ספרו לנו מה קרה, ונחזור אליכם עד יום עסקים אחד.</p>
      <form id="hlForm" novalidate>
        <label class="f" for="hlName">שם</label><input class="in" id="hlName" maxlength="80" autocomplete="name" value="${esc(f.name)}">
        <label class="f" for="hlReply" style="margin-top:12px">לאן לחזור אליכם? <span class="muted">(נייד או אימייל)</span></label>
        <input class="in ltr ${e.reply ? 'err' : ''}" id="hlReply" maxlength="120" inputmode="email" autocomplete="tel" value="${esc(f.reply)}" placeholder="050-0000000 או name@example.com" aria-required="true">
        ${e.reply ? '<p class="err-msg" role="alert">צריך מספר נייד ישראלי או כתובת אימייל, כדי שנוכל לחזור אליכם</p>' : ''}
        <label class="f" for="hlMsg" style="margin-top:12px">מה קרה?</label>
        <textarea class="in ${e.msg ? 'err' : ''}" id="hlMsg" rows="4" maxlength="2000" aria-required="true" placeholder="לדוגמה: הקוד לא מגיע לטלפון">${esc(f.msg)}</textarea>
        ${e.msg ? '<p class="err-msg" role="alert">כתבו לנו כמה מילים על מה שקרה</p>' : ''}
        <div class="hl-hp" aria-hidden="true"><label for="hlWeb">אתר</label><input id="hlWeb" tabindex="-1" autocomplete="off"></div>
        <p class="small muted" style="margin-top:10px">${ic('shield', 's')} נצרף להודעה את השלב שבו אתם נמצאים ואת מספר ההזמנה, כדי שנבין מהר. הפרטים משמשים רק כדי לענות לכם, כמפורט ב<a href="#privacy" target="_blank" rel="noopener">מדיניות הפרטיות<span class="sr-only"> (נפתח בלשונית חדשה)</span></a>.</p>
        ${e.send ? `<p class="err-msg" role="alert">${e.send}</p>` : ''}
        <div class="row hl-btns"><button type="button" class="btn ghost" data-hl="faq">${ic('right', 's')} לשאלות</button><button type="submit" class="btn gold grow" ${H.sending ? 'disabled' : ''}>${H.sending ? '<span class="spin"></span> שולחים…' : `${ic('send', 's')} שליחה`}</button></div>
      </form>`;
  }
  function sentView() {
    const n = firstName(H.form && H.form.name);
    return `<div class="hl-sent"><img src="media/brand/helper.webp" alt="" width="132" height="140">
      <h3>תודה${n ? ', ' + esc(n) : ''}! ההודעה אצלנו.</h3>
      <p>נחזור אליכם עד יום עסקים אחד${H.sentTo === 'phone' ? ', בטלפון או ב-SMS' : H.sentTo === 'email' ? ', במייל' : ''}. ההזמנה שמורה, אז אפשר להמשיך בינתיים או לחזור אליה אחר כך.</p>
      <button type="button" class="btn block" data-close>חזרה להזמנה</button></div>`;
  }
  const views = { faq: faqView, form: formView, sent: sentView };
  const title = () => (H.view === 'form' ? 'כתבו לנו' : H.view === 'sent' ? 'נשלח' : 'צריכים עזרה?');

  function paint(focus) {
    if (!dlg || !dlg.el.isConnected) return;
    dlg.el.querySelector('.mh h2').textContent = title();
    dlg.el.querySelector('.hl-body').innerHTML = views[H.view]();
    dlg.el.querySelector('.hl-body').scrollTop = 0;
    if (focus) setTimeout(() => { const f = dlg.el.querySelector(focus); if (f) f.focus(); }, 30);
  }
  function paintList() {
    const l = dlg && dlg.el.querySelector('#hlList'); if (!l) return; l.innerHTML = faqBody();
    const n = l.querySelectorAll('.hl-q').length; const c = dlg.el.querySelector('#hlCount'); if (c) c.textContent = H.q.trim() ? (n ? `${n} תשובות` : 'לא נמצאה תשובה') : '';
  }

  async function send() {
    const el = (id) => dlg.el.querySelector(id);
    const f = H.form; f.name = el('#hlName').value; f.reply = el('#hlReply').value; f.msg = el('#hlMsg').value;
    const r = f.reply.trim(); const okReply = U.isMobile(r) || U.isMail(r);
    H.err = { reply: !okReply, msg: f.msg.trim().length < 5 };
    if (H.err.reply || H.err.msg) { paint(H.err.reply ? '#hlReply' : '#hlMsg'); return; }
    H.sending = true; paint();
    try {
      if (!(LM.data.db && LM.data.db.call)) throw { code: 'send' };
      const W = LM.wz;
      await LM.data.db.call('POST', 'support', { name: f.name, reply: r, msg: f.msg, step: where(), oid: W && W.o && W.created ? W.o.id : '', hp: el('#hlWeb').value, ms: Date.now() - H.opened });
      H.sentTo = U.isMobile(r) ? 'phone' : 'email'; H.view = 'sent'; H.err = {};
      if (LM.track) LM.track.event('help_sent');
    } catch (e) {
      H.err = { send: e && e.code === 'rate' ? `שלחתם כמה הודעות ברצף. אפשר לנסות שוב בעוד שעה, או לכתוב ישירות ל-<a href="mailto:${MAIL}" class="ltr">${MAIL}</a>` : `ההודעה לא נשלחה, וזה לא בגללכם. נסו שוב בעוד רגע, או כתבו ישירות ל-<a href="mailto:${MAIL}" class="ltr">${MAIL}</a>` };
    }
    H.sending = false; paint(H.view === 'sent' ? '.hl-sent h3' : null);
  }

  function open() {
    if (dlg && dlg.el.isConnected) return;
    if (H.view === 'sent') { H.view = 'faq'; H.form = null; }
    H.err = {}; H.opened = Date.now();
    dlg = ui.modal(`<div class="mh"><h2>${title()}</h2><button class="icon-btn" data-close aria-label="סגירה">${ic('x')}</button></div><div class="hl-body">${views[H.view]()}</div>`, { onClose: () => { dlg = null; } });
    dlg.el.classList.add('help-dlg'); dlg.el.parentElement.classList.add('help-bg');
    if (LM.track) LM.track.event('help_open');
    // start on the title, not in the search box, so a phone does not open its keyboard over the answers
    setTimeout(() => { const t = dlg && dlg.el.querySelector('.mh h2'); if (t) { t.setAttribute('tabindex', '-1'); t.focus(); } }, 60);
    dlg.el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-hl]'); if (!b) return;
      if (b.dataset.hl === 'form') { H.view = 'form'; H.err = {}; paint('#hlMsg'); }
      else if (b.dataset.hl === 'faq') { const m = dlg.el.querySelector('#hlMsg'); if (m && H.form) H.form.msg = m.value; H.view = 'faq'; paint('#hlSearch'); }
    });
    dlg.el.addEventListener('input', (e) => { if (e.target.id === 'hlSearch') { H.q = e.target.value; paintList(); } });
    dlg.el.addEventListener('submit', (e) => { if (e.target.id === 'hlForm') { e.preventDefault(); if (!H.sending) send(); } });
  }

  // the button on the order screens (js/client.js renderWizard)
  const launcher = () => `<button type="button" class="hl-fab" data-help aria-haspopup="dialog" aria-label="צריכים עזרה? שאלות נפוצות והודעה אלינו"><img src="media/brand/helper-face.webp" alt="" width="40" height="40"><span class="hl-long">צריכים עזרה?</span><span class="hl-short">עזרה</span></button>`;
  document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('[data-help]')) { e.preventDefault(); open(); } });

  LM.help = { open, launcher, FAQ, where };
})();
