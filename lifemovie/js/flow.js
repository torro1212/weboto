/* LifeMovie — workflow & automation rules. Each function returns a patch for the order document,
 * so the same rules can later run server-side (webhook / queue worker) unchanged. */
window.LM = window.LM || {};
(() => {
  const U = LM.U, C = LM.C;
  const ev = (type, text, by) => { const id = U.id('e'); return { [id]: { id, at: U.now(), type, text, by } }; };
  const cfgOn = (cfg, k, def = true) => (cfg && cfg.automation && cfg.automation[k] != null ? !!cfg.automation[k] : def);

  const flow = {};

  flow.deadline = (o, cfg) => {
    const pk = LM.pkg(o.pkg, cfg) || { days: 14 };
    const days = Math.max(1, Math.round(pk.days * ((o.extras || []).includes('express') ? 0.5 : 1))); // calendar days (express: orders from before it was withdrawn)
    const byWork = U.addDays(U.todayStr(), days);
    const ev = o.event && o.event.date ? U.addDays(o.event.date, -3) : null;
    return ev && ev < byWork ? ev : byWork; // deliver 3 days before the event when that is sooner
  };

  // auto requests from the missing-materials detector
  flow.autoRequests = (o) => {
    const c = LM.completeness(o); const out = {};
    const add = (kind, text, station) => { const id = U.id('r'); out[id] = { id, at: U.now(), kind, text, station: station || null, status: 'open', auto: true }; };
    const hero = o.hero || {};
    c.items.forEach((i) => {
      if (i.ok) return;
      if (i.id === 'photos') add('photos', `נשמח לעוד תמונות: יש לנו ${c.photos}, ומומלץ לפחות ${c.minPhotos}. גם תמונות דהויות או מקופלות מתאימות.`);
      if (i.id === 'story') add('story', U.g(hero, 'ספרו לנו עוד קצת על החיים {שלו|שלה}: כמה משפטים על כל תקופה מספיקים. אפשר גם להעלות מסמך.'));
      if (i.id === 'cats') add('photos', 'שייכו את התמונות לנושאים, כדי שנדע איפה כל תמונה נכנסת בסרט.');
      if (i.id === 'style') add('other', 'בחרו את האווירה של הסרט (זה לוקח חצי דקה).');
    });
    c.gaps.slice(0, 3).forEach((g) => add(g.kind, g.text + (g.kind === 'photos' ? '. יש אולי תמונה אחת או שתיים?' : '. אפילו שני משפטים יעזרו.'), g.station));
    return out;
  };

  flow.pay = (o, cfg, res) => {
    const price = LM.pricing(o, cfg);
    const patch = {
      status: 'materials', paidAt: U.now(), deadline: flow.deadline(o, cfg),
      pricing: price,
      payment: { status: res.status || 'paid', amount: price.total, ref: res.ref, receipt: res.receipt || null, method: res.method, at: res.at },
      timeline: { ...ev('paid', res.status === 'pending' ? `ההזמנה נשלחה · ממתין לתשלום ${U.money(price.total)}` : `תשלום התקבל: ${U.money(price.total)}`, 'system'), ...ev('created', 'ההזמנה נפתחה בסטודיו', 'system') },
      outbox: cfgOn(cfg, 'notify') ? LM.notify.messages('paid', o, cfg) : {},
    };
    return patch;
  };

  // the client finished the build steps after paying: hand over, ask only for what is still missing
  flow.materialsDone = (o, cfg) => {
    const patch = flow.clientDone(o);
    patch.status = 'new'; patch.deadline = flow.deadline(o, cfg);
    if (cfgOn(cfg, 'autoRequests')) {
      const reqs = flow.autoRequests(o);
      if (Object.keys(reqs).length) {
        patch.requests = { ...(patch.requests || {}), ...reqs }; patch.status = 'materials';
        Object.assign(patch.timeline, ev('auto-request', `זוהו ${Object.keys(reqs).length} השלמות חסרות ונשלחה בקשה אוטומטית`, 'system'));
        if (cfgOn(cfg, 'notify')) patch.outbox = LM.notify.messages('materials', o, cfg);
      }
    }
    return patch;
  };

  flow.setStatus = (o, status, cfg, by = 'studio', note) => {
    const patch = { status, timeline: ev('status', `סטטוס עודכן: ${C.status[status].label}${note ? ' · ' + note : ''}`, by) };
    if (status === 'delivered') patch.deliveredAt = U.now();
    if (status === 'archived') patch.archivedAt = U.now();
    if (cfgOn(cfg, 'notify') && C.templates[status] && by === 'studio') patch.outbox = LM.notify.messages(status, o, cfg);
    return patch;
  };

  flow.request = (o, cfg, text, kind, station) => {
    const id = U.id('r');
    const patch = { requests: { [id]: { id, at: U.now(), kind, text, station: station || null, status: 'open' } }, timeline: ev('request', 'נשלחה בקשת השלמה: ' + text.slice(0, 60), 'studio') };
    if (!['review', 'revision', 'delivered', 'archived'].includes(o.status)) patch.status = 'materials';
    if (cfgOn(cfg, 'notify')) patch.outbox = LM.notify.messages('materials', o, cfg);
    return patch;
  };

  flow.reminder = (o, cfg) => ({ outbox: LM.notify.messages(o.status === 'draft' ? 'reminder' : 'reminder', o, cfg), timeline: ev('reminder', 'נשלחה תזכורת', 'studio'), lastReminderAt: U.now() });

  flow.answerRequest = (o, rid, reply) => ({ requests: { [rid]: { status: 'done', doneAt: U.now(), reply: reply || '' } }, timeline: ev('answer', 'הלקוח השלים בקשה' + (reply ? ': ' + reply.slice(0, 60) : ''), 'client'), clientUpdatedAt: U.now() });

  flow.clientDone = (o) => {
    const open = U.vals(o.requests).filter((r) => r.status === 'open');
    const patch = { materialsSubmittedAt: U.now(), timeline: ev('submitted', 'הלקוח סימן שסיים להעלות חומרים', 'client'), clientUpdatedAt: U.now() };
    if (open.length) { patch.requests = {}; open.forEach((r) => (patch.requests[r.id] = { status: 'done', doneAt: U.now() })); }
    if (o.status === 'materials') patch.status = 'new';
    return patch;
  };

  // the studio's videos: an upload stays with the studio until it is sent; a sent one is what the customer watches
  const sentOf = (o) => U.vals(o.delivery && o.delivery.versions).filter((v) => v.sent !== false);
  flow.sentVersions = sentOf;
  flow.addVersion = (o, file, note) => {
    const id = U.id('v');
    // a deleted version keeps its number used, so the next upload never repeats one the customer may have seen
    const n = U.vals(o.delivery && o.delivery.versions).reduce((a, v) => Math.max(a, +v.n || 0), +(o.delivery && o.delivery.lastN) || 0) + 1;
    return { delivery: { lastN: n, versions: { [id]: { id, n, at: U.now(), url: file.url, assetId: file.assetId || null, name: file.name || `גרסה ${n}`, note: note || '', sessionOnly: !!file.sessionOnly, sent: false } } }, timeline: ev('version-upload', `הועלתה גרסה ${n} (עוד לא נשלחה ללקוח)`, 'studio') };
  };
  flow.sendVersion = (o, cfg, vid) => {
    const v = o.delivery.versions[vid];
    const patch = { status: 'review', delivery: { current: vid, versions: { [vid]: { sent: true, sentAt: U.now() } } }, timeline: ev('version', `גרסה ${v.n} נשלחה ללקוח לצפייה`, 'studio') };
    if (cfgOn(cfg, 'notify')) { patch.outbox = LM.notify.messages('review', o, cfg); const mid = Object.keys(patch.outbox)[0]; if (mid) patch.delivery.versions[vid].msg = mid; }
    return patch;
  };
  // a version sent by mistake: it disappears for the customer too, and the update that announced it goes with it.
  // The newest other sent version (if any) becomes the one they watch; with none left, the order is back in production.
  flow.removeVersion = (o, vid) => {
    const v = o.delivery.versions[vid];
    const rest = sentOf(o).filter((x) => x.id !== vid).sort((a, b) => (+b.n || 0) - (+a.n || 0));
    const patch = { delivery: { versions: { [vid]: null } }, timeline: ev('version-removed', `גרסה ${v.n} נמחקה${v.sent !== false ? ' (גם אצל הלקוח)' : ''}`, 'studio') };
    if (o.delivery.current === vid) {
      patch.delivery.current = rest[0] ? rest[0].id : null;
      if (!rest[0] && ['review', 'revision'].includes(o.status)) patch.status = 'production';
    }
    if (v.msg && o.outbox && o.outbox[v.msg]) patch.outbox = { [v.msg]: null };
    return patch;
  };
  // the sample film in one step (for trying the flow)
  flow.deliver = (o, cfg, file, note) => {
    const add = flow.addVersion(o, file, note); const vid = Object.keys(add.delivery.versions)[0];
    const o2 = U.merge(o, add); const send = flow.sendVersion(o2, cfg, vid);
    return U.merge(add, send);
  };

  flow.approve = (o, cfg) => ({ status: 'delivered', deliveredAt: U.now(), delivery: { approvedAt: U.now() }, timeline: ev('approved', 'הלקוח אישר את הסרט', 'client'), outbox: LM.notify.messages('delivered', o, cfg) });

  // items: [{ time, text }], one revision round however many items it holds.
  // text and time stay on the entry for older screens: text joins the items, time is the first item's
  flow.revise = (o, items, time) => {
    if (typeof items === 'string') items = [{ time, text: items }];
    items = (items || []).map((x) => ({ time: String(x.time || '').slice(0, 12), text: String(x.text || '').trim().slice(0, 2000) })).filter((x) => x.text).slice(0, 20);
    const id = U.id('x'); const n = items.length;
    const text = n === 1 ? items[0].text : items.map((x, i) => `${i + 1}. ${x.time ? x.time + ' · ' : ''}${x.text}`).join('\n');
    return { status: 'revision', revisions: { [id]: { id, at: U.now(), text, time: (items[0] && items[0].time) || '', items, status: 'open', version: o.delivery && o.delivery.current } }, timeline: ev('revision', n > 1 ? `הלקוח ביקש ${n} תיקונים` : 'הלקוח ביקש תיקון: ' + text.slice(0, 60), 'client'), clientUpdatedAt: U.now() };
  };

  /* ---- the song for the film: the studio sends it to the personal area first, and the customer approves it or asks for a change ----
     Orders with a song: music "in the style of a song we love", or the paid original song. The server keeps song.* as the studio wrote it;
     the customer may only approve the version they hear (the server writes when) or ask for one change per version, SONG_NOTES in all. */
  const SONG_NOTES = 3;
  flow.SONG_NOTES = SONG_NOTES;
  flow.hasSong = (o) => !!(o && ((o.style && o.style.music === 'special') || (o.extras || []).includes('song')));
  flow.song = (o) => {
    const s = o && o.song && typeof o.song === 'object' ? o.song : {};
    const versions = U.sortBy(U.vals(s.versions).filter((v) => v && typeof v === 'object'), 'n', -1);
    const c0 = s.current && s.versions && s.versions[s.current]; const cur = c0 && c0.sent === true ? c0 : null;
    const notes = U.sortBy(U.vals(s.notes).filter((n) => n && typeof n === 'object'), 'at', -1);
    const open = cur && !s.approvedAt ? notes.find((n) => n.version === s.current) || null : null;
    const state = s.approvedAt ? 'approved' : open ? 'changes' : cur ? 'review' : 'waiting';
    return { s, versions, cur, notes, open, state, left: Math.max(0, SONG_NOTES - notes.length) };
  };
  flow.addSong = (o, file, note) => {
    const id = U.id('sv'); const s = (o && o.song) || {};
    const n = U.vals(s.versions).reduce((a, v) => Math.max(a, +(v && v.n) || 0), +s.lastN || 0) + 1;
    return { song: { lastN: n, versions: { [id]: { id, n, at: U.now(), url: file.url, assetId: file.assetId || null, name: file.name || `השיר, גרסה ${n}`, note: note || '', sessionOnly: !!file.sessionOnly, sent: false } } }, timeline: ev('song-upload', `הועלתה גרסה ${n} של השיר (עוד לא נשלחה ללקוח)`, 'studio') };
  };
  flow.sendSong = (o, cfg, vid) => {
    const v = o.song.versions[vid];
    const patch = { song: { current: vid, versions: { [vid]: { sent: true, sentAt: U.now() } } }, timeline: ev('song', `השיר (גרסה ${v.n}) נשלח ללקוח לשמיעה`, 'studio') };
    if (cfgOn(cfg, 'notify')) { patch.outbox = LM.notify.messages('song', o, cfg); const mid = Object.keys(patch.outbox)[0]; if (mid) patch.song.versions[vid].msg = mid; }
    return patch;
  };
  flow.removeSong = (o, vid) => {
    const v = o.song.versions[vid];
    const rest = U.vals(o.song.versions).filter((x) => x && x.id !== vid && x.sent === true).sort((a, b) => (+b.n || 0) - (+a.n || 0));
    const patch = { song: { versions: { [vid]: null } }, timeline: ev('song-removed', `גרסה ${v.n} של השיר נמחקה${v.sent === true ? ' (גם אצל הלקוח)' : ''}`, 'studio') };
    if (o.song.current === vid) patch.song.current = rest[0] ? rest[0].id : null;
    if (v.msg && o.outbox && o.outbox[v.msg]) patch.outbox = { [v.msg]: null };
    return patch;
  };
  flow.approveSong = (o) => ({ song: { approvedAt: U.now() }, timeline: ev('song-approved', 'הלקוח אישר את השיר', 'client'), clientUpdatedAt: U.now() });
  flow.songNote = (o, text) => {
    const id = U.id('sn'); const t = String(text || '').trim().slice(0, 2000);
    return { song: { notes: { [id]: { id, at: U.now(), text: t, version: o.song.current } } }, timeline: ev('song-changes', 'הלקוח ביקש שינוי בשיר: ' + t.slice(0, 60), 'client'), clientUpdatedAt: U.now() };
  };

  // the song brief, turned into what Suno takes: a style line (genre, era, tempo, instruments, voice, mood, arc) and a lyrics plan with section tags
  flow.songBrief = (o) => {
    const st = (o && o.style) || {}; const B = C.songBrief;
    const pick = (k) => (B[k].opts.find((x) => x[0] === st[k]) || null);
    const picks = (k) => (Array.isArray(st[k]) ? B[k].opts.filter((x) => st[k].includes(x[0])) : []);
    const txt = (k) => String(st[k] || '').trim();
    const v = pick('songVoice'); const inst = !!(v && v[0] === 'none');
    const g = pick('songGenre'), l = inst ? null : pick('songLang'), t = pick('songTempo'), m = pick('songMood'), era = pick('songEra'), vc = inst ? null : pick('songVocal'), en = pick('songEnergy'), pl = pick('songPlace'); const ins = picks('songInstr');
    const lines = [];
    if (st.music === 'special' && st.song) lines.push(['השראה (לא השיר עצמו)', st.song]);
    for (const [k, x] of [['songGenre', g], ['songVoice', v], ['songMood', m], ['songLang', l], ['songTempo', t], ['songEra', era], ['songVocal', vc], ['songEnergy', en], ['songPlace', pl]]) if (x) lines.push([B[k].label, x[1]]);
    if (ins.length) lines.push(['כלים בולטים', ins.map((x) => x[1]).join(', ')]);
    const T = inst ? {} : { words: txt('songBrief'), forWho: txt('songFor'), stories: txt('songStories'), hook: txt('songHook'), names: txt('songNames'), avoid: txt('songAvoid') };
    for (const [k, lab] of [['forWho', 'מי שר למי'], ['words', 'שמות ומילים להכניס'], ['stories', 'רגעים לבתים'], ['hook', 'משפט לפזמון'], ['names', 'הגייה של שמות'], ['avoid', 'מה לא להכניס']]) if (T[k]) lines.push([lab, T[k]]);
    // voice: "warm male vocals"; Suno takes 4-7 descriptors, so keep the order genre, era, tempo, instruments, voice, mood, arc
    const voice = v ? (vc && !inst ? vc[2] + ' ' + v[2] : v[2]) : (vc ? vc[2] + ' vocals' : '');
    const style = [g && g[2], era && era[2], t && t[2], ins.length ? ins.map((x) => x[2]).join(', ') : '', voice, m && m[2], en && en[2], l && l[2] === 'Hebrew' ? 'Hebrew lyrics' : l && l[2] === 'English' ? 'English lyrics' : ''].filter(Boolean).join(', ');
    const hero = (o && o.hero && (o.hero.nickname || o.hero.name)) || '';
    let lyrics = '';
    if (!inst) {
      const story = T.stories ? T.stories.split(/\n+|;/).map((x) => x.trim()).filter(Boolean) : [];
      const hook = T.hook || '(משפט קצר שחוזר, עם השם ' + (hero || 'של הגיבור') + ')';
      const out = [`שיר ${C.isTribute(o) ? 'לזכר' : 'על'} ${hero}`.trim() + (T.forWho ? ' · ' + T.forWho : '') + (m ? ' · אווירה: ' + m[1] : '')];
      if (T.words) out.push('להכניס: ' + T.words);
      if (T.names) out.push('הגייה: ' + T.names + ' (לכתוב את השמות במילים כמו שהם נשמעים, עם ניקוד אם צריך)');
      if (T.avoid) out.push('לא להכניס: ' + T.avoid);
      out.push('', '[Intro]', `[Verse 1]\n${story[0] || C.tpl(o, '{מי הוא|מי היא|מי הם}, איפה הכול התחיל')}`, '[Pre-Chorus]', `[Chorus]\n${hook}`, `[Verse 2]\n${story[1] || 'רגע או זיכרון משותף'}`, `[Chorus]\n${hook}`, `[Bridge]\n${story[2] || (C.isTribute(o) ? C.tpl(o, 'מה נשאר {ממנו|ממנה|מהם} איתנו') : 'מה אנחנו מאחלים מכאן והלאה')}`, `[Final Chorus]\n${hook}`, '[Outro]', '[End]');
      lyrics = out.join('\n');
    }
    const exclude = inst ? 'vocals' : '';
    const gender = inst ? '' : v ? ({ male: 'Male', female: 'Female' })[v[0]] || '' : '';
    return { lines, style, lyrics, exclude, gender, instrumental: inst, empty: !lines.length };
  };

  flow.ev = ev;
  LM.flow = flow;
})();
