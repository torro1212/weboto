// QA against the Cloudflare server (worker + D1), e.g. `wrangler dev` on :8787.
// A customer orders and pays on one device, logs in on a second device, and the studio (an admin phone) works the order.
// (wrangler dev on a port other than 8787: open it as http://lm.localhost:<port>/ so the page uses the server, see LM.data.init)
// Usage: node tools/qa-cf.js <baseUrl> <fixturesDir> <adminPhone> [d1PersistDir]
// With d1PersistDir (the --persist-to of a `wrangler dev --local --test-scheduled` server) it also tests the retention job:
// backdated orders are written straight into the local D1, /__scheduled runs the job, and the rows are checked.
const { chromium } = require('playwright');
const path = require('path');
const [, , BASE = 'http://localhost:8787/', FIX, ADMIN = '0549999999', PERSIST] = process.argv;
const fs = require('fs'); const os = require('os'); const { execFileSync } = require('child_process');
const WR = path.join(__dirname, '..', 'node_modules', '.bin', 'wrangler');
const d1 = (sql) => { const fn = path.join(os.tmpdir(), 'lm-qa-' + process.pid + '.sql'); fs.writeFileSync(fn, sql); try { const out = execFileSync(WR, ['d1', 'execute', 'lifemovie', '--local', '--persist-to', PERSIST, '--file', fn, '--json'], { cwd: path.join(__dirname, '..'), encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); return JSON.parse(out.slice(out.indexOf('['))).flatMap((r) => r.results || []); } finally { fs.unlinkSync(fn); } };
const results = []; const errors = [];
const ok = (name, cond, extra = '') => { results.push(!!cond); console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra ? ' — ' + extra : '')); };
const f = (n) => path.join(FIX, n);
const PHONE = '05' + String(Math.floor(10000000 + Math.random() * 89999999));

(async () => {
  const b = await chromium.launch();
  const dev = async () => {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 } }); const p = await ctx.newPage();
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
    p.on('dialog', (d) => { errors.push('dialog ' + d.message()); d.dismiss(); });
    return p;
  };
  const txt = (p) => p.evaluate(() => document.body.innerText);
  const code = async (p) => { await p.waitForSelector('#otpCode', { timeout: 6000 }); return p.evaluate(() => LM.auth.last && LM.auth.last.code); };

  // ---------- device 1: order and pay ----------
  const A = await dev(); let oid = '';
  try {
  await A.goto(BASE + '#start'); await A.waitForTimeout(1200);
  ok('runs on the Cloudflare server', await A.evaluate(() => LM.data.backend === 'cf' && /^a-/.test(LM.data.uid)));
  ok('visitor is not studio', await A.evaluate(() => !LM.data.isStudio) && !(await A.$('a[href="#studio"]')));
  await A.click('[data-pk="classic"]'); await A.click('[data-next]'); await A.waitForFunction(() => location.hash.startsWith('#draft-'), null, { timeout: 15000 }).catch(() => {});
  ok('draft saved on the server', (await A.evaluate(() => location.hash)).startsWith('#draft-'));
  oid = (await A.evaluate(() => location.hash)).slice(7);
  await A.fill('#cName', 'בדיקת מערכת'); await A.fill('#cPhone', PHONE); await A.check('[data-bind="contact.consent"]');
  await A.click('[data-next]');
  const c1 = await code(A);
  ok('code made by the server and shown (sending not connected yet)', /^\d{6}$/.test(c1 || '') && (await txt(A)).includes('הקוד'));
  await A.fill('#otpCode', '000000'); await A.click('[data-next]'); await A.waitForTimeout(800);
  ok('wrong code rejected', (await txt(A)).includes('הקוד לא נכון'));
  await A.fill('#otpCode', c1); await A.click('[data-next]'); await A.waitForFunction(() => document.body.innerText.includes('שלב 2 מתוך 4'), null, { timeout: 15000 }).catch(() => {});
  ok('right code → the story (step 2 of 4)', (await txt(A)).includes('שלב 2 מתוך 4') && !(await txt(A)).includes('סך הכול לתשלום'));
  ok('account id after code', await A.evaluate(() => /^u-/.test(LM.data.uid)));
  const openBlk = async (id) => { if ((await A.getAttribute(`[data-blk="${id}"]`, 'aria-expanded')) !== 'true') { await A.click(`[data-blk="${id}"]`); await A.waitForTimeout(200); } };
  await openBlk('event'); await A.click('[data-ev="birthday"]'); await A.waitForTimeout(200);
  await openBlk('hero'); await A.click('[data-gender="p"]'); await A.waitForTimeout(200);
  await A.fill('#p1Name', 'גיבור בדיקה'); await A.dispatchEvent('#p1Name', 'change'); await A.fill('#p2Name', 'גיבורת בדיקה'); await A.dispatchEvent('#p2Name', 'change'); await A.waitForTimeout(1200);
  { const [fc] = await Promise.all([A.waitForEvent('filechooser', { timeout: 8000 }), A.click('[data-hpfor="0"]')]); await fc.setFiles(f('portrait-before.jpg')); }
  await A.waitForSelector('[data-hpfor="0"].has img', { timeout: 15000 }).catch(() => {});
  await openBlk('tale'); await A.click('[data-mode="doc"]');
  await A.setInputFiles('#docIn', { name: 'story.txt', mimeType: 'text/plain', buffer: Buffer.from('הסיפור של גיבור הבדיקה, מסמך פרטי.') }); await A.waitForTimeout(1500);
  await A.click('[data-next]'); await A.waitForFunction(() => document.body.innerText.includes('שלב 3 מתוך 4'), null, { timeout: 15000 }).catch(() => {});
  ok('story saved → photos (step 3 of 4)', (await txt(A)).includes('שלב 3 מתוך 4'));
  await A.click('[data-next]'); await A.waitForFunction(() => document.body.innerText.includes('סך הכול לתשלום'), null, { timeout: 15000 }).catch(() => {});
  ok('payment is the last step (4 of 4)', (await txt(A)).includes('סך הכול לתשלום') && (await txt(A)).includes('שלב 4 מתוך 4'));
  const pre = await A.evaluate(async (id) => (await LM.data.db.doc(`clients/${LM.data.uid}/orders/${id}`).get()).data(), oid);
  ok('server doc before payment: draft, verified, story kept', pre && pre.status === 'draft' && !pre.payment && pre.contact.verified && pre.hero.people[0].name === 'גיבור בדיקה' && pre.event.type === 'birthday' && /^\/f\/[\w-]+$/.test(pre.hero.people[0].photo && pre.hero.people[0].photo.url || '') && /מסמך פרטי/.test(pre.story.doc && pre.story.doc.text || ''), JSON.stringify([pre && pre.status, pre && pre.hero, pre && pre.story && pre.story.doc]));
  await A.reload(); await A.waitForFunction(() => document.body.innerText.includes('סך הכול לתשלום'), null, { timeout: 15000 }).catch(() => {});
  ok('after reload: still logged in, draft resumes at payment', (await txt(A)).includes('סך הכול לתשלום') && (await A.evaluate(() => !!LM.auth.session())));
  await A.click('[data-paybar]');
  await A.waitForSelector('.modal', { timeout: 8000 }).catch(() => {});
  ok('payment recorded by the server', ((await A.textContent('.modal').catch(() => '')) || '').includes('התשלום התקבל'));
  await A.click('.modal [data-close]').catch(() => {}); await A.waitForTimeout(600);
  const srv = await A.evaluate(async (id) => (await LM.data.db.doc(`clients/${LM.data.uid}/orders/${id}`).get()).data(), oid);
  ok('server doc: paid + verified + materials', srv && srv.payment && srv.payment.status === 'paid' && srv.contact.verified && ['new', 'materials'].includes(srv.status), JSON.stringify([srv && srv.status, srv && srv.payment && srv.payment.ref]));
  // customer cannot forge payment
  const forged = await A.evaluate(async (id) => { await LM.data.db.doc(`clients/${LM.data.uid}/orders/${id}`).update({ payment: { status: 'refunded' }, status: 'delivered' }); return (await LM.data.db.doc(`clients/${LM.data.uid}/orders/${id}`).get()).data(); }, oid);
  ok('customer cannot change payment or jump status', forged.payment.status === 'paid' && forged.status === srv.status);
  // build steps + a photo
  await A.goto(BASE + `#edit-${oid}-2`); await A.waitForTimeout(1500);
  await A.setInputFiles('#phIn', [f('portrait-before.jpg'), f('party-before.jpg')]);
  await A.waitForFunction(() => document.querySelectorAll('.ph[data-ph] img').length >= 2, null, { timeout: 20000 }).catch(() => {});
  ok('photos upload to the server', (await A.$$('.ph[data-ph] img')).length >= 2);
  await A.waitForFunction(() => [...document.querySelectorAll('.ph[data-ph] img')].every((i) => i.complete && i.naturalWidth > 0), null, { timeout: 10000 }).catch(() => {}); // files load from /f/<id> after the upload finishes
  const imgOk = await A.$$eval('.ph[data-ph] img', (is) => is.every((i) => i.complete && i.naturalWidth > 0));
  ok('photos display', imgOk);

  // ---------- device 2: same customer logs in ----------
  const B = await dev();
  await B.goto(BASE + '#my'); await B.waitForTimeout(1500);
  ok('personal area asks for login', !!(await B.$('#lgTo')));
  await B.fill('#lgTo', PHONE); await B.click('[data-lsend]');
  await B.fill('#otpCode', await code(B)); await B.waitForTimeout(2500);
  ok('second device sees the order', (await txt(B)).includes('בדיקת מערכת') || (await B.$$('a[href^="#track-"]')).length > 0);
  await B.goto(BASE + '#track-' + oid); await B.waitForTimeout(1500);
  ok('second device sees the photos', (await txt(B)).includes('2') && !(await txt(B)).includes('לא שייכת'));

  } catch (e) { ok('customer flow ran to the end', false, e.message.split('\n')[0]); }

  // ---------- device 3: a stranger and the studio ----------
  const C = await dev();
  await C.goto(BASE + '#studio'); await C.waitForTimeout(1500);
  ok('studio asks for login', !!(await C.$('#lgTo')));
  const peek = await C.evaluate(async () => { try { await LM.data.db.call('GET', 'orders'); return 'open'; } catch (e) { return e.code; } });
  ok('studio data closed to visitors', peek === 'forbidden');
  await C.fill('#lgTo', ADMIN); await C.click('[data-lsend]');
  await C.fill('#otpCode', await code(C)); await C.waitForTimeout(3500);
  ok('admin login opens the studio', await C.evaluate(() => LM.data.isStudio) && (await C.evaluate(() => location.hash)).startsWith('#studio'));
  await C.goto(BASE + '#studio-order-' + oid); await C.waitForTimeout(2500);
  ok('studio sees the paid order', (await txt(C)).includes('בדיקת מערכת'));
  await C.evaluate(async (id) => { const o = LM.state.all.find((x) => x.id === id); await LM.data.patch(o.clientId, id, { status: 'production' }); }, oid);
  await A.waitForTimeout(5500);
  const st = await A.evaluate((id) => (LM.state.mine.find((x) => x.id === id) || {}).status, oid);
  ok('customer sees the studio change (sync)', st === 'production', st);


  // ---------- retention: the daily job (needs the local D1 dir) ----------
  if (PERSIST) {
    const DAY = 86400000, T = Date.now(); const u = 'u-qaret' + Math.random().toString(36).slice(2, 8);
    const q = (v) => "'" + String(v).replace(/'/g, "''") + "'";
    const ret = (() => { const r = d1("SELECT data FROM docs WHERE path='config/main'")[0]; const n = r && parseInt(JSON.parse(r.data).retentionDays, 10); return n > 0 ? n : 60; })();
    const iso = (d) => new Date(T - d * DAY).toISOString();
    const img = (id) => `clients/${u}/img/${id}`;
    const order = (id, o, ageDays) => ({ path: `clients/${u}/orders/${id}`, updated: T - ageDays * DAY, data: { id, clientId: u, code: 'LM-QA' + id.slice(-3), pkg: 'classic', createdAt: iso(ageDays + 5), updatedAt: iso(ageDays), hero: { name: 'גיבור בדיקה', about: 'טקסט אישי', photo: { url: 'lmdb:' + img(id + 'h') } }, contact: { name: 'בדיקה', phone: '0500000000' }, story: { mode: 'free', free: 'סיפור פרטי', stations: { a: 'תחנה' }, doc: null }, photos: { p1: { id: 'p1', url: 'lmdb:' + img(id + 'p') } }, voice: { v1: { url: 'lmdb:' + img(id + 'v') } }, greetings: { g1: { url: 'lmdb:' + img(id + 'g') } }, timeline: {}, ...o } });
    const paid = { payment: { status: 'paid', amount: 1290, ref: 'LM-QA' }, paidAt: iso(90), pricing: { total: 1290 } };
    const film = { delivery: { current: 'v1', versions: { v1: { id: 'v1', url: 'https://example.com/film.mp4' } } } };
    const O = {
      oldDraft: order('ord-qa-d1', { status: 'draft' }, 31),
      newDraft: order('ord-qa-d2', { status: 'draft' }, 3),
      oldDone: order('ord-qa-v1', { status: 'delivered', deliveredAt: iso(ret + 1), ...paid, ...film }, ret + 1),
      newDone: order('ord-qa-v2', { status: 'archived', deliveredAt: iso(ret - 5), ...paid, ...film }, ret - 5),
      trib: order('ord-qa-t1', { status: 'delivered', event: { type: 'tribute' }, deliveredAt: iso(ret + 1), ...paid }, ret + 1),
      tribOffered: order('ord-qa-t2', { status: 'delivered', event: { type: 'tribute' }, familyOfferedAt: iso(10), deliveredAt: iso(ret + 1), ...paid }, ret + 1),
      tribLate: order('ord-qa-t3', { status: 'delivered', event: { type: 'tribute' }, deliveredAt: iso(ret + 15), ...paid }, ret + 15),
    };
    const rows = [];
    for (const o of Object.values(O)) {
      rows.push([o.path, `clients/${u}/orders`, o.data, o.updated]);
      for (const k of ['h', 'p', 'v', 'g']) rows.push([img(o.data.id + k), `clients/${u}/img`, { data: 'data:image/jpeg;base64,AAAA' }, T - 40 * DAY]);
      rows.push(['studio/' + o.data.id, 'studio', { notes: 'פנימי', script: { scenes: [] } }, o.updated]);
    }
    rows.push([img('orphanOld'), `clients/${u}/img`, { data: 'data:image/jpeg;base64,AAAA' }, T - 40 * DAY]);
    rows.push([img('orphanNew'), `clients/${u}/img`, { data: 'data:image/jpeg;base64,AAAA' }, T - 2 * DAY]);
    rows.push([`clients/${u}`, 'clients', { id: u }, T]);
    d1(rows.map(([p, par, d, up]) => `INSERT OR REPLACE INTO docs(path,parent,data,updated) VALUES(${q(p)},${q(par)},${q(JSON.stringify(d))},${up});`).join('\n'));
    const have = () => new Set(d1(`SELECT path FROM docs WHERE path LIKE ${q('clients/' + u + '%')} OR path LIKE 'studio/ord-qa-%'`).map((r) => r.path));
    const get = (o) => { const r = d1(`SELECT data FROM docs WHERE path=${q(o.path)}`)[0]; return r && JSON.parse(r.data); };
    const files = (o) => ['h', 'p', 'v', 'g'].map((k) => img(o.data.id + k));
    // wrangler dev --test-scheduled: the local explorer route (newer wrangler) or /__scheduled (older)
    const LOCAL = BASE.replace(/\/\/[^/:]+\.localhost/, '//localhost');
    const run = async () => {
      let r = await fetch(LOCAL + 'cdn-cgi/local/explorer/api/local/scheduled?worker=lifemovie', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ cron: '17 3 * * *' }) }).catch(() => null);
      let good = r && r.ok && ((await r.json().catch(() => ({}))).result || {}).outcome === 'ok';
      if (!good) { r = await fetch(LOCAL + '__scheduled?cron=' + encodeURIComponent('17 3 * * *')); good = r.ok && /ran/i.test(await r.text()); }
      await new Promise((z) => setTimeout(z, 800)); return good;
    };
    // the order made through the real flow above: hero photo, uploaded photos, a story doc; the studio delivers it
    let real = null;
    if (oid) {
      await C.evaluate(async (id) => { const o = LM.state.all.find((x) => x.id === id); await LM.data.patch(o.clientId, id, { status: 'delivered', deliveredAt: new Date().toISOString() }); }, oid);
      const r = d1(`SELECT path, data FROM docs WHERE path LIKE ${q('clients/%/orders/' + oid)}`)[0];
      if (r) {
        const refs = [...new Set((r.data.match(/"\/f\/[\w-]+"/g) || []).map((x) => x.slice(4, -1)))]; // photos and documents live in R2 as /f/<id>
        d1(`UPDATE docs SET data=json_set(data,'$.deliveredAt',${q(iso(ret + 1))}) WHERE path=${q(r.path)};`);
        real = { path: r.path, refs, have: d1(`SELECT id FROM files WHERE done=1 AND id IN (${refs.map(q).join(',') || "''"})`).length };
      }
    }
    ok('real order: hero photo + photos stored as files before the job', real && real.refs.length >= 3 && real.have === real.refs.length, real && JSON.stringify([real.refs.length, real.have]));
    ok('scheduled job runs (/__scheduled)', await run());
    if (real) {
      const after = d1(`SELECT data FROM docs WHERE path=${q(real.path)}`)[0]; const ad = after && JSON.parse(after.data);
      const left = d1(`SELECT id FROM files WHERE id IN (${real.refs.map(q).join(',') || "''"})`).length;
      ok('real order: every file deleted, no file reference left, doc and story cleared', ad && ad.materialsDeletedAt && left === 0 && !/lmdb:|"\/f\//.test(after.data) && !ad.story.doc && !/מסמך פרטי/.test(after.data) && ad.payment.status === 'paid', JSON.stringify([left, ad && ad.materialsDeletedAt]));
    }
    let H = have();
    ok('old unpaid draft deleted with its files and studio doc', !H.has(O.oldDraft.path) && files(O.oldDraft).every((f) => !H.has(f)) && !H.has('studio/ord-qa-d1'));
    ok('fresh draft and its files untouched', H.has(O.newDraft.path) && files(O.newDraft).every((f) => H.has(f)));
    const v1 = get(O.oldDone);
    ok('delivered: files and studio doc deleted', files(O.oldDone).every((f) => !H.has(f)) && !H.has('studio/ord-qa-v1'));
    ok('delivered: story, photos, voice, greetings, hero texts cleared', v1 && !v1.story.free && !Object.keys(v1.story.stations).length && !Object.keys(v1.photos).length && !Object.keys(v1.voice).length && !Object.keys(v1.greetings).length && !v1.hero.about && !v1.hero.photo && !JSON.stringify(v1).includes('lmdb:'));
    ok('delivered: film link removed', v1 && v1.delivery.versions.v1.url === '' && v1.delivery.versions.v1.expired && v1.delivery.filmExpiredAt);
    ok('delivered: record kept for accounting', v1 && v1.code && v1.pkg === 'classic' && v1.payment.amount === 1290 && v1.paidAt && v1.deliveredAt && v1.createdAt && v1.status === 'delivered' && v1.materialsDeletedAt);
    ok('delivered: one timeline event', v1 && Object.values(v1.timeline).filter((e) => e.type === 'purge').length === 1);
    ok('delivered inside the period: untouched', H.has('studio/ord-qa-v2') && files(O.newDone).every((f) => H.has(f)) && !get(O.newDone).materialsDeletedAt);
    ok('tribute without the family marker: not purged yet', !get(O.trib).materialsDeletedAt && files(O.trib).every((f) => H.has(f)));
    ok('tribute offered to the family: still 14 days more, as the terms promise', !get(O.tribOffered).materialsDeletedAt && files(O.tribOffered).every((f) => H.has(f)));
    ok('tribute 14 days past the period: purged', !!get(O.tribLate).materialsDeletedAt && files(O.tribLate).every((f) => !H.has(f)));
    ok('orphan files: old deleted, recent kept', !H.has(img('orphanOld')) && H.has(img('orphanNew')));
    const snap = JSON.stringify(get(O.oldDone));
    await run(); H = have();
    ok('second run changes nothing (idempotent)', JSON.stringify(get(O.oldDone)) === snap && H.has(O.newDraft.path) && H.has(O.trib.path));
    // the studio's button uses the same deletion; customers may not call it
    const cust = await A.evaluate(async (p) => { try { await LM.data.db.call('POST', 'purge', p); return 'open'; } catch (e) { return e.code; } }, { client: u, order: 'ord-qa-v2' });
    ok('purge endpoint closed to customers', cust === 'forbidden', cust);
    const adm = await C.evaluate(async (p) => { try { return (await LM.data.db.call('POST', 'purge', p)).ok; } catch (e) { return e.code; } }, { client: u, order: 'ord-qa-v2' });
    H = have(); const v2 = get(O.newDone);
    ok('studio purge deletes the same set', adm === true && files(O.newDone).every((f) => !H.has(f)) && !H.has('studio/ord-qa-v2') && v2.materialsDeletedAt && !v2.story.free && v2.payment.amount === 1290);
    d1(`DELETE FROM docs WHERE path LIKE ${q('clients/' + u + '%')} OR path LIKE 'studio/ord-qa-%'`);
  }

  ok('no JS errors', errors.length === 0, errors.slice(0, 4).join(' | '));
  console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
  await b.close();
  process.exit(results.every(Boolean) ? 0 : 1);
})();
