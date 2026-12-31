/* LifeMovie — studio (private back office) */
window.LM = window.LM || {};
(() => {
  const { U, C, ui } = LM; const ic = ui.ic, esc = U.esc;
  const S = LM.state;
  const app = () => document.getElementById('app');
  const ST = { tab: 'overview', filter: 'active', q: '', doc: {}, unsub: null, docFor: null, aiBusy: false };
  LM.st = ST;
  const live = () => S.all.filter((o) => o.status !== 'draft');
  // the customer's recordings of how a name or a word sounds
  const voiceOf = (o, key) => { const v = (o.voices || {})[key]; return v && v.url ? `<span class="vc"><audio controls preload="none" src="${esc(U.safeUrl(v.url))}" aria-label="${esc(C.voiceLabel(key))}" title="איך מבטאים"></audio></span>` : ''; };
  const heroOf = (o) => (o.hero && (o.hero.nickname || o.hero.name)) || 'ללא שם';
  const evLabel = (o) => { const e = C.events.find((x) => x.id === (o.event && o.event.type)); return e ? (o.event.type === 'other' ? o.event.custom || 'אחר' : e.label) : '—'; };
  const patch = (o, p) => LM.data.patch(o.clientId, o.id, p);
  const openReqs = (o) => U.vals(o.requests).filter((r) => r.status === 'open');
  const openRev = (o) => U.vals(o.revisions).filter((r) => r.status === 'open');
  // the fixes of one round; a round from before items were sent reads as one fix. done: ticked in the studio
  const revItems = (r) => (Array.isArray(r.items) && r.items.length ? r.items : [{ time: r.time, text: r.text, done: r.status === 'done' }]).map((x) => ({ ...x, done: !!x.done || r.status === 'done' }));
  const revSub = (r) => { const n = Array.isArray(r.items) ? r.items.length : 1; const t = n > 1 ? r.items[0].text : r.text; return (n > 1 ? `${n} תיקונים · ` : '') + String(t || '').slice(0, 70); };
  const daysTxt = (d) => (d == null ? '—' : d === 0 ? 'היום' : d > 0 ? `בעוד ${d} ימים` : `לפני ${-d} ימים`);
  // retention (same rules as the server's daily job, worker/index.js runRetention, which runs at 03:17 UTC)
  const DAY = 86400000;
  const isTribute = (o) => !!(o.event && o.event.type === 'tribute');
  const tribBadge = (o) => (isTribute(o) ? ' <span class="badge blue">הנצחה</span>' : '');
  const nextRun = (t) => { const d = new Date(t); const r = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 3, 17); return r >= t ? r : r + DAY; };
  const dayOf = (t) => new Date(t).toLocaleDateString('he-IL', { day: 'numeric', month: 'long', year: 'numeric' });
  const draftDel = (o) => nextRun(Math.max(Date.parse(o.updatedAt || '') || 0, Date.parse(o.createdAt || '') || 0) + 30 * DAY);
  const retDays = () => +(S.cfg.retentionDays || 30);
  // when the materials of a delivered order go: the retention period, and for a tribute 14 days more, as the terms promise
  const matDel = (o) => { const t = Date.parse(o.deliveredAt || ''); if (!t) return null; return nextRun(t + (retDays() + (isTribute(o) ? 14 : 0)) * DAY); };
  const tribWarn = (o) => isTribute(o) && !o.familyOfferedAt && !o.materialsDeletedAt && o.deliveredAt && Date.now() >= Date.parse(o.deliveredAt) + (retDays() - 14) * DAY;
  // respectful wording for tribute orders: no congratulations, no exclamation marks
  const TRIB_TPL = {
    paid: 'שלום {name}, תודה שבחרתם בנו להנציח את {hero}. ההזמנה {code} התקבלה. אפשר להמשיך בקצב שלכם כאן: {link}',
    materials: 'שלום {name}, כדי שהסרט לזכר {hero} יהיה שלם, חסרים לנו עוד כמה פרטים. ריכזנו הכול כאן, בלי לחץ: {link}',
    script: 'שלום {name}, התחלנו לכתוב את התסריט לסרט לזכר {hero}. אין צורך לעשות דבר כרגע.',
    production: 'שלום {name}, הסרט לזכר {hero} נמצא בהפקה. נעדכן כשהגרסה הראשונה תהיה מוכנה.',
    review: 'שלום {name}, הגרסה הראשונה של הסרט לזכר {hero} מוכנה לצפייה. אפשר לצפות, לאשר או לבקש שינויים: {link}',
    revision: 'שלום {name}, קיבלנו את ההערות. נעדכן כשהגרסה המעודכנת תעלה.',
    delivered: 'שלום {name}, הסרט לזכר {hero} מוכן להורדה: {link}. מקווים שישמש אתכם לזיכרון.',
    reminder: 'שלום {name}, רק תזכורת שקטה: עדיין חסרים כמה חומרים לסרט לזכר {hero}. אפשר להשלים כשנוח לכם: {link}',
    song: 'שלום {name}, השיר לסרט לזכר {hero} מוכן לשמיעה. אפשר לאשר אותו או לבקש שינוי: {link}',
    offer: 'שלום {name}, התמונות והחומרים ששלחתם לסרט לזכר {hero} יימחקו מהאחסון שלנו ב־{date}. אם תרצו לשמור עותק, אפשר להוריד אותם עד אז: {link}',
  };
  const compose = (kind, o) => {
    if (!isTribute(o) || !TRIB_TPL[kind]) return LM.notify.compose(kind, o, S.cfg);
    const t = TRIB_TPL[kind]; const md = matDel(o);
    return t.replace(/\{name\}/g, (o.contact && o.contact.name || '').split(' ')[0] || 'שלום').replace(/\{hero\}/g, heroOf(o)).replace(/\{code\}/g, o.code || '')
      .replace(/\{link\}/g, 'lifemovie.co.il/t/' + (o.code || '')).replace(/\{date\}/g, md ? dayOf(md) : '').replace(/^שלום שלום/, 'שלום');
  };
  // automatic messages made by LM.flow / LM.notify get the tribute wording too
  const softOut = (o, p) => { if (isTribute(o) && p && p.outbox) for (const m of Object.values(p.outbox)) if (m && m.kind) m.text = compose(m.kind, o); return p; };
  const dlTone = (o) => { const d = U.daysUntil(o.deadline); if (['delivered', 'archived'].includes(o.status) || d == null) return 'mute'; return d <= 0 ? 'bad' : d <= 2 ? 'warn' : 'mute'; }; // packages take 2–7 days, so only today/overdue is red

  function shell(active, inner) {
    const nNew = live().filter((o) => o.status === 'new' || openRev(o).length).length;
    const nav = [['studio', 'dash', 'דשבורד'], ['studio-orders', 'list', 'הזמנות', nNew], ['studio-archive', 'archive', 'ארכיון'], ['studio-stats', 'chart', 'נתונים'], ['studio-settings', 'gear', 'הגדרות']];
    app().innerHTML = `<div class="st-shell">
      <aside class="side"><a href="#studio" style="padding:0"><img src="media/brand/logo-light.png" alt="LifeMovie סטודיו"></a>
        <nav aria-label="ניווט סטודיו (צד)" class="side-nav">${nav.map(([h, i, l, n]) => `<a href="#${h}" class="${active === h ? 'on' : ''}" ${active === h ? 'aria-current="page"' : ''}>${ic(i)}${l}${n ? `<span class="n">${n}</span>` : ''}</a>`).join('')}
        <a href="#home" style="margin-top:14px">${ic('ext')}לאתר הלקוחות</a></nav>
        <div class="foot-s">${ic('lock', 's')} ממשק פרטי לצוות בלבד<br>${LM.data.mode === 'cloud' ? 'מסונכרן בזמן אמת בין מכשירים' : 'דמו מקומי · מסונכרן בין לשוניות בדפדפן זה'}</div></aside>
      <div>
        <header class="st-top"><img src="media/brand/mark-light.png" alt="LifeMovie"><b>סטודיו</b><a href="#home" class="btn sm light" style="margin-inline-start:auto">לאתר</a></header>
        <main class="st-main" id="stMain">${inner}</main>
      </div>
      <nav class="tabbar" aria-label="ניווט סטודיו">${nav.map(([h, i, l]) => `<a href="#${h}" class="${active === h ? 'on' : ''}" ${active === h ? 'aria-current="page"' : ''}>${ic(i)}<span>${l}</span></a>`).join('')}</nav>
    </div>`;
  }

  /* ---------------- the song for the film (delivery tab) ---------------- */
  function songCard(o) {
    if (!LM.flow.hasSong(o)) return '';
    const sg = LM.flow.song(o); const st = o.style || {};
    const asked = `שיר מקורי בתשלום${st.songBrief ? ': ' + esc(st.songBrief) : ''}`;
    const badge = { approved: ['ok', 'הלקוח אישר'], changes: ['bad', 'הלקוח ביקש שינוי'], review: ['gold', 'אצל הלקוח לשמיעה'], waiting: ['mute', 'עוד לא נשלח'] }[sg.state];
    return `<section class="card" style="margin-bottom:16px"><div class="row between" style="margin-bottom:6px"><h2 class="as-h3">${ic('music')} השיר לסרט</h2><span class="badge ${badge[0]}">${badge[1]}</span></div>
      <p class="small" style="margin-bottom:12px">${asked}</p>
      ${(() => { const br = LM.flow.songBrief(o); if (br.empty) return `<p class="small muted" style="margin-bottom:12px">הלקוח לא מילא פרטים לשיר.${voiceOf(o, 'song') ? ' יש הקלטה: ' + voiceOf(o, 'song') : ''}</p>`; return `<dl class="kv" style="margin-bottom:10px">${br.lines.map(([k, v]) => `<dt>${esc(k)}</dt><dd dir="rtl">${U.bidi(v)}${k === 'שמות ומילים' ? voiceOf(o, 'song') : ''}</dd>`).join('')}${(o.voices || {}).song && !br.lines.some(([k]) => k === 'שמות ומילים') ? `<dt>איך מבטאים</dt><dd>${voiceOf(o, 'song')}</dd>` : ''}</dl>
        ${br.style ? `<label class="f tiny">סגנון ל-Suno (Style of Music)</label><div class="row" style="gap:6px;margin-bottom:8px"><code class="in sm grow" dir="ltr" style="white-space:normal">${esc(br.style)}</code><button class="btn sm ghost" data-copysong="style">${ic('copy', 's')} העתקה</button></div>` : ''}
        ${br.gender || br.exclude ? `<p class="tiny muted" style="margin-bottom:8px" dir="rtl">ב-Suno תחת Advanced Options: ${br.gender ? `Vocal Gender <b dir="ltr">${br.gender}</b>` : ''}${br.gender && br.exclude ? ' · ' : ''}${br.exclude ? `Exclude Styles <b dir="ltr">${esc(br.exclude)}</b> וגם להדליק Instrumental` : ''}</p>` : ''}
        ${br.lyrics ? `<details style="margin-bottom:8px"><summary class="small">מבנה המילים (בתים, פזמון, גשר)</summary><pre class="in sm" dir="rtl" style="white-space:pre-wrap;margin-top:6px">${esc(br.lyrics)}</pre></details><div class="row" style="gap:6px;margin-bottom:12px"><button class="btn sm ghost" data-copysong="lyrics">${ic('copy', 's')} העתקת מבנה המילים</button><span class="tiny muted">הסגנון נגזר מהתשובות של הלקוח, ואפשר לערוך אותו. כותבים את המילים לפי המבנה ומדביקים ב-Lyrics. שם השיר והאמן להשראה בלבד.</span></div>` : ''}`; })()}
      ${sg.open ? `<div class="req" style="margin-bottom:12px"><b class="small">הלקוח ביקש שינוי (גרסה ${esc(String((sg.s.versions[sg.open.version] || {}).n || ''))}):</b><p dir="rtl">${U.bidi(sg.open.text)}</p><p class="tiny muted">${U.fmtTime(sg.open.at)} · העלו גרסה חדשה ושלחו אותה ללקוח</p></div>` : ''}
      ${sg.s.approvedAt ? `<div class="notice" style="margin-bottom:12px;background:var(--okBg);color:var(--ok)">${ic('check', 's')}<span>הלקוח אישר את השיר ב־${U.fmtTime(sg.s.approvedAt)}. אפשר לשלב אותו בסרט.</span></div>` : ''}
      ${!sg.s.approvedAt ? `<span class="drop" data-for="songIn" role="button" tabindex="0"><span class="ic">${ic('music', 'l')}</span><b>בחירת קובץ שמע</b><span class="muted small">MP3, M4A או WAV מ-Suno</span></span><input type="file" id="songIn" class="sr" tabindex="-1" aria-label="קובץ שמע של השיר" accept="audio/mpeg,audio/mp4,audio/x-m4a,audio/aac,audio/wav,audio/ogg,audio/webm,.mp3,.m4a,.wav">
      <label class="f" for="songNote" style="margin-top:12px">הערה ללקוח <span class="muted">(לא חובה)</span></label><input class="in" id="songNote" placeholder="לדוגמה: הנה השיר, נשמח לשמוע מה דעתכם">` : ''}
      ${sg.versions.length ? `<div class="vl">${sg.versions.map((v) => { const cur = v.id === sg.s.current; const sent = v.sent === true; const locked = cur && sg.s.approvedAt; return `<div class="vrow ${sent ? '' : 'draft'}"><span class="av ${cur ? 'gold' : 'mute'}">${Number.isFinite(+v.n) ? +v.n : ''}</span><div class="grow"><b dir="rtl">${U.bidi(v.name)}</b><span class="tiny muted">${U.fmtTime(v.at)}</span>
        <audio controls preload="none" src="${esc(U.safeUrl(v.url))}" style="width:100%;margin-top:6px"></audio>
        <div class="row" style="gap:6px;margin-top:4px">${sent ? '<span class="badge ok">נשלח ללקוח</span>' : '<span class="badge warn">עוד לא נשלח</span>'}${cur ? '<span class="badge gold">מה שהלקוח שומע</span>' : ''}${locked ? '<span class="badge">הלקוח אישר</span>' : ''}</div></div>
        <div class="vact">${(sent && cur) || sg.s.approvedAt ? '' : `<button class="btn sm" data-sendsong="${esc(v.id)}">${ic('send', 's')} ${sent ? 'החזרה ללקוח' : 'שליחה ללקוח'}</button>`}${locked ? '' : `<button class="btn sm ghost danger" data-delsong="${esc(v.id)}">${ic('trash', 's')} מחיקה</button>`}</div></div>`; }).join('')}</div>` : ''}
      ${sg.notes.length ? `<details style="margin-top:12px"><summary class="small">בקשות השינוי של הלקוח (${sg.notes.length} מתוך ${LM.flow.SONG_NOTES})</summary>${sg.notes.map((n) => `<div class="rv-sent"><p dir="rtl" class="small">${U.bidi(n.text)}</p><p class="tiny muted">${U.fmtTime(n.at)}</p></div>`).join('')}</details>` : ''}
    </section>`;
  }

  /* ---------------- dashboard ---------------- */
  function todos() {
    const t = [];
    const L = live();
    L.forEach((o) => {
      const d = U.daysUntil(o.deadline);
      { const sg = LM.flow.hasSong(o) && LM.flow.song(o); if (sg && sg.open && !['delivered', 'archived'].includes(o.status)) t.push({ o, pr: 0, tone: 'bad', ic: 'music', title: `בקשת שינוי בשיר · ${heroOf(o)}`, sub: sg.open.text.slice(0, 80), act: 'פתיחה', go: 'deliver' }); }
      if (o.cancelRequestedAt && !o.cancelHandledAt && !['delivered', 'archived'].includes(o.status)) t.push({ o, pr: 0, tone: 'bad', ic: 'x', title: `בקשת ביטול · ${heroOf(o)}`, sub: `התקבלה ${U.fmtTime(o.cancelRequestedAt)}. ההחזר תוך 14 יום, לפי סעיף 6 בתקנון`, act: 'פתיחה', go: 'overview' });
      if (openRev(o).length && o.status === 'revision') t.push({ o, pr: 0, tone: 'bad', ic: 'edit', title: `בקשת תיקון · ${heroOf(o)}`, sub: revSub(openRev(o)[0]), act: 'פתיחה', go: 'deliver' });
      if (!['delivered', 'archived', 'review'].includes(o.status) && d != null && d <= 3) t.push({ o, pr: 1, tone: 'bad', ic: 'clock', title: `מועד מסירה ${d < 0 ? 'עבר' : 'קרוב'} · ${heroOf(o)}`, sub: `יעד: ${U.fmtShort(o.deadline)} (${daysTxt(d)}) · ${C.status[o.status].label}`, act: 'פתיחה' });
      if (o.status === 'new') t.push({ o, pr: 2, tone: 'gold', ic: 'wand', title: o.materialsSubmittedAt ? `החומרים הושלמו · ${heroOf(o)}` : `הזמנה חדשה · ${heroOf(o)}`, sub: `${evLabel(o)} · ${LM.completeness(o).score}% מוכנות`, act: 'יצירת תסריט', go: 'script' });
      if (o.status === 'materials') { const r = openReqs(o); const age = r.length ? Math.round((Date.now() - new Date(r[0].at)) / 86400000) : 0; if (age >= 2 && (!o.lastReminderAt || (Date.now() - new Date(o.lastReminderAt)) / 86400000 > 2)) t.push({ o, pr: 3, tone: 'warn', ic: 'bell', title: `ממתין לחומרים ${age} ימים · ${heroOf(o)}`, sub: 'אפשר לשלוח תזכורת אוטומטית', act: 'שליחת תזכורת', remind: true }); }
      if (o.clientUpdatedAt && (!o.studioSeenAt || o.clientUpdatedAt > o.studioSeenAt) && ['new', 'materials', 'script', 'production'].includes(o.status)) t.push({ o, pr: 2, tone: 'blue', ic: 'upload', title: `הלקוח עדכן חומרים · ${heroOf(o)}`, sub: U.fmtTime(o.clientUpdatedAt), act: 'צפייה', go: 'materials' });
    });
    S.all.filter((o) => o.status === 'draft' && (Date.now() - new Date(o.updatedAt || o.createdAt)) / 86400000 >= 1 && !o.lastReminderAt).forEach((o) => t.push({ o, pr: 4, tone: 'mute', ic: 'clock', title: `הזמנה שלא הושלמה · ${heroOf(o)}`, sub: `נעצרה בשלב ${Math.min(o.step || 0, 2) + 1} מתוך 3 (לפני תשלום) · ${o.contact && o.contact.name ? esc(o.contact.name) : ''}`, act: 'תזכורת', remind: true }));
    return t.sort((a, b) => a.pr - b.pr);
  }
  LM.studio = {};
  LM.studio.dash = () => {
    const L = live(); const T = U.todayStr(); const ym = T.slice(0, 7);
    const rev = L.filter((o) => o.paidAt && o.paidAt.slice(0, 7) === ym).reduce((a, o) => a + ((o.payment && o.payment.amount) || 0), 0);
    const active = L.filter((o) => ['new', 'materials', 'script', 'production', 'review', 'revision'].includes(o.status));
    const waiting = L.filter((o) => o.status === 'materials');
    const due = active.filter((o) => { const d = U.daysUntil(o.deadline); return d != null && d <= 14; });
    const td = todos();
    const pipeKeys = ['new', 'materials', 'script', 'production', 'review', 'revision'];
    const colors = { new: '#D9A53F', materials: '#E08A2E', script: '#6C8FD6', production: '#2A5BB0', review: '#23704F', revision: '#B42318' };
    const upcoming = U.sortBy(L.filter((o) => o.event && o.event.date && U.daysUntil(o.event.date) >= 0 && U.daysUntil(o.event.date) <= 45), 'event').sort((a, b) => (a.event.date > b.event.date ? 1 : -1));
    const msgs = U.sortBy([].concat(...L.map((o) => U.vals(o.outbox).map((m) => ({ ...m, hero: heroOf(o), oid: o.id })))), 'at', -1).slice(0, 6);
    const hour = new Date().getHours();
    shell('studio', `
      <div class="row between" style="margin-bottom:18px"><div><h1>${hour < 12 ? 'בוקר טוב' : hour < 18 ? 'צהריים טובים' : 'ערב טוב'}</h1><p class="muted">${new Date().toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long' })} · ${td.length ? `${td.length} דברים מחכים לך` : 'הכול מטופל'}</p></div><a class="btn sm ghost" href="#studio-orders">${ic('list', 's')} כל ההזמנות</a></div>
      ${(() => { const sold = L.filter((o) => o.payment && o.payment.status === 'paid' && o.paidAt && Date.now() - new Date(o.paidAt).getTime() < 48 * 3600000).sort((a, b) => (a.paidAt < b.paidAt ? 1 : -1));
        return sold.length ? `<section class="card" style="margin-bottom:16px;border-color:var(--gold)"><h2 class="as-h3" style="margin-bottom:8px">${ic('card', 's')} ${sold.length === 1 ? 'מכירה חדשה' : sold.length + ' מכירות חדשות'} ב־48 השעות האחרונות</h2>${sold.map((o) => `<a class="todo" href="#studio-order-${esc(o.id)}" style="text-decoration:none;color:inherit"><div class="grow"><b>${esc(o.code || '')} · ${esc((LM.pkg(o.pkg, S.cfg) || {}).name || '')}</b><span>${U.money(o.payment.amount)} · ${new Date(o.paidAt).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}</span></div></a>`).join('')}</section>` : ''; })()}
      <div class="kpis">
        <div class="card kpi"><div class="l">${ic('card', 's')} הכנסות החודש <span class="demo-tag" style="padding:0 6px">דמו</span></div><div class="v">${U.money(rev)}</div></div>
        <div class="card kpi"><div class="l">${ic('film', 's')} הפקות פעילות</div><div class="v">${active.length}</div></div>
        <div class="card kpi"><div class="l">${ic('bell', 's')} ממתינות לחומרים</div><div class="v">${waiting.length}</div></div>
        <div class="card kpi"><div class="l">${ic('cal', 's')} מסירות ב־14 יום</div><div class="v">${due.length}</div></div>
      </div>
      <div class="dash">
        <section class="card"><div class="row between"><h2 class="as-h3">מה דורש אותך</h2><span class="tiny muted">מסודר לפי דחיפות</span></div>
          ${td.length ? td.slice(0, 9).map((x, i) => `<div class="todo"><span class="av ${x.tone}">${ic(x.ic, 's')}</span><div class="grow"><b>${esc(x.title)}</b><span>${esc(x.sub)}</span></div><button class="btn sm ${x.remind ? 'ghost' : ''}" data-todo="${i}">${esc(x.act)}</button></div>`).join('') : `<div class="empty"><div class="ic">${ic('check', 'l')}</div><p>אין משימות פתוחות. זמן ליצור.</p></div>`}
        </section>
        <div class="stack" style="margin:0">
          <section class="card"><h2 class="as-h3" style="margin-bottom:12px">צינור ההפקה</h2>
            <div class="pipe">${pipeKeys.map((k) => { const n = L.filter((o) => o.status === k).length; return n ? `<i style="width:${(n / Math.max(1, active.length)) * 100}%;background:${colors[k]}" title="${C.status[k].label}: ${n}"></i>` : ''; }).join('')}</div>
            <div class="legend">${pipeKeys.map((k) => `<span><i style="background:${colors[k]}"></i>${C.status[k].label} · ${L.filter((o) => o.status === k).length}</span>`).join('')}</div>
          </section>
          <section class="card"><h2 class="as-h3" style="margin-bottom:6px">אירועים קרובים</h2>
            ${upcoming.length ? upcoming.slice(0, 6).map((o) => `<a class="todo" href="#studio-order-${esc(o.id)}" style="text-decoration:none"><span class="av gold" style="flex-direction:column;line-height:1.05;font-size:13px">${U.parseDay(o.event.date).getDate()}<br><small style="font-weight:500">${U.parseDay(o.event.date).toLocaleDateString('he-IL', { month: 'short' })}</small></span><div class="grow"><b>${esc(heroOf(o))}</b><span>${esc(evLabel(o))} · ${daysTxt(U.daysUntil(o.event.date))}</span></div>${ui.status(o.status)}</a>`).join('') : '<p class="small muted">אין אירועים ב־45 הימים הקרובים.</p>'}
          </section>
          <section class="card"><h2 class="as-h3" style="margin-bottom:6px">עדכונים אחרונים ללקוחות</h2>
            ${msgs.length ? msgs.map((m) => `<div class="msg"><span class="ch site">${ic('bell', 's')}</span><div><p class="small"><b>${esc(m.hero)}</b> · ${esc(m.text.slice(0, 80))}${m.text.length > 80 ? '…' : ''}</p><span class="tiny muted">${U.fmtTime(m.at)}</span></div></div>`).join('') : '<p class="small muted">עדיין לא נשלחו הודעות.</p>'}
          </section>
        </div>
      </div>`);
    const main = document.getElementById('stMain');
    main.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-todo]'); if (!b) return; const x = td[+b.dataset.todo];
      if (x.remind) { await patch(x.o, softOut(x.o, LM.flow.reminder(x.o, S.cfg))); ui.toast('התזכורת מופיעה באזור האישי של הלקוח'); return; }
      ST.tab = x.go || 'overview'; location.hash = '#studio-order-' + x.o.id;
    });
  };

  /* ---------------- orders list ---------------- */
  const FILTERS = [['active', 'פעילות', (o) => !['delivered', 'archived', 'draft'].includes(o.status)], ['new', 'חדשות', (o) => o.status === 'new'], ['materials', 'ממתינות לחומרים', (o) => o.status === 'materials'], ['prod', 'בהפקה', (o) => ['script', 'production'].includes(o.status)], ['review', 'צפייה ותיקונים', (o) => ['review', 'revision'].includes(o.status)], ['draft', 'טיוטות (לא שולמו)', (o) => o.status === 'draft'], ['all', 'הכול', (o) => o.status !== 'draft']];
  LM.studio.orders = () => {
    const f = FILTERS.find((x) => x[0] === ST.filter) || FILTERS[0];
    const q = ST.q.trim();
    let list = S.all.filter(f[2]).filter((o) => !q || [o.code, o.hero && o.hero.name, o.hero && o.hero.nickname, o.contact && o.contact.name, o.contact && o.contact.phone].join(' ').includes(q));
    list = list.sort((a, b) => (a.deadline || '9') > (b.deadline || '9') ? 1 : -1);
    shell('studio-orders', `
      <div class="row between" style="margin-bottom:14px"><h1>הזמנות</h1><span class="muted small">${list.length} תוצאות</span></div>
      ${ST.filter === 'draft' ? `<p class="small muted" style="margin:-6px 0 12px">טיוטות הן הזמנות שלא שולמו. הן לא נספרות בהכנסות, ונמחקות אוטומטית עם כל החומרים 30 יום אחרי השינוי האחרון.</p>` : ''}
      <div class="row" style="margin-bottom:12px"><div style="position:relative;flex:1;min-width:220px;max-width:420px"><input class="in" id="q" placeholder="חיפוש לפי שם, טלפון או מספר הזמנה" value="${esc(ST.q)}" style="padding-inline-start:42px"><span style="position:absolute;top:14px;right:14px;color:var(--mute)">${ic('search', 's')}</span></div></div>
      <div class="chips" style="margin-bottom:14px">${FILTERS.map(([k, l, fn]) => `<button class="chip ${ST.filter === k ? 'on' : ''}" data-f="${k}">${l} <span class="cnt">${S.all.filter(fn).length}</span></button>`).join('')}</div>
      <div class="card" style="padding:6px 14px">${list.length ? `<table class="tb stack"><thead><tr><th>גיבור הסרט</th><th>אירוע</th><th>חבילה</th><th>סטטוס</th><th>מוכנות</th><th class="num">${ST.filter === 'draft' ? 'מחיקה אוטומטית' : 'יעד מסירה'}</th></tr></thead><tbody>
        ${list.map((o) => { const c = LM.completeness(o); const pk = LM.pkg(o.pkg, S.cfg); return `<tr class="rowlink" data-open="${esc(o.id)}" tabindex="0">
          <td><b>${esc(heroOf(o))}</b>${tribBadge(o)}<div class="tiny muted">${U.ltr(o.code)} · ${esc(o.contact && o.contact.name || '')}</div></td>
          <td class="c-hide">${esc(evLabel(o))}<div class="tiny muted">${o.event && o.event.date ? U.fmtShort(o.event.date) : 'ללא תאריך'}</div></td>
          <td class="c-hide">${esc(pk ? pk.name : '—')}</td>
          <td>${ui.status(o.status)}${openReqs(o).length ? ` <span class="badge warn">${openReqs(o).length} בקשות</span>` : ''}${openRev(o).length ? ' <span class="badge bad">תיקון</span>' : ''}</td>
          <td class="c-hide"><span class="mini"><i style="width:${c.score}%"></i></span> <span class="tiny muted">${c.score}%</span></td>
          <td class="num">${o.status === 'draft' ? `<span class="badge mute">תימחק ב־${dayOf(draftDel(o))}</span>` : `<span class="badge ${dlTone(o)}">${o.deadline ? U.fmtShort(o.deadline) : '—'}</span>`}</td></tr>`; }).join('')}</tbody></table>` : `<div class="empty"><div class="ic">${ic('search', 'l')}</div><p>אין הזמנות בסינון הזה</p></div>`}</div>`);
    const main = document.getElementById('stMain');
    main.querySelector('#q').addEventListener('input', (e) => { ST.q = e.target.value; clearTimeout(ST._q); ST._q = setTimeout(() => { LM.studio.orders(); const i = document.getElementById('q'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 250); });
    main.addEventListener('click', (e) => { const f = e.target.closest('[data-f]'); if (f) { ST.filter = f.dataset.f; LM.studio.orders(); return; } const r = e.target.closest('[data-open]'); if (r) { ST.tab = 'overview'; location.hash = '#studio-order-' + r.dataset.open; } });
    main.addEventListener('keydown', (e) => { const r = e.target.closest('[data-open]'); if (r && e.key === 'Enter') { ST.tab = 'overview'; location.hash = '#studio-order-' + r.dataset.open; } });
  };

  /* ---------------- archive ---------------- */
  LM.studio.archive = () => {
    const q = ST.q.trim();
    const list = U.sortBy(S.all.filter((o) => ['delivered', 'archived'].includes(o.status)).filter((o) => !q || [o.code, heroOf(o), o.contact && o.contact.name].join(' ').includes(q)), 'deliveredAt', -1);
    const ret = retDays();
    const matCell = (o) => {
      if (o.materialsDeletedAt) return `<span class="badge mute">נמחקו ב־${dayOf(Date.parse(o.materialsDeletedAt))}</span>`;
      const md = matDel(o);
      let h = md ? `<span class="badge ${md - Date.now() < 7 * DAY ? 'warn' : 'ok'}">יימחקו אוטומטית ב־${dayOf(md)}</span>` : '<span class="badge mute">אין תאריך מסירה</span>';
      if (isTribute(o) && o.familyOfferedAt) h += `<div class="tiny muted" style="margin-top:4px">הוצע למשפחה ב־${dayOf(Date.parse(o.familyOfferedAt))}</div>`;
      if (tribWarn(o)) h += `<div class="notice warn" style="margin-top:6px;padding:8px 10px">${ic('bell', 's')}<span class="small">להציע למשפחה להוריד את התמונות</span></div><button class="btn sm ghost" style="margin-top:6px" data-offer="${esc(o.id)}">${ic('check', 's')} סימון: הוצע למשפחה</button>`;
      return h;
    };
    shell('studio-archive', `<div class="row between" style="margin-bottom:14px"><h1>ארכיון</h1><span class="muted small">החומרים והסרט נמחקים אוטומטית ${ret} יום אחרי מסירה (בהנצחה: 14 יום נוספים)</span></div>
      <div class="card" style="padding:6px 14px">${list.length ? `<table class="tb stack"><thead><tr><th>גיבור הסרט</th><th>נמסר</th><th>סכום</th><th>חומרים</th><th><span class="sr-only">פעולות</span></th></tr></thead><tbody>
      ${list.map((o) => { const del = !!o.materialsDeletedAt; return `<tr><td><a href="#studio-order-${esc(o.id)}" style="font-weight:700">${esc(heroOf(o))}</a>${tribBadge(o)}<div class="tiny muted">${U.ltr(o.code)} · ${esc(evLabel(o))}</div></td>
        <td>${o.deliveredAt ? U.fmtShort(o.deliveredAt.slice(0, 10)) : '—'} ${ui.status(o.status)}</td><td class="num">${U.money(o.payment && o.payment.amount)}</td>
        <td>${matCell(o)}</td>
        <td class="num">${o.status === 'delivered' ? `<button class="btn sm ghost" data-arch="${esc(o.id)}">${ic('archive', 's')} לארכיון</button>` : ''} ${!del ? `<button class="btn sm danger" data-purge="${esc(o.id)}">${ic('trash', 's')} מחיקת חומרים</button>` : ''}</td></tr>`; }).join('')}</tbody></table>` : `<div class="empty"><div class="ic">${ic('archive', 'l')}</div><p>עוד אין הפקות שהסתיימו</p></div>`}</div>`);
    document.getElementById('stMain').addEventListener('click', async (e) => {
      const a = e.target.closest('[data-arch]'); const p = e.target.closest('[data-purge]'); const f = e.target.closest('[data-offer]');
      if (a) { const o = S.all.find((x) => x.id === a.dataset.arch); await patch(o, LM.flow.setStatus(o, 'archived', S.cfg, 'system')); ui.toast('הועבר לארכיון'); }
      if (p) { const o = S.all.find((x) => x.id === p.dataset.purge); await purge(o); }
      if (f) { const o = S.all.find((x) => x.id === f.dataset.offer); await offerFamily(o); }
    });
  };
  // tribute: the family was offered to download the photos before they are deleted
  async function offerFamily(o) {
    const text = compose('offer', o);
    const p = { familyOfferedAt: U.now(), timeline: LM.flow.ev('offer', 'הוצע למשפחה להוריד את התמונות לפני המחיקה', 'studio') };
    if (text) { const id = U.id('m'); p.outbox = { [id]: { id, at: U.now(), channel: 'site', kind: 'offer', text } }; }
    await patch(o, p); ui.toast('סומן: הוצע למשפחה');
  }
  async function purge(o) {
    if (!(await ui.confirm('מחיקת חומרים מקוריים', `התמונות, הסיפור, ההקלטות, הברכות והקבצים של ${heroOf(o)} יימחקו לצמיתות, וגם קישור הסרט. פרטי ההזמנה והתשלום יישארו.`, 'מחיקה', true))) return;
    if (LM.data.backend === 'cf') {
      // the server deletes the stored files too (the same deletion as the daily job)
      try { await LM.data.db.call('POST', 'purge', { client: o.clientId, order: o.id }); LM.data.db.kick && LM.data.db.kick(); ui.toast('החומרים נמחקו'); } catch (e) { ui.toast('המחיקה נכשלה, נסו שוב', 'err'); }
      return;
    }
    const photos = U.vals(o.photos); for (const p of photos) await LM.storage.remove(p.assetId);
    if (o.story && o.story.doc && o.story.doc.assetId) await LM.storage.remove(o.story.doc.assetId);
    for (const v of U.vals(o.delivery && o.delivery.versions)) await LM.storage.remove(v.assetId);
    const pp = {}; Object.keys(o.photos || {}).forEach((k) => (pp[k] = { removed: true, url: '', purged: true }));
    const vv = {}; Object.entries((o.delivery && o.delivery.versions) || {}).forEach(([k, v]) => { if (v) vv[k] = { url: '', assetId: null, expired: true }; });
    const gone = {}; ['voice', 'voices', 'recordings', 'greetings', 'uploads', 'attachments', 'files', 'materials'].forEach((k) => { if (k in o) gone[k] = Array.isArray(o[k]) ? [] : {}; });
    await patch(o, { ...gone, photos: pp, story: { stations: {}, free: '', people: {}, doc: null }, hero: { about: '', photo: null }, delivery: { versions: vv, filmExpiredAt: U.now() }, materialsDeletedAt: U.now(), timeline: LM.flow.ev('purge', `נמחקו ${photos.length} תמונות, הסיפור והקבצים לפי מדיניות הפרטיות`, 'studio') });
    ui.toast('החומרים נמחקו');
  }

  /* ---------------- order file ---------------- */
  LM.studio.order = (oid) => {
    const o = S.all.find((x) => x.id === oid);
    if (!o) { shell('studio-orders', S.allLoaded ? `<div class="empty"><h2 class="as-h3">ההזמנה לא נמצאה</h2><a class="btn" href="#studio-orders" style="margin-top:12px">לכל ההזמנות</a></div>` : '<div class="loading"><div class="spin dark"></div></div>'); return; }
    if (ST.docFor !== oid) { ST.unsub && ST.unsub(); ST.docFor = oid; ST.doc[oid] = ST.doc[oid] || undefined; ST.unsub = LM.data.watchStudio(oid, (d) => { ST.doc[oid] = d || {}; if (location.hash === '#studio-order-' + oid) ui.schedule(() => LM.studio.order(oid)); }); }
    if (o.clientUpdatedAt && (!o.studioSeenAt || o.clientUpdatedAt > o.studioSeenAt) && !ST._seen) { ST._seen = true; patch(o, { studioSeenAt: U.now() }).finally(() => (ST._seen = false)); }
    const sd = ST.doc[oid] || {};
    const pk = LM.pkg(o.pkg, S.cfg) || {}; const c = LM.completeness(o);
    const tabs = [['overview', 'סקירה'], ['materials', 'חומרים', U.vals(o.photos).length], ['script', 'תסריט וסצנות'], ['tasks', 'משימות'], ['deliver', 'מסירה ותיקונים', openRev(o).length], ['comms', 'תקשורת']];
    const ed = U.daysUntil(o.event && o.event.date); const dd = U.daysUntil(o.deadline);
    shell('studio-orders', `
      <a href="#studio-orders" class="small muted" style="text-decoration:none">${ic('right', 's')} כל ההזמנות</a>
      <div class="ofile-head" style="margin-top:8px">
        <div class="row between" style="align-items:flex-start"><div><h1>${esc(o.hero && o.hero.name || 'ללא שם')}${tribBadge(o)}</h1><p class="muted">${U.ltr(o.code)} · ${esc(evLabel(o))} · ${esc(o.contact && o.contact.name || '')} ${o.demo ? '<span class="demo-tag">הזמנת דוגמה</span>' : ''}</p></div>
          <div class="row"><label class="sr" for="stSel">סטטוס</label><select class="in" id="stSel" style="width:auto;min-height:44px">${Object.keys(C.status).map((k) => `<option value="${k}" ${o.status === k ? 'selected' : ''}>${C.status[k].label}</option>`).join('')}</select>
          <button class="btn sm ghost" data-req>${ic('bell', 's')} בקשת השלמה</button></div></div>
        <div class="facts-strip">
          <div class="fact"><div class="l">תאריך האירוע</div><div class="v">${o.event && o.event.date ? U.fmtShort(o.event.date) : 'לא נקבע'}</div><div class="tiny muted">${ed != null ? daysTxt(ed) : ''}</div></div>
          <div class="fact"><div class="l">יעד מסירה</div><div class="v"><span class="badge ${dlTone(o)}" style="font-size:14px">${o.deadline ? U.fmtShort(o.deadline) : '—'}</span></div><div class="tiny muted">${dd != null && !['delivered', 'archived'].includes(o.status) ? daysTxt(dd) : ''}</div></div>
          <div class="fact"><div class="l">חבילה</div><div class="v">${esc(pk.name || '—')}</div><div class="tiny muted">${esc(pk.minutes || '')}${LM.pricing(o, S.cfg).extras.length ? ' · ' + esc(LM.pricing(o, S.cfg).extras.map((x) => x.label).join(', ')) : ''}</div></div>
          <div class="fact"><div class="l">תשלום</div><div class="v">${U.money(o.payment && o.payment.amount)}</div><div class="tiny muted">${o.payment ? (o.payment.status === 'pending' ? 'ממתין לתשלום · ' : 'שולם · ') + U.ltr(o.payment.ref) + ' (דמו)' : 'לא שולם'}</div></div>
        </div>
      </div>
      <div class="tabs" role="tablist">${tabs.map(([k, l, n]) => `<button class="tab ${ST.tab === k ? 'on' : ''}" data-tab="${k}" role="tab" aria-selected="${ST.tab === k}">${l}${n ? ` <span class="n">${n}</span>` : ''}</button>`).join('')}</div>
      <div id="tabBody">${tabBody(o, sd, c, pk)}</div>`);
    bindOrder(o, sd);
    ui.centerTab(document.querySelector('.tabs .tab.on'));
  };

  function tabBody(o, sd, c, pk) {
    const h = o.hero || {}, s = o.style || {};
    if (ST.tab === 'overview') {
      const reqs = U.sortBy(U.vals(o.requests), 'at', -1);
      return `<div class="two">
        <section class="card"><h2 class="as-h3" style="margin-bottom:12px">גיבור הסרט</h2><dl class="kv">
          <dt>שם</dt><dd>${esc(h.name)}${h.nickname ? ` · ${esc(h.nickname)}` : ''}${voiceOf(o, 'hero')}</dd><dt>שנת לידה</dt><dd>${esc(h.birthYear || '—')}</dd><dt>מגדר בניסוח</dt><dd>${h.gender === 'f' ? 'נקבה' : h.gender === 'p' ? 'רבים (שני גיבורים)' : 'זכר'}</dd>${h.gender === 'p' && h.bond ? `<dt>הקשר ביניהם</dt><dd>${esc(h.bond)}</dd>` : ''}${h.gender === 'p' && Array.isArray(h.people) ? h.people.map((x, i) => `<dt>גיבור/ת ${i + 1}</dt><dd>${x.photo ? `<img class="hp-av" src="${esc(U.safeUrl(x.photo.url))}" alt="">` : ''}${esc(x.name || '—')}${x.nickname ? ' · ' + esc(x.nickname) : ''}${voiceOf(o, 'p' + i)}${x.birthYear ? ' · ' + esc(x.birthYear) : ''}${o.story && o.story.people && o.story.people[i] ? `<div class="small muted">${esc(o.story.people[i])}</div>` : ''}</dd>`).join('') : ''}
          <dt>תכונות</dt><dd>${(h.traits || []).map((t) => `<span class="badge">${esc(t)}</span>`).join(' ') || '—'}</dd><dt>במשפט</dt><dd>${esc(h.about || '—')}</dd></dl>
          <h2 class="as-h3" style="margin:18px 0 12px">מזמין/ה</h2><dl class="kv"><dt>שם</dt><dd>${esc(o.contact && o.contact.name)}</dd><dt>קשר</dt><dd>${esc(h.relation || (o.contact && o.contact.relation) || '—')}</dd><dt>טלפון</dt><dd class="ltr">${esc(o.contact && o.contact.phone)}</dd><dt>אימייל</dt><dd class="ltr">${esc(o.contact && o.contact.email || '—')}</dd>${o.hero && o.hero.aware ? `<dt>הגיבור</dt><dd>${o.hero.aware === 'surprise' ? 'הפתעה: יספרו לו עם המסירה' : 'יודע על הסרט והסכים'}</dd>` : ''}<dt>אישורים</dt><dd class="small">${[['terms_age', 'תקנון ו-18+'], ['third_parties', 'רשות לחומרים'], ['sensitive', 'מידע רגיש'], ['voice_recording', 'הקלטות'], ['marketing', 'דיוור']].filter(([k]) => o.consents && o.consents[k] && o.consents[k].v === true).map(([k, t]) => `${t} <span class="muted">(${esc(U.fmtTime(o.consents[k].at))}, נוסח ${esc(o.consents[k].ver || '')})</span>`).join(' · ') || (o.contact && o.contact.consent ? 'תיבה אחת (לפני 14.12)' : '—')}</dd>${o.contact && ['whatsapp', 'both'].includes(o.contact.channel) ? `<dt>ביקש עדכונים ב</dt><dd>${{ whatsapp: 'וואטסאפ', both: 'וואטסאפ ואימייל' }[o.contact.channel]} <span class="muted small">(הזמנה ישנה, היום העדכונים באזור האישי וב-SMS)</span></dd>` : ''}</dl>
          <h2 class="as-h3" style="margin:18px 0 12px">סגנון</h2><dl class="kv"><dt>אווירה</dt><dd>${esc((C.moods.find((m) => m.id === s.mood) || {}).label || '—')}</dd><dt>קריינות</dt><dd>${esc((C.narration.find((m) => m.id === s.narration) || {}).label || '—')}</dd><dt>מוזיקה</dt><dd>${esc((C.music.find((m) => m.id === s.music) || {}).label || '—')}${s.song ? ' · ' + esc(s.song) + ' (מקורי ב-Suno, לא השיר עצמו)' : ''}</dd><dt>הומור</dt><dd>${C.humor[s.humor ?? 1]}</dd><dt>לשלב</dt><dd>${(s.elements || []).map((e) => esc((C.elements.find((x) => x.id === e) || {}).label || e)).join(' · ') || '—'}</dd>
          <dt>חשוב שיופיע</dt><dd>${esc(s.notes || '—')}</dd><dt>לא להופיע</dt><dd>${esc(s.avoid || '—')}</dd><dt>משפט סיום</dt><dd>${esc(s.ending || '—')}</dd>${(o.extras || []).includes('song') ? `<dt>שיר מקורי</dt><dd>${esc(s.songBrief || 'הוזמן, בלי הנחיות')}</dd>` : ''}${Array.from({ length: C.qtyOf(o, 'dream') }, (_, i) => `<dt>חלום ${i + 1}</dt><dd>${esc(LM.dreamText(o, i) || 'לא צוין: לברר עם הלקוח')}</dd>`).join('')}</dl>
        </section>
        <div class="stack" style="margin:0">
          <section class="card"><div class="row between"><h2 class="as-h3">מוכנות החומרים</h2><b>${c.score}%</b></div><div class="meter ${c.score === 100 ? 'ok' : ''}" style="margin:10px 0 14px"><i style="width:${c.score}%"></i></div>
            <ul class="chk">${c.items.map((i) => `<li class="${i.ok ? 'y' : 'n'}"><span class="dot">${i.ok ? ic('check', 's') : '!'}</span><span class="grow">${esc(i.label)}${!i.ok && i.hint ? ` <span class="muted small">· ${esc(i.hint)}</span>` : ''}</span></li>`).join('')}</ul>
            ${c.gaps.length ? `<h3 class="as-h4" style="margin:16px 0 8px">פערים שזוהו אוטומטית</h3>${c.gaps.map((g, i) => `<div class="todo"><span class="av warn">${ic(g.kind === 'photos' ? 'photo' : 'doc', 's')}</span><div class="grow"><span style="color:var(--ink)">${esc(g.text)}</span></div><button class="btn sm ghost" data-gap="${i}">בקשה מהלקוח</button></div>`).join('')}` : ''}
            ${!c.items.every((i) => i.ok) ? `<button class="btn sm" style="margin-top:12px" data-autoreq>${ic('zap', 's')} שליחת בקשה אוטומטית על כל החסר</button>` : ''}
          </section>
          <section class="card"><h2 class="as-h3" style="margin-bottom:10px">בקשות השלמה</h2>${reqs.length ? reqs.map((r) => `<div class="todo"><span class="av ${r.status === 'open' ? 'warn' : 'ok'}">${ic(r.status === 'open' ? 'clock' : 'check', 's')}</span><div class="grow"><b style="font-weight:500">${esc(r.text)}</b><span>${U.fmtTime(r.at)}${r.auto ? ' · אוטומטית' : ''}${r.reply ? ' · תשובה: ' + esc(r.reply) : ''}</span></div>${r.status === 'open' ? `<button class="btn sm ghost" data-closereq="${esc(r.id)}">סגירה</button>` : ''}</div>`).join('') : '<p class="small muted">לא נשלחו בקשות.</p>'}</section>
          <section class="card"><h2 class="as-h3" style="margin-bottom:8px">הערות פנימיות</h2><p class="tiny muted" style="margin-bottom:8px">${ic('lock', 's')} נשמר בנפרד, לא גלוי ללקוח.</p><textarea class="in" id="notes" placeholder="רעיונות, תזכורות, הערות לעורך">${esc(sd.notes || '')}</textarea></section>
          ${o.cancelRequestedAt ? `<div class="notice warn">${ic('x', 's')}<span>הלקוח ביקש לבטל את ההזמנה (${U.fmtTime(o.cancelRequestedAt)}). ההחזר לאמצעי התשלום תוך 14 יום, בניכוי לפי סעיף 6 בתקנון.</span></div>` : ''}
          ${o.deleteRequestedAt ? `<div class="notice warn">${ic('shield', 's')}<span>הלקוח ביקש למחוק את החומרים (${U.fmtTime(o.deleteRequestedAt)}).</span></div>` : ''}
          <section class="card"><h2 class="as-h3" style="margin-bottom:10px">פעולות</h2><div class="row">
            ${!o.materialsDeletedAt ? `<button class="btn sm danger" data-purge>${ic('trash', 's')} מחיקת חומרים</button>` : '<span class="badge mute">החומרים נמחקו</span>'}
            ${o.status === 'draft' ? `<span class="badge mute">טיוטה שלא שולמה · תימחק ב־${dayOf(draftDel(o))}</span>` : ''}
            ${!o.materialsDeletedAt && matDel(o) ? `<span class="badge ok">החומרים יימחקו אוטומטית ב־${dayOf(matDel(o))}</span>` : ''}
            ${o.demo || o.status === 'draft' ? `<button class="btn sm danger" data-delorder>${ic('x', 's')} מחיקת ההזמנה</button>` : ''}
          </div></section>
        </div></div>`;
    }
    if (ST.tab === 'materials') {
      const photos = U.vals(o.photos);
      const groups = C.photoCats.map((ct) => [ct, photos.filter((p) => p.cat === ct.id)]).concat([[{ id: '', label: 'ללא שיוך' }, photos.filter((p) => !p.cat)]]).filter(([, l]) => l.length);
      const st = (o.story && o.story.stations) || {};
      return `<div class="row between" style="margin-bottom:14px"><p class="muted">${photos.length} תמונות · ${(Number(c.storyLen) || 0).toLocaleString('he-IL')} תווי סיפור</p><div class="row"><button class="btn sm" data-zip ${photos.length ? '' : 'disabled'}>${ic('download', 's')} הורדת הכול (ZIP)</button><button class="btn sm ghost" data-copystory>${ic('copy', 's')} העתקת הסיפור</button></div></div>
        ${o.materialsDeletedAt ? `<div class="notice warn" style="margin-bottom:14px">${ic('shield', 's')}<span>החומרים המקוריים נמחקו ב־${U.fmtTime(o.materialsDeletedAt)} לפי מדיניות הפרטיות.</span></div>` : ''}
        <div class="two">
          <section class="card"><h2 class="as-h3" style="margin-bottom:12px">תמונות לפי תחנות חיים</h2>${groups.length ? groups.map(([ct, l]) => `<div style="margin-bottom:16px"><div class="row between" style="margin-bottom:8px"><b>${esc(ct.label)}</b><span class="badge">${l.length}</span></div>
            <div class="ph-grid st-ph">${l.map((p) => `<button class="ph" data-lb="${esc(p.id)}" aria-label="הגדלת תמונה">${ui.img(p.url)}${p.note ? `<span class="tag">${esc(p.note)}</span>` : ''}</button>`).join('')}</div></div>`).join('') : '<p class="muted small">אין תמונות.</p>'}</section>
          <section class="card"><h2 class="as-h3" style="margin-bottom:12px">הסיפור</h2>${(o.voices || {}).story ? `<p class="small" style="margin-bottom:10px">הקלטה מהלקוח: ${voiceOf(o, 'story')}</p>` : ''}
            ${o.story && o.story.mode === 'stations' ? C.stations.filter((s0) => (st[s0.id] || '').trim()).map((s0) => `<div style="margin-bottom:14px"><b>${esc(s0.label)}</b><p style="white-space:pre-wrap;margin-top:4px">${esc(st[s0.id])}</p></div>`).join('') || '<p class="muted small">עוד לא נכתב.</p>' : ''}
            ${o.story && o.story.free ? `<p style="white-space:pre-wrap">${esc(o.story.free)}</p>` : ''}
            ${o.story && o.story.doc ? `<div class="card flat" style="margin-top:10px"><div class="row">${ic('doc')}<b class="grow">${esc(o.story.doc.name)}</b>${o.story.doc.url && U.safeUrl(o.story.doc.url) ? `<a class="btn sm ghost" href="${esc(U.safeUrl(o.story.doc.url))}" target="_blank" rel="noopener">פתיחה</a>` : ''}</div>${o.story.doc.text ? `<p class="small" style="white-space:pre-wrap;margin-top:10px;max-height:300px;overflow:auto">${esc(o.story.doc.text)}</p>` : ''}</div>` : ''}
          </section></div>`;
    }
    if (ST.tab === 'script') {
      const sc = sd.script;
      const photos = o.photos || {};
      return `<div class="row between" style="margin-bottom:14px"><p class="muted">${sc ? `${sc.scenes.length} סצנות · כ־${Math.round(sc.scenes.reduce((a, x) => a + (+x.duration || 0), 0) / 60)} דקות · נוצר ${U.fmtTime(sc.generatedAt)} ${sc.by === 'ai' ? '· Claude' : '· מנוע תבניות מקומי'}` : 'עוד אין תסריט. התסריט נבנה מהסיפור, התמונות וההעדפות שהלקוח מסר.'}</p>
        <div class="row"><button class="btn sm" data-gen>${ic('wand', 's')} ${sc ? 'בנייה מחדש' : 'יצירת תסריט ראשוני'}</button>${LM.data.sample ? `<button class="btn sm gold" data-ai ${ST.aiBusy ? 'disabled' : ''}>${ST.aiBusy ? '<span class="spin dark"></span> Claude כותב…' : ic('spark', 's') + ' כתיבה עם Claude'}</button>` : ''}</div></div>
        ${!LM.data.sample ? `<div class="notice" style="margin-bottom:14px">${ic('wand', 's')}<span>התסריט נוצר במנוע תבניות מקומי. כשהמערכת רצה בתוך Claude, נפתחת גם כתיבה מלאה עם AI. בהמשך: חיבור לשרת LLM.</span></div>` : ''}
        ${sc ? `<div class="card" style="margin-bottom:14px"><label class="f" for="logline">תקציר הסרט</label><input class="in" id="logline" data-sf="logline" value="${esc(sc.logline)}">
          <div class="row" style="margin-top:12px"><label class="check"><input type="checkbox" id="approve" ${sc.approved ? 'checked' : ''}> התסריט מאושר להפקה</label><span class="grow"></span><button class="btn sm ghost" data-copyall>${ic('copy', 's')} העתקת כל הפרומפטים</button><button class="btn sm ghost" data-shotlist>${ic('download', 's')} רשימת צילומים</button></div></div>
          ${sc.scenes.map((x, i) => `<div class="scene">
            <div class="sh"><span class="num">${i + 1}</span><input class="in grow" data-sf="scenes.${i}.title" value="${esc(x.title)}" style="min-height:40px;font-weight:700"><label class="small muted">שניות <input class="in" data-sf="scenes.${i}.duration" value="${esc(x.duration)}" inputmode="numeric" style="width:70px;min-height:40px"></label>
              <button class="icon-btn" data-mv="${i}:-1" aria-label="העברה למעלה" ${i ? '' : 'disabled'}>${ic('up', 's')}</button><button class="icon-btn" data-mv="${i}:1" aria-label="העברה למטה" ${i < sc.scenes.length - 1 ? '' : 'disabled'}>${ic('down', 's')}</button><button class="icon-btn" data-rm="${i}" aria-label="מחיקת סצנה">${ic('trash', 's')}</button></div>
            <div class="grid2" style="margin-top:10px"><div><label class="prompt-lbl">ויז׳ואל</label><textarea class="in" data-sf="scenes.${i}.visual">${esc(x.visual)}</textarea></div><div><label class="prompt-lbl">קריינות</label><textarea class="in" data-sf="scenes.${i}.narration">${esc(x.narration)}</textarea></div></div>
            <label class="prompt-lbl">מוזיקה</label><input class="in" data-sf="scenes.${i}.music" value="${esc(x.music)}" style="min-height:40px">
            ${(x.photoIds || []).length ? `<label class="prompt-lbl">תמונות בסצנה</label><div class="thumbs">${x.photoIds.map((pid) => photos[pid] && !photos[pid].removed ? ui.img(photos[pid].url) : '').join('')}</div>` : ''}
            ${['image', 'video', 'reenact'].filter((k) => x.prompts && x.prompts[k]).map((k) => `<p class="prompt-lbl">${{ image: 'פרומפט לשחזור תמונה', video: 'פרומפט להנפשה / וידאו', reenact: 'פרומפט לסצנת שחזור' }[k]}</p><div class="prompt"><button class="icon-btn copy" data-cp="${i}:${k}" aria-label="העתקה" style="width:34px;height:34px;background:#1d2747;border-color:#2c3963;color:#fff">${ic('copy', 's')}</button>${esc(x.prompts[k])}</div>`).join('')}
          </div>`).join('')}
          <button class="btn ghost" style="margin-top:12px" data-addscene>${ic('plus', 's')} הוספת סצנה</button>` : ''}`;
    }
    if (ST.tab === 'tasks') {
      const t = sd.tasks || [];
      const done = t.filter((x) => x.done).length;
      const groups = [...new Set(t.map((x) => x.group))];
      return `<div class="row between" style="margin-bottom:14px"><div class="grow" style="max-width:420px"><div class="row between small"><span>${done} מתוך ${t.length} הושלמו</span><b>${t.length ? Math.round((done / t.length) * 100) : 0}%</b></div><div class="meter" style="margin-top:6px"><i style="width:${t.length ? (done / t.length) * 100 : 0}%"></i></div></div>
        <button class="btn sm ${t.length ? 'ghost' : ''}" data-mktasks>${ic('refresh', 's')} ${t.length ? 'יצירה מחדש מהתסריט' : 'יצירת משימות מהתסריט'}</button></div>
        ${!sd.script ? `<div class="notice" style="margin-bottom:14px">${ic('wand', 's')}<span>משימות הסצנות נגזרות מהתסריט. צרו תסריט קודם כדי לקבל רשימה מלאה.</span></div>` : ''}
        <div class="card">${t.length ? groups.map((gname) => `<h2 class="as-h4" style="margin:6px 0 4px">${esc(gname)}</h2>${t.map((x, i) => x.group === gname ? `<label class="task ${x.done ? 'done' : ''}"><input type="checkbox" data-task="${i}" ${x.done ? 'checked' : ''}><span class="grow">${esc(x.text)}</span></label>` : '').join('')}`).join('') : '<p class="muted small">אין משימות עדיין.</p>'}
        <div class="row" style="margin-top:12px"><input class="in grow" id="newTask" placeholder="משימה נוספת"><button class="btn sm" data-addtask>${ic('plus', 's')} הוספה</button></div></div>`;
    }
    if (ST.tab === 'deliver') {
      const versions = U.sortBy(U.vals(o.delivery && o.delivery.versions), 'n', -1); const revs = U.sortBy(U.vals(o.revisions), 'at', -1);
      const usedRev = revs.length;
      return `${songCard(o)}<div class="two">
        <section class="card"><h2 class="as-h3" style="margin-bottom:4px">גרסאות הסרט</h2><p class="tiny muted" style="margin-bottom:12px">גרסה שהעליתם נשארת אצלכם עד שלוחצים "שליחה ללקוח".</p>
          <span class="drop" data-for="vidIn" role="button" tabindex="0"><span class="ic">${ic('film', 'l')}</span><b>בחירת קובץ וידאו</b><span class="muted small">MP4 · עד 20MB בדמו</span></span><input type="file" id="vidIn" class="sr" tabindex="-1" aria-label="קובץ וידאו" accept="video/mp4,video/webm,video/*">
          <label class="f" for="vNote" style="margin-top:12px">הערה ללקוח <span class="muted">(לא חובה)</span></label><input class="in" id="vNote" placeholder="לדוגמה: גרסה ראשונה, נשמח לשמוע!">
          <button class="btn ghost block" style="margin-top:10px" data-sample>${ic('play', 's')} הוספת סרט הדוגמה (לבדיקת התהליך)</button>
          <p class="tiny muted" style="margin-top:8px">${LM.data.mode === 'cloud' ? 'הקובץ נשמר באחסון הפרטי של המערכת.' : 'בדמו המקומי קובץ שהועלה זמין רק בלשונית הזו. סרט הדוגמה זמין תמיד.'}</p>
          ${versions.length ? `<div class="vl">${versions.map((v) => { const cur = v.id === o.delivery.current; const sent = v.sent !== false; const locked = cur && o.delivery.approvedAt; return `<div class="vrow ${sent ? '' : 'draft'}"><span class="av ${cur ? 'gold' : 'mute'}">${Number.isFinite(+v.n) ? +v.n : ''}</span><div class="grow"><b dir="rtl">${U.bidi(v.name)}</b><span class="tiny muted">${U.fmtTime(v.at)}</span><div class="row" style="gap:6px;margin-top:4px">${sent ? `<span class="badge ok">נשלחה ללקוח</span>` : '<span class="badge warn">עוד לא נשלחה</span>'}${cur ? '<span class="badge gold">מה שהלקוח רואה</span>' : ''}${locked ? '<span class="badge">הלקוח אישר</span>' : ''}</div></div>
            <div class="vact"><button class="btn sm ghost" data-watch="${esc(v.id)}">${ic('eye', 's')} צפייה</button>${sent && cur ? '' : `<button class="btn sm" data-sendv="${esc(v.id)}" ${o.delivery.approvedAt ? 'disabled title="הלקוח כבר אישר גרסה"' : ''}>${ic('send', 's')} ${sent ? 'החזרה ללקוח' : 'שליחה ללקוח'}</button>`}${locked ? '' : `<button class="btn sm ghost danger" data-delv="${esc(v.id)}">${ic('trash', 's')} מחיקה</button>`}</div></div>`; }).join('')}</div>` : ''}
        </section>
        <section class="card"><h2 class="as-h3" style="margin-bottom:12px">בקשות תיקון <span class="muted small" style="font-weight:400">· ${usedRev}/${pk.revisions || 0} סבבים</span></h2>
          ${revs.length ? revs.map((r, ri) => { const its = revItems(r); const notes = (sd.revNotes || {})[r.id] || {}; const nd = its.filter((x) => x.done).length; const all = nd === its.length;
            return `<div class="req" style="${all ? 'background:var(--paper);border-color:var(--line2)' : ''}"><div class="row between"><b>סבב ${revs.length - ri} · ${its.length === 1 ? 'תיקון אחד' : its.length + ' תיקונים'}</b><span class="badge ${all ? 'ok' : 'bad'}">${all ? 'טופל' : its.length > 1 ? `${nd}/${its.length} טופלו` : 'פתוח'}</span></div>
            <ol class="rv-ol rv-check">${its.map((x, i) => { const key = `${r.id}:${i}`; const nid = `rvn-${r.id}-${i}`; return `<li class="${x.done ? 'done' : ''}"><label class="rv-tick"><input type="checkbox" data-revitem="${esc(key)}" ${x.done ? 'checked' : ''} aria-label="תיקון ${i + 1} טופל">${x.time ? `<span class="rv-at" dir="ltr">${esc(x.time)}</span>` : ''}<p dir="rtl">${U.bidi(x.text)}</p></label>
              <label class="f tiny" for="${esc(nid)}" style="margin-top:4px;width:100%">הערה <span class="muted">(לא חובה · רק בסטודיו)</span></label><textarea class="in" rows="2" id="${esc(nid)}" data-revnote="${esc(key)}" placeholder="לדוגמה: הוחלף השם בכתובית">${esc(notes[i] || '')}</textarea></li>`; }).join('')}</ol><p class="tiny muted" style="margin-top:4px">${U.fmtTime(r.at)}</p></div>`; }).join('') : '<p class="small muted">אין בקשות תיקון.</p>'}
          ${o.delivery && o.delivery.approvedAt ? `<div class="notice" style="margin-top:12px;background:var(--okBg);color:var(--ok)">${ic('check', 's')}<span>הלקוח אישר את הסרט ב־${U.fmtTime(o.delivery.approvedAt)}${o.delivery.downloadedAt ? ' והוריד אותו' : ''}.</span></div>` : ''}
        </section></div>`;
    }
    if (ST.tab === 'comms') {
      const tl = U.sortBy(U.vals(o.timeline), 'at', -1); const out = U.sortBy(U.vals(o.outbox), 'at', -1);
      return `<div class="two">
        <section class="card"><h2 class="as-h3" style="margin-bottom:6px">עדכונים ללקוח</h2><p class="tiny muted" style="margin-bottom:10px">כל שינוי סטטוס מוסיף עדכון באזור האישי של הלקוח, לפי התבנית בהגדרות. כשהסרט מוכן (גרסה לצפייה או מסירה) הלקוח מקבל גם SMS, פעם אחת להזמנה.</p>
          <div class="row" style="margin-bottom:8px"><select class="in" id="tplSel" style="flex:1" aria-label="תבנית הודעה"><option value="">הודעה חופשית</option>${Object.keys(C.templates).map((k) => `<option value="${k}">תבנית: ${{ paid: 'אישור הזמנה', materials: 'בקשת חומרים', script: 'תסריט', production: 'הפקה', review: 'גרסה לצפייה', revision: 'תיקונים', delivered: 'מסירה', reminder: 'תזכורת', song: 'השיר לסרט' }[k]}</option>`).join('')}</select></div>
          <textarea class="in" id="msgText" placeholder="כתבו הודעה ללקוח"></textarea><button class="btn sm" style="margin-top:8px" data-send>${ic('send', 's')} פרסום באזור האישי</button>
          <h3 class="as-h4" style="margin:18px 0 0">מה הלקוח רואה <span class="muted small" style="font-weight:400">· ${out.length} עדכונים</span></h3>${LM.updates.list(out, { show: 5, empty: 'לא נשלחו עדכונים.' })}
        </section>
        <section class="card"><h2 class="as-h3" style="margin-bottom:12px">ציר זמן</h2><ul class="tl">${tl.map((e) => `<li class="${esc(e.by)}"><div dir="rtl">${U.bidi(e.text)}</div><div class="when">${U.fmtTime(e.at)} · ${{ client: 'לקוח', studio: 'סטודיו', system: 'אוטומציה' }[e.by] || ''}</div></li>`).join('') || '<li>אין אירועים</li>'}</ul></section></div>`;
    }
    return '';
  }

  function saveScript(oid, sc) { ST.doc[oid] = { ...(ST.doc[oid] || {}), script: sc }; return LM.data.saveStudio(oid, { script: sc }); }
  function bindOrder(o, sd) {
    const main = document.getElementById('stMain'); const oid = o.id;
    main.querySelector('#stSel').addEventListener('change', async (e) => {
      const v = e.target.value; if (v === o.status) return;
      await patch(o, softOut(o, LM.flow.setStatus(o, v, S.cfg, 'studio')));
      ui.toast(`הסטטוס עודכן ל"${C.status[v].label}"${C.templates[v] ? ' · העדכון מופיע באזור האישי של הלקוח' : ''}`);
    });
    let tNotes;
    main.addEventListener('input', (e) => {
      const t = e.target;
      if (t.id === 'notes') { clearTimeout(tNotes); tNotes = setTimeout(() => LM.data.saveStudio(oid, { notes: t.value }), 600); }
      if (t.dataset.sf) {
        const sc = U.clone((ST.doc[oid] || {}).script); if (!sc) return;
        const ks = t.dataset.sf.split('.'); let ref = sc; ks.slice(0, -1).forEach((k) => (ref = ref[k])); ref[ks[ks.length - 1]] = ks[ks.length - 1] === 'duration' ? +t.value || 0 : t.value;
        ST.doc[oid].script = sc; clearTimeout(ST._sc); ST._sc = setTimeout(() => saveScript(oid, sc), 700);
      }
      if (t.id === 'tplSel') { const m = main.querySelector('#msgText'); m.value = t.value ? compose(t.value, o) : ''; }
    });
    main.addEventListener('change', async (e) => {
      const t = e.target;
      if (t.id === 'approve') { const sc = U.clone(sd.script); sc.approved = t.checked; await saveScript(oid, sc); if (t.checked) { await patch(o, { timeline: LM.flow.ev('script', 'התסריט אושר להפקה', 'studio') }); ui.toast('התסריט אושר'); } }
      if (t.dataset.revitem) {
        const [rid, i] = t.dataset.revitem.split(':'); const r = (o.revisions || {})[rid]; if (!r) return;
        const its = revItems(r).map((x, j) => ({ ...x, done: j === +i ? t.checked : x.done })); const all = its.every((x) => x.done); const nd = its.filter((x) => x.done).length;
        const rp = { items: its.map((x) => ({ time: x.time || '', text: x.text || '', ...(x.done ? { done: true } : {}) })), status: all ? 'done' : 'open', doneAt: all ? U.now() : null };
        await patch(o, { revisions: { [rid]: rp }, ...(all && r.status !== 'done' ? { timeline: LM.flow.ev('revision-done', its.length > 1 ? `כל ${its.length} התיקונים בסבב טופלו` : 'תיקון סומן כטופל', 'studio') } : {}) });
        ui.toast(all ? 'הסבב טופל. שלחו ללקוח גרסה מתוקנת' : t.checked ? `סומן כטופל (${nd}/${its.length})` : 'הסימון בוטל');
        return;
      }
      if (t.dataset.revnote) {
        const [rid, i] = t.dataset.revnote.split(':'); const rn = U.clone(sd.revNotes || {}); rn[rid] = { ...(rn[rid] || {}), [i]: t.value.trim() };
        await LM.data.saveStudio(oid, { revNotes: rn }); ui.toast('ההערה נשמרה'); return;
      }
      if (t.dataset.task != null) { const tasks = U.clone(sd.tasks || []); tasks[+t.dataset.task].done = t.checked; await LM.data.saveStudio(oid, { tasks }); }
      if (t.id === 'songIn' && t.files && t.files[0]) {
        const f = t.files[0]; const lbl = main.querySelector('[data-for=songIn] b'); lbl.textContent = 'מעלים…';
        try { const r = await LM.storage.putFile(f, { for: o.clientId }); await patch(o, LM.flow.addSong(o, { ...r, name: f.name.replace(/\.[^.]+$/, '').slice(0, 60) || undefined }, main.querySelector('#songNote').value)); ui.toast('השיר הועלה. הוא אצלכם בלבד עד שתלחצו "שליחה ללקוח"'); }
        catch (err) { console.error(err); ui.toast('ההעלאה נכשלה', 'err'); lbl.textContent = 'בחירת קובץ שמע'; }
      }
      if (t.id === 'vidIn' && t.files && t.files[0]) {
        const f = t.files[0]; if (f.size > 20 * 1024 * 1024 && LM.data.mode === 'cloud') { ui.toast('הקובץ גדול מ־20MB (מגבלת הדמו)', 'err'); return; }
        const lbl = main.querySelector('[data-for=vidIn] b'); lbl.textContent = 'מעלים…';
        try { const r = await LM.storage.putFile(f, { for: o.clientId }); await patch(o, LM.flow.addVersion(o, { ...r, name: f.name.replace(/\.[^.]+$/, '').slice(0, 60) || undefined }, main.querySelector('#vNote').value)); ui.toast('הגרסה הועלתה. היא אצלכם בלבד עד שתלחצו "שליחה ללקוח"'); }
        catch (err) { console.error(err); ui.toast('ההעלאה נכשלה', 'err'); lbl.textContent = 'בחירת קובץ וידאו'; }
      }
    });
    main.addEventListener('click', async (e) => {
      const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
      if (d.tab) { ST.tab = d.tab; LM.studio.order(oid); return; }
      if (d.req != null) return requestModal(o);
      if (d.gap != null) { const g = LM.completeness(o).gaps[+d.gap]; return requestModal(o, g.text + (g.kind === 'photos' ? '. יש אולי תמונה אחת או שתיים?' : '. אפילו שני משפטים יעזרו.'), g.kind, g.station); }
      if (d.autoreq != null) { const reqs = LM.flow.autoRequests(o); if (!Object.keys(reqs).length) return ui.toast('אין חוסרים לבקש'); const p = { requests: reqs, timeline: LM.flow.ev('auto-request', `נשלחו ${Object.keys(reqs).length} בקשות השלמה`, 'studio'), outbox: LM.notify.messages('materials', o, S.cfg) }; if (!['review', 'revision', 'delivered', 'archived'].includes(o.status)) p.status = 'materials'; await patch(o, softOut(o, p)); ui.toast('הבקשות מופיעות באזור האישי של הלקוח'); }
      if (d.closereq) { await patch(o, { requests: { [d.closereq]: { status: 'done', doneAt: U.now() } } }); }
      if (d.purge != null) return purge(o);
      if (d.delorder != null) { if (await ui.confirm('למחוק את ההזמנה?', 'ההזמנה תימחק משני הצדדים. מתאים להזמנות בדיקה.', 'מחיקה', true)) { await LM.data.deleteOrder(o); ui.toast('ההזמנה נמחקה'); location.hash = '#studio-orders'; } }
      if (d.lb) { const p = o.photos[d.lb]; const m = ui.modal(`<div class="mh"><h3>${esc(p.name || 'תמונה')}</h3><button class="icon-btn" data-close aria-label="סגירה">${ic('x')}</button></div>${ui.img(p.url, '', '')}<div class="grid2" style="margin-top:12px"><div><label class="f" for="lbCat">תחנה</label><select class="in" id="lbCat"><option value="">ללא שיוך</option>${C.photoCats.map((ct) => `<option value="${ct.id}" ${p.cat === ct.id ? 'selected' : ''}>${ct.label}</option>`).join('')}</select></div><div><label class="f" for="lbNote">הערה</label><input class="in" id="lbNote" value="${esc(p.note || '')}"></div></div><div class="row" style="margin-top:12px;justify-content:space-between"><button class="btn ghost sm" id="lbDl">${ic('download', 's')} הורדה</button><button class="btn sm" id="lbSave">שמירה</button></div>`, { wide: true });
        m.el.querySelector('#lbSave').onclick = async () => { await patch(o, { photos: { [p.id]: { cat: m.el.querySelector('#lbCat').value, note: m.el.querySelector('#lbNote').value } } }); m.close(); ui.toast('נשמר'); };
        m.el.querySelector('#lbDl').onclick = () => LM.files.save(p.name || 'photo.jpg', p.url).catch(() => ui.toast('ההורדה נחסמה', 'err'));
      }
      if (d.zip != null) zipAll(o, b);
      if (d.copystory != null) { const st = (o.story && o.story.stations) || {}; ui.copy(C.stations.filter((s0) => st[s0.id]).map((s0) => `## ${s0.label}\n${st[s0.id]}`).join('\n\n') + (o.story && o.story.free ? '\n\n' + o.story.free : '') + (o.story && o.story.doc && o.story.doc.text ? '\n\n' + o.story.doc.text : '')); }
      if (d.gen != null) { if (sd.script && !(await ui.confirm('לבנות מחדש?', 'התסריט הנוכחי והעריכות שלו יוחלפו.', 'בנייה מחדש'))) return; const sc = LM.ai.local(o); await saveScript(oid, sc); if (['new', 'materials'].includes(o.status)) await patch(o, softOut(o, LM.flow.setStatus(o, "script", S.cfg, "studio"))); ui.toast('נוצר תסריט ראשוני'); LM.studio.order(oid); }
      if (d.ai != null) {
        if (sd.script && !(await ui.confirm('לכתוב מחדש עם Claude?', 'התסריט הנוכחי יוחלף.', 'כתיבה'))) return;
        ST.aiBusy = true; LM.studio.order(oid);
        try { const sc = await LM.ai.claude(o); await saveScript(oid, sc); if (['new', 'materials'].includes(o.status)) await patch(o, softOut(o, LM.flow.setStatus(o, "script", S.cfg, "studio"))); ui.toast('Claude סיים לכתוב את התסריט'); }
        catch (err) { console.error(err); ui.toast(err && err.code === 'not_granted' ? 'הגישה ל־Claude לא אושרה. אפשר להשתמש במנוע המקומי' : 'הכתיבה עם Claude נכשלה. נוצר תסריט במנוע המקומי', 'err'); if (!sd.script) await saveScript(oid, LM.ai.local(o)); }
        ST.aiBusy = false; LM.studio.order(oid);
      }
      if (d.mv) { const [i, dir] = d.mv.split(':').map(Number); const sc = U.clone(sd.script); const [x] = sc.scenes.splice(i, 1); sc.scenes.splice(i + dir, 0, x); await saveScript(oid, sc); LM.studio.order(oid); }
      if (d.rm) { const sc = U.clone(sd.script); sc.scenes.splice(+d.rm, 1); await saveScript(oid, sc); LM.studio.order(oid); }
      if (d.addscene != null) { const sc = U.clone(sd.script); sc.scenes.push({ id: U.id('s'), title: 'סצנה חדשה', duration: 20, visual: '', narration: '', music: '', photoIds: [], prompts: { image: '', video: '', reenact: '' } }); await saveScript(oid, sc); LM.studio.order(oid); }
      if (d.cp) { const [i, k] = d.cp.split(':'); ui.copy(sd.script.scenes[+i].prompts[k]); }
      if (d.copyall != null) ui.copy(sd.script.scenes.map((x, i) => `### ${i + 1}. ${x.title}\n` + ['image', 'video', 'reenact'].filter((k) => x.prompts && x.prompts[k]).map((k) => `[${k}] ${x.prompts[k]}`).join('\n')).join('\n\n'));
      if (d.shotlist != null) { const sc = sd.script; const txt = `LifeMovie · ${o.code} · ${o.hero.name}\n${sc.logline}\n\n` + sc.scenes.map((x, i) => `${i + 1}. ${x.title} (${x.duration} שנ׳)\nויז׳ואל: ${x.visual}\nקריינות: ${x.narration}\nמוזיקה: ${x.music}\nתמונות: ${(x.photoIds || []).map((pid) => (o.photos[pid] || {}).name).filter(Boolean).join(', ')}\n` + ['image', 'video', 'reenact'].filter((k) => x.prompts && x.prompts[k]).map((k) => `PROMPT ${k}: ${x.prompts[k]}`).join('\n')).join('\n\n'); LM.files.save(`shotlist-${o.code}.txt`, new Blob(['﻿' + txt], { type: 'text/plain;charset=utf-8' })).catch(() => ui.toast('ההורדה בוטלה', 'err')); }
      if (d.mktasks != null) { if ((sd.tasks || []).length && !(await ui.confirm('ליצור מחדש?', 'הרשימה הנוכחית תוחלף.', 'יצירה'))) return; await LM.data.saveStudio(oid, { tasks: LM.makeTasks(o, sd.script) }); if (o.status === 'script' && sd.script && sd.script.approved) await patch(o, LM.flow.setStatus(o, 'production', S.cfg, 'studio')); ui.toast('נוצרו משימות'); }
      if (d.addtask != null) { const v = main.querySelector('#newTask').value.trim(); if (!v) return; await LM.data.saveStudio(oid, { tasks: [...(sd.tasks || []), { id: U.id('t'), group: 'נוספות', text: v, done: false }] }); }
      if (d.sample != null) { await patch(o, LM.flow.addVersion(o, { url: 'media/demo/daphna/daphna-720.mp4', name: undefined }, main.querySelector('#vNote').value)); ui.toast('סרט הדוגמה נוסף. הוא אצלכם בלבד עד שתלחצו "שליחה ללקוח"'); }
      if (d.sendv) {
        const v = o.delivery.versions[d.sendv]; if (!v) return;
        const sms = !o.readySmsAt && LM.flow.sentVersions(o).length === 0;
        if (!(await ui.confirm(`לשלוח את גרסה ${v.n} ללקוח?`, `הגרסה תופיע באזור האישי של הלקוח, עם עדכון שגרסה מוכנה לצפייה${sms ? ', והלקוח יקבל SMS שהסרט מוכן (פעם אחת להזמנה)' : ''}.`, 'שליחה ללקוח'))) return;
        await patch(o, softOut(o, LM.flow.sendVersion(o, S.cfg, d.sendv))); ui.toast('הגרסה נשלחה ללקוח');
      }
      if (d.delv) {
        const v = o.delivery.versions[d.delv]; if (!v) return; const sent = v.sent !== false; const cur = o.delivery.current === d.delv;
        const others = LM.flow.sentVersions(o).filter((x) => x.id !== d.delv);
        const txt = !sent ? 'הגרסה תימחק. הלקוח לא ראה אותה.' : `הגרסה תיעלם גם מהאזור האישי של הלקוח, יחד עם העדכון עליה. ${cur ? (others.length ? 'הלקוח יראה שוב את הגרסה הקודמת ששלחתם.' : 'לא תישאר גרסה אצל הלקוח, וההזמנה תחזור לשלב ההפקה.') : ''}${o.readySmsAt && cur && !others.length ? ' הלקוח כבר קיבל SMS שהסרט מוכן, וה-SMS לא יישלח שוב בשליחה הבאה.' : ''}`;
        if (!(await ui.confirm(`למחוק את גרסה ${v.n}?`, txt, 'מחיקה', true))) return;
        await patch(o, LM.flow.removeVersion(o, d.delv)); await LM.storage.remove(v.assetId); ui.toast('הגרסה נמחקה');
      }
      if (d.copysong) { const br = LM.flow.songBrief(o); return ui.copy(d.copysong === 'style' ? br.style : br.lyrics); }
      if (d.sendsong) {
        const v = o.song.versions[d.sendsong]; if (!v) return;
        if (!(await ui.confirm(`לשלוח את השיר (גרסה ${v.n}) ללקוח?`, 'השיר יופיע באזור האישי של הלקוח, עם עדכון שהוא מוכן לשמיעה. הלקוח יוכל לאשר אותו או לבקש שינוי. לא נשלח SMS.', 'שליחה ללקוח'))) return;
        await patch(o, softOut(o, LM.flow.sendSong(o, S.cfg, d.sendsong))); ui.toast('השיר נשלח ללקוח');
      }
      if (d.delsong) {
        const v = o.song.versions[d.delsong]; if (!v) return;
        if (!(await ui.confirm(`למחוק את גרסה ${v.n} של השיר?`, v.sent === true ? 'הגרסה תיעלם גם מהאזור האישי של הלקוח, יחד עם העדכון עליה.' : 'הגרסה תימחק. הלקוח לא שמע אותה.', 'מחיקה', true))) return;
        await patch(o, LM.flow.removeSong(o, d.delsong)); await LM.storage.remove(v.assetId); ui.toast('הגרסה נמחקה');
      }
      if (d.watch) { const v = o.delivery.versions[d.watch]; ui.video(U.safeUrl(v.url), v.name); }
      if (d.send != null) { const t = main.querySelector('#msgText').value.trim(); if (!t) return; const id = U.id('m'); await patch(o, { outbox: { [id]: { id, at: U.now(), channel: 'site', kind: 'custom', text: t } }, timeline: LM.flow.ev('message', 'פורסם עדכון באזור האישי של הלקוח', 'studio') }); ui.toast('העדכון מופיע באזור האישי של הלקוח'); }
    });
  }

  function requestModal(o, text = '', kind = 'photos', station) {
    const m = ui.modal(`<div class="mh"><h3>בקשת השלמה מהלקוח</h3><button class="icon-btn" data-close aria-label="סגירה">${ic('x')}</button></div>
      <label class="f">סוג הבקשה</label><div class="seg" id="rqKind">${[['photos', 'תמונות'], ['story', 'סיפור'], ['other', 'אחר']].map(([v, l]) => `<button type="button" data-k="${v}" aria-pressed="${kind === v}">${l}</button>`).join('')}</div>
      <label class="f" for="rqText" style="margin-top:12px">מה לבקש?</label><textarea class="in" id="rqText" placeholder="לדוגמה: יש תמונה מהחתונה?">${esc(text)}</textarea>
      <div class="row" style="margin-top:6px;gap:6px">${['יש תמונה מהחתונה?', 'איך קראו להורים?', 'יש תמונה עדכנית וברורה של הפנים?', 'באיזו עבודה עבד/ה רוב השנים?'].map((q) => `<button type="button" class="chip" data-q="${esc(q)}" style="min-height:34px;font-size:13.5px">${esc(q)}</button>`).join('')}</div>
      <p class="tiny muted" style="margin-top:10px">${ic('chat', 's')} הלקוח יראה את הבקשה באזור האישי.</p>
      <div class="row" style="margin-top:14px;justify-content:flex-end"><button class="btn ghost" data-close>ביטול</button><button class="btn" id="rqSend">${ic('send', 's')} שליחה</button></div>`);
    let k = kind;
    m.el.addEventListener('click', (e) => { const b = e.target.closest('[data-k],[data-q]'); if (!b) return; if (b.dataset.k) { k = b.dataset.k; m.el.querySelectorAll('[data-k]').forEach((x) => x.setAttribute('aria-pressed', x === b)); } else m.el.querySelector('#rqText').value = b.dataset.q; });
    m.el.querySelector('#rqSend').onclick = async () => { const t = m.el.querySelector('#rqText').value.trim(); if (!t) { m.el.querySelector('#rqText').classList.add('err'); return; } await patch(o, softOut(o, LM.flow.request(o, S.cfg, t, k, station))); m.close(); ui.toast('הבקשה נשלחה ללקוח'); };
  }

  async function zipAll(o, btn) {
    btn.disabled = true; const orig = btn.innerHTML; btn.innerHTML = '<span class="spin"></span> מכינים ZIP…';
    try {
      if (!window.JSZip) await new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'vendor/jszip.min.js'; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
      const zip = new window.JSZip(); const photos = U.vals(o.photos); let i = 0;
      for (const p of photos) {
        const u = await U.fileUrl(p.url).catch(() => ''); if (!u) continue;
        const folder = ((C.photoCats.find((x) => x.id === p.cat) || {}).label || 'ללא שיוך');
        const blob = await (await fetch(u)).blob();
        zip.folder(folder).file(`${String(++i).padStart(3, '0')}-${(p.name || 'photo').replace(/[\\/:*?"<>|]/g, '_')}${/\.(jpe?g|png|webp)$/i.test(p.name || '') ? '' : '.jpg'}`, blob);
        btn.innerHTML = `<span class="spin"></span> ${i}/${photos.length}`;
      }
      const st = (o.story && o.story.stations) || {};
      zip.file('סיפור.txt', '﻿' + C.stations.filter((s) => st[s.id]).map((s) => `## ${s.label}\n${st[s.id]}`).join('\n\n') + (o.story && o.story.free ? '\n\n' + o.story.free : '') + (o.story && o.story.doc && o.story.doc.text ? '\n\n--- מסמך ---\n' + o.story.doc.text : ''));
      zip.file('brief.json', JSON.stringify({ code: o.code, hero: o.hero, event: o.event, pkg: o.pkg, extras: o.extras, extraMinutes: C.extraMinutes(o), dreams: Array.from({ length: C.qtyOf(o, 'dream') }, (_, i) => LM.dreamText(o, i)), style: o.style, contact: { name: o.contact.name } }, null, 2));
      const blob = await zip.generateAsync({ type: 'blob' });
      await LM.files.save(`LifeMovie-${o.code}-materials.zip`, blob);
    } catch (e) { console.error(e); ui.toast('יצירת הקובץ נכשלה או בוטלה', 'err'); }
    btn.disabled = false; btn.innerHTML = orig;
  }

  /* ---------------- site statistics (own tracking, admin only) ---------------- */
  const EV_LABEL = {
    visit: 'כניסה לאתר', pv_home: 'דף הבית', pv_legal: 'עמוד מסמכים', pv_my: 'האזור האישי', pv_track: 'מעקב הזמנה',
    cta_order: 'לחץ "להזמנה"', cta_pkg: 'בחר חבילה בדף הבית', cta_my: 'לחץ "ההזמנות שלי"', video_play: 'ניגן סרטון', scroll_10: 'גלל עשירית מהדף', scroll_25: 'גלל לרבע הדף', scroll_50: 'גלל לחצי הדף', scroll_90: 'גלל לסוף הדף',
    stay_3: '3 שניות', stay_10: '10 שניות', stay_30: 'חצי דקה', stay_60: 'דקה', stay_180: '3 דקות',
    see_compare: 'ההבדל ממצגת', see_clips: 'הסרטונים הקצרים', see_chapters: 'הפרקים של יוסי', see_how: 'שלושת הצעדים', see_films: 'הסרטים המלאים', see_features: 'מה נכנס לסרט', see_packages: 'החבילות והמחירים', see_faq: 'השאלות הנפוצות', see_end: 'סוף הדף',
    order_start: 'פתח את טופס ההזמנה', step_0_event: 'שלב האירוע והתאריך', step_1_package_details: 'שלב החבילה והפרטים', code_sent: 'ביקש קוד אימות', code_ok: 'אימת קוד', code_wrong: 'קוד שגוי',
    step_2_story: 'שלב הסיפור', step_3_photos: 'שלב התמונות', photos_added: 'העלה תמונות', step_4_payment: 'שלב התשלום',
    pay_clicked: 'לחץ לתשלום', pay_not_open: 'התשלום לא נפתח', pay_failed: 'התשלום נכשל', payment_done: 'שילם',
    saved_for_later: 'שמר להמשך', form_error_event: 'שגיאה בשלב האירוע', form_error_start: 'שגיאה בחבילה ובפרטים', form_error_story: 'שגיאה בסיפור', form_error_photos: 'שגיאה בתמונות',
    help_open: 'פתח את העוזר', help_sent: 'שלח הודעה מהעוזר',
  };
  const SRC_LABEL = { facebook: 'פייסבוק', instagram: 'אינסטגרם', google: 'גוגל', whatsapp: 'וואטסאפ', tiktok: 'טיקטוק', email: 'מייל', sms: 'SMS', other: 'אתר אחר', direct: 'ישיר' };
  const DEV_LABEL = { mobile: 'נייד', tablet: 'טאבלט', desktop: 'מחשב' };
  const lbl = (n) => EV_LABEL[n] || n;
  const nf = (n) => (+n || 0).toLocaleString('he-IL');
  const pct = (a, b) => (b ? Math.round((a / b) * 100) + '%' : '—');
  const dur = (ms) => { if (!ms) return '—'; const s = Math.round(ms / 1000); if (s < 60) return s + ' שנ׳'; const m = Math.round(s / 60); return m < 60 ? m + ' דק׳' : Math.round(m / 6) / 10 + ' שע׳'; };
  const bar = (v, max) => `<span style="display:block;height:6px;border-radius:3px;background:var(--gold);width:${max ? Math.max(2, Math.round((v / max) * 100)) : 0}%"></span>`;
  const tbl = (head, rows) => rows.length ? `<div class="tbl-wrap"><table class="legal-tbl"><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : '<p class="small muted">אין עדיין נתונים בתקופה הזו.</p>';
  const pivot = (rows, key) => { const m = {}; for (const r of rows || []) { const k = r[key] || ''; (m[k] = m[k] || {})[r.n] = r.c; } return m; };
  let statsDays = 30;

  LM.studio.stats = async () => {
    const period = `<div class="seg" role="group" aria-label="תקופה">${[7, 30, 90].map((d) => `<button type="button" data-days="${d}" aria-pressed="${statsDays === d}">${d} ימים</button>`).join('')}</div>`;
    const head = `<div class="row between st-head"><h1>נתונים</h1><button type="button" class="btn sm light" data-st-refresh>${ic('refresh', 's')} רענון</button></div>`;
    const wire = () => {
      document.querySelectorAll('[data-days]').forEach((b) => { b.onclick = () => { statsDays = +b.dataset.days; LM.studio.stats(); }; });
      const r = document.querySelector('[data-st-refresh]'); if (r) r.onclick = () => LM.studio.stats();
    };
    if (!LM.data.stats) { shell('studio-stats', head + '<section class="card"><p>הנתונים נאספים רק באתר החי.</p></section>'); wire(); return; }
    if (!document.querySelector('.st-today')) { shell('studio-stats', head + '<section class="card"><p class="muted">טוען נתונים…</p></section>'); wire(); }
    let d;
    try { d = await LM.data.stats(statsDays); } catch (e) { console.error(e); }
    if (location.hash !== '#studio-stats') return;
    if (!d || !d.ok) { shell('studio-stats', head + '<section class="card"><p>לא הצלחתי לטעון את הנתונים. נסה שוב בעוד רגע.</p></section>'); wire(); return; }
    const c = d.counts || {}; const visits = c.visit || 0;
    const hm = (t) => new Date(t).toLocaleTimeString('he-IL', { timeZone: 'Asia/Jerusalem', hour: '2-digit', minute: '2-digit' });

    // 1. today, at the top
    const td = d.today || {}; const yd = d.yesterday || {};
    const diff = (td.visit || 0) - (yd.sameTime || 0);
    const cmp = yd.day ? `אתמול עד השעה הזו: <b>${nf(yd.sameTime)}</b>${diff ? ` <span class="st-diff ${diff > 0 ? 'up' : 'down'}">${diff > 0 ? '▲' : '▼'} ${nf(Math.abs(diff))}</span>` : ''} · כל אתמול: <b>${nf(yd.visit)}</b>` : '';
    const todayHtml = `<section class="st-today" aria-label="היום">
      <div class="l">נכנסו היום לאתר</div>
      <div class="big">${nf(td.visit)}</div>
      <div class="cmp">${cmp}</div>
      <div class="st-chips"><span>מישראל <b>${nf(td.il)}</b></span><span>התחילו הזמנה <b>${nf(td.start)}</b></span><span>שילמו <b>${nf(td.paid)}</b></span></div>
      ${(() => { const e = Object.entries(td.src || {}).filter(([, v]) => v.visit).sort((a, b) => b[1].visit - a[1].visit); return e.length ? `<div class="st-src">${e.map(([k, v]) => `<span>${SRC_LABEL[k] || esc(k)} <b>${nf(v.visit)}</b></span>`).join('')}</div>` : ''; })()}
      <div class="foot">${td.last ? `כניסה אחרונה ב-${hm(td.last)} · ` : ''}עודכן ב-${hm(Date.now())}</div>
    </section>`;

    // 2. visits by day: the last 14 days of the period, today in gold
    const dd = pivot(d.daily, 'day');
    const nDays = Math.min(14, d.days || statsDays);
    const dayKey = (t) => new Date(t).toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
    const bars = []; for (let i = nDays - 1; i >= 0; i--) { const k = dayKey(Date.now() - i * 86400000); bars.push([k, (dd[k] && dd[k].visit) || 0]); }
    const bmax = Math.max(1, ...bars.map((b) => b[1]));
    const chartHtml = `<section class="card st-sec"><h2 class="as-h3">כניסות לפי יום</h2><p class="tiny muted">${nDays} הימים האחרונים</p>
      <div class="st-bars" role="list">${bars.map(([k, v], i) => `<div class="b${i === bars.length - 1 ? ' on' : ''}" role="listitem" aria-label="${esc(k.split('-').reverse().join('.'))}: ${v} כניסות"><span class="n">${v || ''}</span><i style="height:${v ? Math.max(6, Math.round((v / bmax) * 100)) : 2}%"></i><span class="d">${i === bars.length - 1 ? 'היום' : +k.slice(8)}</span></div>`).join('')}</div></section>`;

    // list rows: a name, a number, a bar and one quiet line under it
    const rowsHtml = (items, max, empty) => items.length ? `<ul class="st-rows">${items.map(([name, v, sub, tone]) => `<li><div class="t"><span>${name}</span><b${tone ? ` class="${tone}"` : ''}>${nf(v)}</b></div>${max != null ? bar(v || 0, max) : ''}${sub ? `<div class="tiny muted">${sub}</div>` : ''}</li>`).join('')}</ul>` : `<p class="small muted">${empty || 'אין עדיין נתונים בתקופה הזו.'}</p>`;
    const sec = (title, body, note) => `<section class="card st-sec"><h2 class="as-h3">${title}</h2>${note ? `<p class="tiny muted">${note}</p>` : ''}${body}</section>`;

    // 3. the picked period
    const kpis = [['כניסות', visits], ['התחילו הזמנה', c.order_start], ['הגיעו לתשלום', c.step_4_payment], ['שילמו', c.payment_done]];
    const kpiHtml = `<div class="kpis st-sec">${kpis.map(([l, v], i) => `<section class="card kpi"><div class="l">${l}</div><div class="v">${nf(v)}</div>${i ? `<div class="tiny muted">${pct(v || 0, visits)} מהכניסות</div>` : '<div class="tiny muted">&nbsp;</div>'}</section>`).join('')}</div>`;

    const fun = d.funnel || [];
    const fmax = c[fun[0]] || 0;
    const funItems = fun.map((n, i) => { const v = c[n] || 0; const prev = i ? c[fun[i - 1]] || 0 : 0; const lost = i && prev > v ? prev - v : 0; const t = dur((d.stepMs || {})[n]);
      return [lbl(n), v, i ? [`${pct(v, prev)} מהשלב הקודם`, lost ? `<span style="color:var(--bad)">נשרו ${nf(lost)}</span>` : '', t !== '—' ? `הגיעו תוך ${t}` : ''].filter(Boolean).join(' · ') : '']; });
    const funHtml = sec('משפך ההזמנה', rowsHtml(funItems, fmax), 'כמה הגיעו לכל שלב וכמה נשרו בדרך.');

    const probs = ['form_error_event', 'form_error_start', 'form_error_story', 'form_error_photos', 'code_wrong', 'pay_not_open', 'pay_failed', 'saved_for_later', 'help_open', 'help_sent'].filter((n) => c[n]);
    const probHtml = sec('איפה נתקעים', rowsHtml(probs.map((n) => [lbl(n), c[n], '', ['saved_for_later', 'help_open'].includes(n) ? '' : 'bad']), null, 'לא נרשמו שגיאות או תקיעות בתקופה הזו.'));
    // how long they stay and which part of the home page they reach, out of the visits since this is counted
    const ms0 = d.measured || 0; const reach = (names) => rowsHtml(names.map((n) => [lbl(n), c[n] || 0, `${pct(c[n] || 0, ms0)} מהכניסות`]), ms0);
    const stayHtml = sec('כמה זמן נשארים', ms0 ? reach(['stay_3', 'stay_10', 'stay_30', 'stay_60', 'stay_180']) : '<p class="small muted">המדידה התחילה עכשיו. הנתונים יופיעו עם הכניסות הבאות.</p>', 'כמה נשארו באתר לפחות הזמן הזה, כשהחלון פתוח מולם.');
    const seeHtml = sec('עד איפה מגיעים בדף הבית', ms0 ? reach(['see_compare', 'see_clips', 'see_chapters', 'see_how', 'see_films', 'see_features', 'see_packages', 'see_faq', 'see_end']) : '<p class="small muted">המדידה התחילה עכשיו. הנתונים יופיעו עם הכניסות הבאות.</p>', 'לפי סדר הדף. הירידה הגדולה בין שורה לשורה היא המקום שבו עוזבים.');
    const homeEv = ['cta_order', 'cta_pkg', 'video_play', 'scroll_10', 'scroll_25', 'scroll_50', 'scroll_90', 'cta_my'].filter((n) => c[n]);
    const homeHtml = sec('מה עושים בדף הבית', rowsHtml(homeEv.map((n) => [lbl(n), c[n], `${pct(c[n], visits)} מהכניסות`]), visits));

    const bs = pivot(d.bySrc, 'src');
    const srcItems = Object.entries(bs).sort((a, b) => (b[1].visit || 0) - (a[1].visit || 0)).map(([k, v]) => [SRC_LABEL[k] || esc(k), v.visit || 0, `${pct(v.visit || 0, visits)} מהכניסות · התחילו הזמנה ${nf(v.order_start)} · הגיעו לתשלום ${nf(v.step_4_payment)} · שילמו ${nf(v.payment_done)}`]);
    const srcHtml = sec('מאיפה הגיעו', rowsHtml(srcItems, Math.max(0, ...srcItems.map((x) => x[1]))), 'לפי תג המקור בקישור (utm_source), ואם אין, לפי האתר או האפליקציה שממנה נכנסו. ישיר = בלי סימן מאיפה.');
    const bd = pivot(d.byDev, 'dev');
    const devItems = Object.entries(bd).sort((a, b) => (b[1].visit || 0) - (a[1].visit || 0)).map(([k, v]) => [DEV_LABEL[k] || esc(k), v.visit || 0, `התחילו ${nf(v.order_start)} · שילמו ${nf(v.payment_done)}`]);
    const devHtml = sec('לפי מכשיר', rowsHtml(devItems, Math.max(0, ...devItems.map((x) => x[1]))));
    const cname = (cc) => { try { return new Intl.DisplayNames(['he'], { type: 'region' }).of(cc); } catch (e) { return cc; } };
    const ccItems = (d.byCc || []).map((r) => [r.cc ? esc(cname(r.cc)) : 'לא ידוע', r.c]);
    const ccHtml = sec('לפי מדינה', rowsHtml(ccItems, Math.max(0, ...ccItems.map((x) => x[1]))));
    const camps = {}; for (const r of d.byCamp || []) { const k = r.camp + '|' + r.src; (camps[k] = camps[k] || { camp: r.camp, src: r.src })[r.n] = r.c; }
    const campItems = Object.values(camps).sort((a, b) => (b.visit || 0) - (a.visit || 0)).slice(0, 15).map((v) => [`${esc(v.camp)} <span class="badge mute">${SRC_LABEL[v.src] || esc(v.src)}</span>`, v.visit || 0, `התחילו ${nf(v.order_start)} · שילמו ${nf(v.payment_done)}`]);
    const campHtml = campItems.length ? sec('קמפיינים', rowsHtml(campItems, Math.max(0, ...campItems.map((x) => x[1]))), 'לפי utm_campaign בקישור של המודעה.') : '';

    const time = (t) => new Date(t).toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });
    const visitsHtml = (d.visits || []).map((x) => { const t0 = x.ev.length ? x.ev[0][0] : x.start; const last = x.ev.length ? x.ev[x.ev.length - 1][1] : '';
      const tone = last === 'payment_done' ? 'ok' : /error|fail|not_open|wrong/.test(last) ? 'bad' : 'mute';
      return `<details class="station" style="padding:10px 14px"><summary style="cursor:pointer;display:flex;gap:8px;flex-wrap:wrap;align-items:center"><b>${time(t0)}</b><span class="badge">${SRC_LABEL[x.src] || esc(x.src)}</span><span class="badge mute">${DEV_LABEL[x.dev] || esc(x.dev)}</span>${x.camp ? `<span class="badge blue">${esc(x.camp)}</span>` : ''}<span class="small muted">${x.ev.length} צעדים · עצר ב:</span><span class="badge ${tone}">${lbl(last)}</span></summary>
        <ol class="small" style="margin:10px 0 0;padding-inline-start:22px">${x.ev.map(([at, n]) => `<li>${lbl(n)} <span class="muted">· +${dur(at - t0) === '—' ? '0' : dur(at - t0)}</span></li>`).join('')}</ol></details>`; }).join('');
    const pathsHtml = sec('מסלולי גלישה אחרונים', visitsHtml || '<p class="small muted">עוד אין מסלולים בתקופה הזו.</p>', 'רק של מי שאישר עוגיות למדידה. בלי שמות, טקסטים או תמונות. ההקלטות עצמן ב-Clarity.');

    const y = window.scrollY;
    shell('studio-stats', head + todayHtml + chartHtml
      + `<div class="st-period"><h2 class="as-h3">לפי תקופה</h2>${period}</div>`
      + kpiHtml + srcHtml + funHtml + `<div class="two st-sec">${stayHtml}${seeHtml}</div>` + `<div class="two st-sec">${probHtml}${homeHtml}</div>`
      + `<div class="two st-sec">${devHtml}${ccHtml}</div>` + campHtml + pathsHtml
      + `<p class="tiny muted">כניסה = פתיחה של האתר בחלון דפדפן (רענון לא נספר שוב, אבל מי שחוזר מאוחר יותר או ממכשיר אחר נספר שוב). נספרים גם מי שלא אישרו עוגיות. לא נספרים בוטים, הסטודיו ומנהל מחובר. היום והאתמול לפי שעון ישראל. הנתונים נשמרים אצלך ב-Cloudflare ונמחקים אחרי 180 יום, בלי כתובות IP.</p>`);
    if (y) window.scrollTo(0, y);
    wire();
  };

  /* ---------------- settings ---------------- */
  LM.studio.settings = () => {
    const cfg = S.cfg || {}; const a = cfg.automation || {};
    const on = (k) => (a[k] == null ? true : !!a[k]);
    shell('studio-settings', `<h1 style="margin-bottom:16px">הגדרות</h1>
      <div class="two">
        <section class="card"><h2 class="as-h3" style="margin-bottom:4px">חבילות ומחירים</h2><p class="tiny muted" style="margin-bottom:12px">נתוני דמו. השינוי מתעדכן מיד באתר הלקוחות.</p>
          ${C.packages.map((p) => { const v = LM.pkg(p.id, cfg); return `<div class="grid2" style="margin-bottom:10px;grid-template-columns:repeat(3,minmax(0,1fr))"><div><label class="f">${esc(p.name)} · מחיר</label><input class="in" inputmode="numeric" data-pp="${p.id}:price" value="${v.price}"></div><div><label class="f">זמן הפקה (ימים)</label><input class="in" inputmode="numeric" data-pp="${p.id}:days" value="${v.days}"></div><div><label class="f">סבב תיקונים נוסף (₪)</label><input class="in" inputmode="numeric" data-pp="${p.id}:roundPrice" value="${esc(v.roundPrice != null ? v.roundPrice : 0)}"></div></div>`; }).join('')}
          <p class="tiny muted" style="margin-top:2px">סבב נוסף: המחיר שהלקוח משלם על סבב תיקונים נוסף אחרי שניצל את הסבבים של החבילה. 0 מסתיר את האפשרות.</p>
        </section>
        <div class="stack" style="margin:0">
          <section class="card"><h2 class="as-h3" style="margin-bottom:12px">אוטומציות</h2>
            <label class="check" style="margin-bottom:10px"><input type="checkbox" data-auto="notify" ${on('notify') ? 'checked' : ''}><span><b>עדכון אוטומטי ללקוח בכל שינוי סטטוס</b><br><span class="small muted">מופיע באזור האישי של הלקוח. כשהסרט מוכן נשלח גם SMS (גם כשהאפשרות כבויה)</span></span></label>
            <label class="check" style="margin-bottom:10px"><input type="checkbox" data-auto="autoRequests" ${on('autoRequests') ? 'checked' : ''}><span><b>זיהוי חומרים חסרים ובקשה אוטומטית אחרי תשלום</b><br><span class="small muted">הלקוח מקבל רשימה מדויקת של מה שחסר</span></span></label>
            <label class="check"><input type="checkbox" data-auto="reminders" ${on('reminders') ? 'checked' : ''}><span><b>הצעת תזכורות בדשבורד</b><br><span class="small muted">לבקשות פתוחות מעל יומיים ולהזמנות שלא הושלמו</span></span></label>
          </section>
          <section class="card"><h2 class="as-h3" style="margin-bottom:4px">פרטי העסק</h2><p class="tiny muted" style="margin-bottom:12px">מופיעים בתקנון, במדיניות הפרטיות ובהצהרת הנגישות.</p>
            <div class="grid2"><div><label class="f" for="lg-bizName">שם העסק</label><input class="in" id="lg-bizName" data-legal="bizName" value="${esc((cfg.legal || {}).bizName || '')}"></div><div><label class="f" for="lg-bizId">מספר עוסק / ח.פ</label><input class="in" id="lg-bizId" data-legal="bizId" value="${esc((cfg.legal || {}).bizId || '')}"></div><div><label class="f" for="lg-address">כתובת</label><input class="in" id="lg-address" data-legal="address" value="${esc((cfg.legal || {}).address || '')}"></div><div><label class="f" for="lg-email">אימייל לפניות</label><input class="in" id="lg-email" data-legal="email" value="${esc((cfg.legal || {}).email || '')}"></div><div><label class="f" for="lg-phone">טלפון לפניות</label><input class="in" id="lg-phone" data-legal="phone" value="${esc((cfg.legal || {}).phone || '')}"></div><div><label class="f" for="lg-a11yName">רכז/ת נגישות · שם</label><input class="in" id="lg-a11yName" data-legal="a11yName" value="${esc((cfg.legal || {}).a11yName || '')}"></div><div><label class="f" for="lg-a11yPhone">רכז/ת נגישות · טלפון</label><input class="in" id="lg-a11yPhone" data-legal="a11yPhone" value="${esc((cfg.legal || {}).a11yPhone || '')}"></div><div><label class="f" for="lg-a11yEmail">רכז/ת נגישות · אימייל</label><input class="in" id="lg-a11yEmail" data-legal="a11yEmail" value="${esc((cfg.legal || {}).a11yEmail || '')}"></div></div>
          </section>
          <section class="card"><h2 class="as-h3" style="margin-bottom:12px">פרטיות ושמירת נתונים</h2>
            <label class="f" for="ret">מחיקת חומרים מקוריים אחרי מסירה (ימים)</label><input class="in" id="ret" inputmode="numeric" value="${esc(cfg.retentionDays || 30)}" style="max-width:140px">
            <ul class="chk" style="margin-top:14px">${['כל לקוח רואה רק את ההזמנות שלו (הפרדה ברמת הנתונים)', 'הערות ותסריטים של הסטודיו נשמרים בנפרד ואינם נגישים ללקוחות', 'ממשק הניהול זמין רק לבעלים ולעורכים', 'מחיקת חומרים ידנית ולפי מדיניות, כולל קבצים באחסון'].map((t) => `<li class="y"><span class="dot">${ic('check', 's')}</span><span>${t}</span></li>`).join('')}</ul>
          </section>
          <section class="card"><h2 class="as-h3" style="margin-bottom:8px">מייל פרטי העסקה ללקוח</h2><p class="small muted">אחרי תשלום, הלקוח מקבל במייל את מסמך פרטי העסקה, מהכתובת support@lifemovie.co.il דרך Resend. כאן אפשר לשלוח דוגמה ל-support@ בלבד, כדי לראות איך הוא נראה.</p>${LM.data.mailTest ? '<button type="button" class="btn ghost sm" data-mailtest style="margin-top:10px">שליחת מייל בדיקה ל-support@</button>' : ''}</section>
      ${LM.data.payTest ? `<section class="card" style="margin-top:16px"><h2 class="as-h3" style="margin-bottom:8px">בדיקת התשלום מול Cardcom</h2><p class="small muted">תשלום אמיתי של ₪1 בכרטיס שלכם, בדף של Cardcom, כדי לוודא שהמסוף מחובר ושהקבלה יוצאת. הקבלה נשלחת ל-support@ בלבד, ושום הזמנה לא משתנה. אפשר לזכות את השקל מממשק Cardcom.</p>
        <div class="row" style="gap:8px;margin-top:10px;flex-wrap:wrap"><button type="button" class="btn ghost sm" data-paytest>לתשלום בדיקה · ₪1</button><button type="button" class="btn ghost sm" data-paytestcheck>מה קרה בבדיקה האחרונה?</button></div><p class="small" id="payTestOut" role="status" style="margin-top:8px"></p></section>` : ''}
        </div>
      </div>
      <section class="card" style="margin-top:16px"><h2 class="as-h3" style="margin-bottom:12px">תבניות הודעות</h2><p class="tiny muted" style="margin-bottom:12px">משתנים: {name} שם המזמין · {hero} גיבור הסרט · {code} מספר הזמנה · {link} קישור למעקב</p>
        <div class="grid2">${Object.keys(C.templates).map((k) => `<div><label class="f">${{ paid: 'אישור הזמנה', materials: 'בקשת חומרים', script: 'כתיבת תסריט', production: 'כניסה להפקה', review: 'גרסה לצפייה', revision: 'קבלת תיקונים', delivered: 'מסירה', reminder: 'תזכורת', song: 'השיר לסרט' }[k]}</label><textarea class="in" data-tpl="${k}" style="min-height:90px">${esc((cfg.templates && cfg.templates[k]) || C.templates[k])}</textarea></div>`).join('')}</div>
      </section>
      ${LM.data.alert ? `<section class="card" style="margin-top:16px" id="alertCard"><h2 class="as-h3" style="margin-bottom:8px">התראה כשמישהו קונה</h2><p class="small muted">אחרי שקארדקום מאשרת תשלום, על הזמנה או על סבב תיקונים, נשלחים אליך מייל ו־SMS עם מספר ההזמנה, החבילה, הסכום והשעה. בלי פרטי הלקוח מלבד השם הפרטי.</p><p class="small muted" data-alertload>טוען…</p></section>` : ''}
      <section class="card" style="margin-top:16px"><h2 class="as-h3" style="margin-bottom:12px">חיבורים</h2>
        <table class="tb stack"><thead><tr><th>שירות</th><th>מצב</th><th>בהמשך</th></tr></thead><tbody>
        ${[['מקור נתונים משותף', LM.data.mode === 'cloud' ? '<span class="badge ok">פעיל · מסד נתונים משותף</span>' : '<span class="badge warn">מקומי · דפדפן זה</span>', 'Supabase / Firestore עם API בצד שרת'], ['אחסון קבצים', LM.data.mode === 'cloud' && LM.data.assets ? '<span class="badge ok">פעיל · אחסון פרטי</span>' : '<span class="badge warn">מקומי (עותקים מוקטנים)</span>', 'S3 / Cloudflare R2 עם קישורים חתומים'], ['סליקה', '<span class="badge ok">Cardcom · דף תשלום מאובטח</span>', 'התשלום נרשם רק אחרי אישור ישיר מ-Cardcom'], ['קבלות', '<span class="badge ok">Cardcom · קבלה במייל ללקוח</span>', 'עוסק פטור, בלי מע״מ'], ['עדכונים ללקוח', '<span class="badge ok">באזור האישי</span>', 'הסרט מוכן: SMS דרך ActiveTrail · מיילים דרך Resend'], ['כתיבת תסריט AI', LM.data.sample ? '<span class="badge ok">Claude זמין</span>' : '<span class="badge mute">מנוע תבניות מקומי</span>', 'Claude API בצד שרת'], ['כלי תמונה ווידאו', '<span class="badge mute">פרומפטים מוכנים להעתקה</span>', 'חיבור API לכלי יצירה'], ['מסירה פרטית', '<span class="badge ok">פעיל · דף מעקב אישי</span>', 'קישורי צפייה חתומים עם תוקף']].map(([a1, b1, c1]) => `<tr><td><b>${a1}</b></td><td>${b1}</td><td class="muted small">${c1}</td></tr>`).join('')}
        </tbody></table></section>
      <div class="row st-savebar" style="margin-top:16px;justify-content:flex-end"><button class="btn gold" data-savecfg>${ic('check', 's')} שמירת ההגדרות</button></div>`);
    const main = document.getElementById('stMain');
    main.querySelector('[data-mailtest]')?.addEventListener('click', async (e) => {
      const b = e.currentTarget; b.disabled = true;
      try { const r = await LM.data.mailTest(); ui.toast(r.ok ? 'מייל הבדיקה נשלח ל-support@lifemovie.co.il' : 'השליחה לא הצליחה. בדקו שמפתח Resend מוגדר ושהדומיין מאומת ב-Resend', r.ok ? 'ok' : 'err'); }
      catch (er) { ui.toast('השליחה לא הצליחה. בדקו שמפתח Resend מוגדר ושהדומיין מאומת ב-Resend', 'err'); }
      b.disabled = false;
    });
    const alCard = main.querySelector('#alertCard');
    const alPaint = (a) => {
      alCard.querySelector('[data-alertload]').outerHTML = `<div data-alertbody>
        <label class="check" style="margin:10px 0 6px"><input type="checkbox" id="alOn" ${a.on ? 'checked' : ''}><span><b>לשלוח התראה על כל מכירה</b></span></label>
        <label class="check" style="margin-bottom:6px"><input type="checkbox" id="alSms" ${a.sms ? 'checked' : ''}><span>ב־SMS${a.phone ? ` · כרגע ל־<span dir="ltr">${esc(a.phone)}</span>` : ' · אין מספר'}</span></label>
        <label class="check" style="margin-bottom:10px"><input type="checkbox" id="alMail" ${a.mail ? 'checked' : ''}><span>במייל${a.email ? ` · כרגע ל־<span dir="ltr">${esc(a.email)}</span>` : ' · אין כתובת'}</span></label>
        <div class="grid2"><div><label class="f" for="alPhone">נייד אחר להתראות (לא חובה)</label><input class="in" id="alPhone" dir="ltr" inputmode="tel" placeholder="050-0000000"></div><div><label class="f" for="alEmail">מייל אחר להתראות (לא חובה)</label><input class="in" id="alEmail" dir="ltr" inputmode="email" placeholder="name@example.com"></div></div>
        <p class="tiny muted" style="margin-top:4px">בלי נייד אחר, ה־SMS הולך לנייד של מנהל הסטודיו. בלי מייל אחר, המייל הולך לכתובת שאליה מגיע support@, ישר לתיבה הראשית.</p>
        <div class="row" style="gap:8px;margin-top:10px;flex-wrap:wrap"><button type="button" class="btn ghost sm" data-alsave>שמירה</button><button type="button" class="btn ghost sm" data-altest>שליחת התראת בדיקה</button></div><p class="small" id="alOut" role="status" style="margin-top:8px"></p></div>`;
      const out = (t) => { alCard.querySelector('#alOut').textContent = t; };
      alCard.querySelector('[data-alsave]').addEventListener('click', async (e) => {
        const b = e.currentTarget; b.disabled = true;
        const body = { on: alCard.querySelector('#alOn').checked, sms: alCard.querySelector('#alSms').checked, mail: alCard.querySelector('#alMail').checked };
        const ph = alCard.querySelector('#alPhone').value.trim(), em = alCard.querySelector('#alEmail').value.trim(); if (ph) body.phone = ph; if (em) body.email = em;
        try { const a2 = await LM.data.alert(body); alCard.querySelector('[data-alertbody]').outerHTML = '<p class="small muted" data-alertload></p>'; alPaint(a2); ui.toast('ההגדרות נשמרו'); }
        catch (er) { out(er && er.code === 'phone' ? 'המספר לא נראה כמו נייד' : er && er.code === 'email' ? 'כתובת המייל לא תקינה' : 'השמירה נכשלה'); b.disabled = false; }
      });
      alCard.querySelector('[data-altest]').addEventListener('click', async (e) => {
        const b = e.currentTarget; b.disabled = true;
        try { const r = await LM.data.alert({ test: true }); out(`${r.sms ? 'ה־SMS נשלח' : 'ה־SMS לא נשלח'} · ${r.mail ? 'המייל נשלח' : 'המייל לא נשלח'}`); } catch (er) { out('השליחה נכשלה'); }
        b.disabled = false;
      });
    };
    if (alCard) LM.data.alert().then(alPaint).catch(() => { const l = alCard.querySelector('[data-alertload]'); if (l) l.textContent = 'לא הצלחנו לטעון את ההגדרות'; });
    const ptOut = (t) => { const el = main.querySelector('#payTestOut'); if (el) el.textContent = t; };
    const ptErr = (er) => (er && er.code === 'provider_setup' ? 'פרטי המסוף של Cardcom עוד לא מוגדרים בשרת' : er && er.code === 'provider_error' ? 'Cardcom סירבה לפתוח דף תשלום. כדאי לבדוק את מספר המסוף ושם הממשק' : er && er.code === 'provider' ? 'התשלום באתר כבוי' : 'הבדיקה לא הצליחה');
    main.querySelector('[data-paytest]')?.addEventListener('click', async (e) => {
      const b = e.currentTarget; b.disabled = true;
      try { const r = await LM.data.payTest(true); if (r && r.url) { location.href = r.url; return; } ptOut('לא התקבל דף תשלום'); } catch (er) { ptOut(ptErr(er)); }
      b.disabled = false;
    });
    const ptCheck = async () => {
      try { const r = await LM.data.payTest(false);
        ptOut(r.state === 'paid' ? `התשלום עבר: ₪${r.amount}${r.method ? ' · ' + r.method : ''}${r.receipt && r.receipt.number ? ' · קבלה מספר ' + r.receipt.number : r.receipt && r.receipt.error ? ' · הקבלה לא הופקה: ' + r.receipt.error : ''}${r.test ? ' (מסוף בדיקה)' : ''}`
          : r.state === 'open' ? 'הדף נפתח אבל עוד לא שולם' : r.state === 'unknown' ? 'Cardcom לא ענתה. נסו שוב בעוד רגע' : 'עוד לא נעשתה בדיקה'); }
      catch (er) { ptOut(ptErr(er)); }
    };
    main.querySelector('[data-paytestcheck]')?.addEventListener('click', ptCheck);
    if (main.querySelector('#payTestOut') && document.referrer && /cardcom/.test(document.referrer)) ptCheck();
    main.querySelector('[data-savecfg]').addEventListener('click', async (e) => {
      const n = U.clone(S.cfg || {}); n.packages = n.packages || {}; n.extraPrices = n.extraPrices || {}; n.templates = n.templates || {}; n.automation = n.automation || {};
      main.querySelectorAll('[data-pp]').forEach((i) => { const [id, k] = i.dataset.pp.split(':'); const v = parseInt(i.value, 10); if (v > 0 || (k === 'roundPrice' && v === 0)) { n.packages[id] = n.packages[id] || {}; n.packages[id][k] = Math.min(v, 100000); } });
      main.querySelectorAll('[data-ep]').forEach((i) => { const v = parseInt(i.value, 10); if (v >= 0) n.extraPrices[i.dataset.ep] = v; });
      main.querySelectorAll('[data-tpl]').forEach((i) => { n.templates[i.dataset.tpl] = i.value; });
      n.legal = n.legal || {}; main.querySelectorAll('[data-legal]').forEach((i) => { n.legal[i.dataset.legal] = i.value.trim(); });
      main.querySelectorAll('[data-auto]').forEach((i) => { n.automation[i.dataset.auto] = i.checked; });
      const r = parseInt(main.querySelector('#ret').value, 10); if (r > 0) n.retentionDays = r;
      e.target.disabled = true;
      try { await LM.data.saveConfig(n); ui.toast('ההגדרות נשמרו'); } catch (err) { ui.toast('השמירה נכשלה', 'err'); }
      e.target.disabled = false;
    });
  };
})();
