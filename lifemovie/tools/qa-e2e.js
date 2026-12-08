// End-to-end QA: a customer orders on one tab, the studio works the order on another tab,
// both share the same data store. Usage: node tools/qa-e2e.js <baseUrl> <fixturesDir> <shotsDir>
const { chromium } = require('playwright');
const path = require('path');
const [, , BASE = 'http://localhost:8765/index.html', FIX, SHOTS] = process.argv;
const results = []; const errors = [];
const ok = (name, cond, extra = '') => { results.push({ name, pass: !!cond, extra }); console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra ? ' — ' + extra : '')); };
const f = (n) => path.join(FIX, n);

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true });
  const A = await ctx.newPage(); const B = await ctx.newPage();
  for (const p of [A, B]) { p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); p.on('dialog', (d) => { errors.push('native dialog: ' + d.message()); d.dismiss(); }); }
  const shot = async (p, n) => SHOTS && p.screenshot({ path: path.join(SHOTS, n + '.png') });
  const next = async () => { await A.click('[data-next]'); await A.waitForTimeout(250); };
  const txt = async (p) => p.evaluate(() => document.body.innerText);

  // fresh store
  await A.goto(BASE + '#home'); await A.evaluate(() => { localStorage.clear(); }); await A.reload(); await A.waitForTimeout(500); await B.goto(BASE + '#studio'); await B.waitForTimeout(300);
  ok('landing renders hero', !!(await A.$('.title-img img[alt*="כשהחיים"]')));
  // every button/link on landing does something
  ok('hero trailer is muted video with poster', await A.$eval('.screen video.trailer', (v) => v.muted && !!v.poster));
  await A.click('.screen[data-play]'); await A.waitForTimeout(1200);
  ok('hero tap plays film in place (no popup)', !(await A.$('.modal')) && await A.$eval('.screen video', (v) => !!v.dataset.full && !v.muted && /yossi-(720|1080)/.test(v.currentSrc)));
  const dur = await A.$eval('.screen video', (v) => new Promise((r) => { if (v.readyState >= 1) r(v.duration); else v.onloadedmetadata = () => r(v.duration); setTimeout(() => r(-1), 4000); }));
  ok('sample film loads', dur > 150, 'duration ' + dur);
  ok('only one video playing', (await A.$$eval('video', (vs) => vs.filter((v) => !v.paused).length)) === 1);
  await A.goto(BASE + '#home'); await A.waitForTimeout(400);
  ok('films row: Yossi + Daphna + Maya', (await A.$$('.film')).length === 3);
  await A.click('.film[data-film="daphna"] .th'); await A.waitForTimeout(1500);
  const dd = await A.$eval('.film[data-film="daphna"] video', (v) => new Promise((r) => { if (v.readyState >= 1) r([v.duration, v.currentSrc]); else v.onloadedmetadata = () => r([v.duration, v.currentSrc]); setTimeout(() => r([-1, v.currentSrc]), 4000); }));
  ok('Daphna film plays in place (no popup)', !(await A.$('.modal')) && /daphna-(720|1080)/.test(dd[1]) && dd[0] > 200, 'dur ' + dd[0]);
  ok('no demo/fiction labels on landing', !/דמו|בדיוני|פיקטיבי|הדגמה/.test(await txt(A)));
  await A.$eval('.film[data-film="daphna"] video', (v) => v.pause());
  ok('hero title image loaded', await A.$eval('.title-img img', (i) => i.complete && i.naturalWidth > 0));
  ok('no Moshe/Rachel story, no stations link', !/משה|רחל/.test(await txt(A)) && !(await A.$('.compare')) && !(await A.$('a[href="#yossi"]')));

  // ---------- wizard ----------
  await A.click('.hero a[href="#start"]'); await A.waitForTimeout(400);
  ok('wizard starts at package (no event before payment)', !!(await A.$('[data-pk]')) && !(await A.$('[data-ev]')));
  await next();
  ok('validation: package required', (await txt(A)).includes('בחרו חבילה'));
  ok('package step has no add-ons', !(await A.$('[data-extra]')));
  await A.click('[data-pk="classic"]'); await A.waitForTimeout(100);
  ok('package selected', (await A.getAttribute('[data-pk="classic"]', 'aria-pressed')) === 'true');
  await next();
  ok('draft created & URL becomes resumable', (await A.evaluate(() => location.hash)).startsWith('#draft-'));
  ok('only 3 steps before payment', (await txt(A)).includes('שלב 2 מתוך 3'));
  ok('contact step has no event date', !(await A.$('#cDate')));
  // contact
  await A.fill('#cName', 'מאיה שמעוני'); await A.fill('#cPhone', '1234'); await next();
  ok('validation: phone + consent', (await txt(A)).includes('מספר נייד ישראלי') && (await txt(A)).includes('נדרש אישור'));
  await A.fill('#cPhone', '052-1234567'); await A.fill('#cMail', 'maya@example.com'); await A.click('[data-chan="both"]'); await A.check('[data-bind="contact.consent"]');
  await next();
  await A.waitForSelector('#otpCode', { timeout: 4000 }).catch(() => {});
  ok('login: code step after details', !!(await A.$('#otpCode')) && (await txt(A)).includes('0521234567'));
  await A.fill('#otpCode', '000000'); await A.waitForTimeout(600);
  ok('login: wrong code rejected', (await txt(A)).includes('הקוד לא נכון'));
  await A.fill('#otpCode', await A.evaluate(() => LM.auth.last.code)); await A.waitForTimeout(900);
  ok('login: right code goes on to payment', (await txt(A)).includes('סך הכול לתשלום'));
  ok('payment step shows total', (await txt(A)).includes('1,390'));
  await A.reload(); await A.waitForTimeout(800);
  ok('reload resumes draft at payment', (await txt(A)).includes('סך הכול לתשלום') && (await txt(A)).includes('מאיה שמעוני'));
  ok('hero/story/photos not reachable before payment', !(await A.$('[data-go="3"]')) && !(await A.$('[data-go="6"]')));
  await shot(A, 'qa-summary');
  await A.click('[data-paybar]');
  await A.waitForSelector('.modal', { timeout: 6000 });
  ok('payment success modal', (await A.textContent('.modal')).includes('התשלום התקבל'));
  await A.click('.modal [data-close]'); await A.waitForTimeout(500);
  const oid = ((await A.evaluate(() => location.hash)).match(/^#edit-(.+)-3$/) || [])[1];
  ok('after payment: build steps open at the event', !!oid && !!(await A.$('[data-ev]')), oid);
  ok('build steps: 5 steps', (await txt(A)).includes('שלב 1 מתוך 5'));
  await next();
  ok('validation: event required', (await txt(A)).includes('בחרו סוג אירוע'));
  await A.click('[data-ev="other"]'); await next();
  ok('validation: custom event text required', (await txt(A)).includes('כתבו במילה או שתיים'));
  await A.click('[data-ev="birthday"]');
  const d = new Date(); d.setDate(d.getDate() + 30); const ds = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  await A.fill('#evDate', ds); await A.dispatchEvent('#evDate', 'change'); await A.waitForTimeout(150);
  await A.fill('#evVenue', 'בחצר של רותי');
  await next();
  await next();
  ok('validation: hero name required', (await txt(A)).includes('נשמח לדעת את שם'));
  ok('no relation question', !(await A.$('#hRel')));
  await A.fill('#hName', 'יוסף לוי'); await A.click('[data-gender="f"]');
  ok('הוא→היא: separate empty name', (await A.inputValue('#hName')) === '');
  await A.click('[data-gender="p"]');
  ok('הם: two separate name fields', !!(await A.$('#p1Name')) && !!(await A.$('#p2Name')) && !(await A.$('#hName')));
  await A.click('[data-gender="m"]');
  ok('הוא keeps its own name', (await A.inputValue('#hName')) === 'יוסף לוי');
  await A.click('[data-gender="p"]'); await next();
  ok('הם: both names required', (await A.$$('.hero-person .err-msg')).length === 2);
  await A.fill('#p1Name', 'יוסף לוי'); await A.fill('#p2Name', 'רות לוי');
  ok('הם: relationship text box', (await A.getAttribute('#hBond', 'type')) !== 'select' && (await A.$eval('#hBond', (e) => e.tagName)) === 'INPUT');
  await A.fill('#hBond', 'זוג נשוי 50 שנה');
  { const [fc] = await Promise.all([A.waitForEvent('filechooser'), A.click('[data-hpfor="1"]')]); await fc.setFiles(f('portrait-before.jpg')); }
  await A.waitForSelector('[data-hpfor="1"].has img', { timeout: 8000 }).catch(() => {});
  ok('הם: photo per hero', !!(await A.$('[data-hpfor="1"].has img')) && !(await A.$('[data-hpfor="0"].has')));
  await A.click('[data-gender="f"]'); await A.click('[data-gender="p"]');
  ok('הם: names kept after switching', (await A.inputValue('#p2Name')) === 'רות לוי');
  await A.click('[data-addhero]'); await A.waitForTimeout(150);
  ok('הם: can add a third hero', !!(await A.$('#p3Name')));
  await A.click('[data-rmhero="2"]'); await A.waitForTimeout(150);
  ok('הם: third hero removable, first two stay', !(await A.$('#p3Name')) && (await A.inputValue('#p2Name')) === 'רות לוי');
  await A.click('[data-gender="f"]');
  await A.fill('#hName', 'רות שמעוני'); await A.fill('#hNick', 'סבתא רותי'); await A.fill('#hYear', '1948');
  for (const t of ['חם', 'מצחיק', 'נדיב', 'סקרן']) await A.click(`[data-trait="${t}"]`);
  await A.click('[data-trait="שקט"]'); await A.waitForTimeout(200);
  ok('traits capped at 4', (await A.$$('[data-trait][aria-pressed="true"]')).length === 4);
  await next();
  await A.click('[data-open="childhood"]');
  ok('story questions are gendered (female)', (await txt(A)).includes('נולדה'));
  await A.fill('[data-station="childhood"]', 'רותי נולדה בחיפה ב־1948, בבית קטן ליד הים. היא הייתה הילדה שתמיד הביאה הביתה חתולים.');
  const q1 = await A.textContent('.qbox span.grow'); await A.click('[data-nextq="childhood"]'); const q2 = await A.textContent('.qbox span.grow');
  ok('"another question" rotates guiding question', q1 !== q2);
  await A.click('[data-open="love"]');
  await A.fill('[data-station="love"]', 'היא הכירה את סבא שמואל בריקודי עם בטכניון ב־1968. הוא דרך לה על הרגל שלוש פעמים.');
  // document upload
  await A.click('[data-mode="doc"]');
  await A.setInputFiles('#docIn', f('big.pdf')); await A.waitForTimeout(300);
  ok('doc >5MB rejected with message', (await txt(A)).includes('גדול מ־5MB'));
  await A.setInputFiles('#docIn', f('story.docx')); await A.waitForTimeout(1500);
  ok('docx text extracted', (await txt(A)).includes('סבתא נולדה בבגדד'));
  await A.click('[data-mode="stations"]'); await A.waitForTimeout(200);
  ok('switching modes keeps station text', (await txt(A)).includes('✓ נכתב'));
  await next();
  // photos
  await A.setInputFiles('#phIn', ['portrait-before.jpg', 'party-before.jpg', 'car-before.jpg', 'farm-before.jpg', 'walk-before.jpg', 'extra1.jpg', 'extra2.jpg'].map(f));
  await A.waitForFunction(() => document.querySelectorAll('.ph[data-ph]').length >= 7, null, { timeout: 15000 }).catch(() => {});
  ok('multi-photo upload (7)', (await A.$$('.ph[data-ph]')).length === 7);
  ok('photos without a period go to "תמונות נוספות"', (await A.$$('.per:last-child .ph[data-ph]')).length === 7);
  { const [fc] = await Promise.all([A.waitForEvent('filechooser'), A.click('[data-addto="childhood"]')]); await fc.setFiles([f('extra1.jpg'), f('extra2.jpg')]); }
  await A.waitForFunction(() => document.querySelectorAll('.ph[data-ph]').length >= 9, null, { timeout: 15000 }).catch(() => {});
  ok('"+" on a period adds straight into it', (await A.$$('.per:first-child .ph[data-ph]')).length === 2);
  await A.click('.per:last-child .ph-x'); await A.waitForTimeout(250);
  ok('remove photo with ✕', (await A.$$('.ph[data-ph]')).length === 8);
  await shot(A, 'qa-photos');
  await next();
  ok("style is the last build step", (await A.textContent("[data-next]")).includes("שליחה לסטודיו"));
  await A.click('[data-mood="nostalgic"]'); await A.click('[data-music="special"]'); await A.fill('[data-bind="style.song"]', 'ירושלים של זהב');
  await A.click('[data-hum="2"]'); await A.waitForTimeout(150);
  ok('style: no narration / elements sections', !(await A.$('[data-narr]')) && !(await A.$('[data-el]')));
  await A.fill('#sNotes', 'הריקוד בחתונה של הנכד');
  await next(); await A.waitForTimeout(600);
  ok('redirected to tracking', (await A.evaluate(() => location.hash)) === '#track-' + oid);
  let t = await txt(A);
  ok('auto request for missing photos (6 < 20)', t.includes('הסטודיו מבקש ממך') && t.includes('נשמח לעוד תמונות'));
  ok('studio updates shown', t.includes('עדכונים מהסטודיו') && t.includes('מאיה'));
  await shot(A, 'qa-track-1');

  // ---------- studio (tab B) ----------
  await B.goto(BASE + '#studio'); await B.waitForTimeout(600);
  ok('studio dashboard lists the order', (await txt(B)).includes('רות שמעוני') || (await txt(B)).includes('סבתא רותי'));
  await B.goto(BASE + '#studio-order-' + oid); await B.waitForTimeout(600);
  t = await txt(B);
  ok('order file: hero/contact/status', t.includes('רות שמעוני') && t.includes('052-1234567') && t.includes('ממתין לחומרים'));
  await B.click('[data-tab="materials"]'); await B.waitForTimeout(300);
  t = await txt(B);
  ok('materials grouped by station', t.includes('ילדות ובית') && (await B.$$('[data-lb]')).length === 8);
  ok('story & doc visible to studio', t.includes('רותי נולדה בחיפה') && t.includes('story.docx'));
  // client completes request by uploading on tracking page
  await A.setInputFiles('input[data-rqup]', [f('extra3.jpg')]); await A.waitForTimeout(1500);
  await B.waitForTimeout(400);
  ok('client upload appears in studio live', (await B.$$('[data-lb]')).length === 9);
  await A.click('[data-alldone]'); await A.waitForTimeout(500);
  await B.goto(BASE + '#studio-order-' + oid); await B.waitForTimeout(500);
  ok('client "done" moves status to new', (await B.$eval('#stSel', (s) => s.value)) === 'new');
  // studio: request more
  await B.click('[data-req]'); await B.fill('#rqText', 'יש תמונה מהחתונה של רותי ושמואל?'); await B.click('#rqSend'); await B.waitForTimeout(500);
  await A.waitForTimeout(400); t = await txt(A);
  ok('studio request reaches client', t.includes('יש תמונה מהחתונה של רותי ושמואל?'));
  await A.click('[data-reply]'); await A.fill('#rtext', 'כן! נעלה מחר'); await A.click('#rsend'); await A.waitForTimeout(500);
  await B.waitForTimeout(400); await B.click('[data-tab="overview"]'); await B.waitForTimeout(300);
  ok('client reply visible to studio', (await txt(B)).includes('כן! נעלה מחר'));
  // script
  await B.click('[data-tab="script"]'); await B.click('[data-gen]'); await B.waitForTimeout(800);
  t = await txt(B);
  ok('script generated with scenes & prompts', (await B.$$('.scene')).length >= 4 && t.includes('Restore and colorize'));
  ok('status auto-advanced to script', (await B.$eval('#stSel', (s) => s.value)) === 'script');
  await B.fill('[data-sf="scenes.1.title"]', 'ילדות בחיפה'); await B.waitForTimeout(1000);
  await B.click('[data-mv="1:1"]'); await B.waitForTimeout(500);
  ok('scene edit persisted & reorder works', (await B.inputValue('[data-sf="scenes.2.title"]')) === 'ילדות בחיפה');
  await B.check('#approve'); await B.waitForTimeout(400);
  await B.click('[data-tab="tasks"]'); await B.click('[data-mktasks]'); await B.waitForTimeout(600);
  ok('tasks generated from script', (await B.$$('[data-task]')).length > 6);
  ok('approved script + tasks -> production', (await B.$eval('#stSel', (s) => s.value)) === 'production');
  await B.click('[data-task="0"]'); await B.waitForTimeout(500);
  ok('task check persisted', (await B.$$eval('[data-task]', (els) => els.filter((e) => e.checked).length)) === 1);
  await A.waitForTimeout(300); t = await txt(A);
  ok('client sees "in production" + message', t.includes('הסרט בהפקה') && t.includes('נכנס להפקה'));
  ok('client materials locked during production', t.includes('החומרים נעולים'));
  // notes are private
  await B.click('[data-tab="overview"]'); await B.fill('#notes', 'הערה פנימית סודית'); await B.waitForTimeout(900);
  await A.reload(); await A.waitForTimeout(600);
  ok('studio notes never shown to client', !(await txt(A)).includes('הערה פנימית סודית'));
  // delivery
  await B.click('[data-tab="deliver"]'); await B.fill('#vNote', 'גרסה ראשונה!'); await B.click('[data-sample]'); await B.waitForTimeout(600);
  await A.waitForTimeout(400); t = await txt(A);
  ok('client sees film for review', t.includes('הסרט מוכן לצפייה') && !!(await A.$('#vid')) && t.includes('גרסה ראשונה!'));
  await A.click('[data-revise]'); await A.fill('#rvText', 'בדקה 0:12 השם של סבא צריך להיות שמואל'); await A.click('#rvSend'); await A.waitForTimeout(500);
  await B.waitForTimeout(400); t = await txt(B);
  ok('revision reaches studio', t.includes('השם של סבא צריך להיות שמואל') && (await B.$eval('#stSel', (s) => s.value)) === 'revision');
  await B.click('[data-revdone]'); await B.waitForTimeout(300); await B.click('[data-sample]'); await B.waitForTimeout(600);
  await A.waitForTimeout(400);
  ok('new version -> review again', (await txt(A)).includes('הסרט מוכן לצפייה'));
  await A.click('[data-approve]'); await A.click('.modal [data-ok]'); await A.waitForTimeout(600);
  t = await txt(A);
  ok('client approves -> delivered + download button', t.includes('הסרט שלכם') && !!(await A.$('[data-dl]')));
  const [dl] = await Promise.all([A.waitForEvent('download', { timeout: 8000 }).catch(() => null), A.click('[data-dl]')]);
  ok('film download works', dl && /\.mp4$/.test(dl.suggestedFilename()), dl ? dl.suggestedFilename() : 'no download');
  await shot(A, 'qa-delivered');
  await B.goto(BASE + '#studio-archive'); await B.waitForTimeout(500);
  ok('delivered order in archive', (await txt(B)).includes('רות שמעוני') || (await txt(B)).includes('סבתא רותי'));
  // settings change propagates to client prices
  await B.goto(BASE + '#studio-settings'); await B.waitForTimeout(400);
  await B.fill('[data-pp="story:price"]', '1590'); await B.click('[data-savecfg]'); await B.waitForTimeout(500);
  await A.goto(BASE + '#home'); await A.waitForTimeout(500);
  ok('price change reflected on site', (await txt(A)).includes('₪1,590'));
  // studio zip download
  await B.goto(BASE + '#studio-order-' + oid); await B.waitForTimeout(500); await B.click('[data-tab="materials"]');
  const [zip] = await Promise.all([B.waitForEvent('download', { timeout: 15000 }).catch(() => null), B.click('[data-zip]')]);
  ok('materials ZIP download', !!zip, zip ? zip.suggestedFilename() : 'blocked/no network');
  // privacy: client cannot open another customer's order
  await A.goto(BASE + '#track-ord-r4ch'); await A.waitForTimeout(400);
  ok('client cannot open other customer order', (await txt(A)).includes('ההזמנה לא נמצאה'));
  // login with a one-time code
  await A.evaluate(() => LM.auth.logout()); await A.goto(BASE + '#my'); await A.waitForTimeout(700);
  ok('my orders needs login', (await txt(A)).includes('כניסה לאזור האישי') && !(await txt(A)).includes('רות שמעוני'));
  await A.fill('#lgTo', '12'); await A.click('[data-lsend]'); await A.waitForTimeout(300);
  ok('login: invalid phone/email rejected', (await txt(A)).includes('מספר נייד'));
  await A.fill('#lgTo', '053-9999999'); await A.click('[data-lsend]'); await A.waitForSelector('#otpCode', { timeout: 4000 });
  await A.fill('#otpCode', await A.evaluate(() => LM.auth.last.code)); await A.waitForTimeout(900);
  ok('other phone: order not listed', (await A.evaluate(() => location.hash)) === '#my' && !(await txt(A)).includes('רות שמעוני'));
  await A.goto(BASE + '#track-' + oid); await A.waitForTimeout(600);
  ok('other phone: tracking refused', (await txt(A)).includes('לא שייכת לחשבון הזה'));
  await A.click('[data-relog]'); await A.waitForTimeout(300);
  await A.fill('#lgTo', 'maya@example.com'); await A.click('[data-lsend]'); await A.waitForSelector('#otpCode', { timeout: 4000 });
  ok('login by email', (await txt(A)).includes('למייל'));
  await A.fill('#otpCode', await A.evaluate(() => LM.auth.last.code)); await A.waitForTimeout(900);
  ok('email login opens the order', (await A.evaluate(() => location.hash)) === '#track-' + oid && (await txt(A)).includes('עדכונים מהסטודיו'), (await A.evaluate(() => location.hash)) + ' ' + (await txt(A)).slice(0, 80));
  // horizontal overflow on all main views, 360px
  await A.setViewportSize({ width: 360, height: 780 }); await B.setViewportSize({ width: 360, height: 780 });
  const views = ['#home', '#my', '#track-' + oid, '#start'];
  for (const v of views) { await A.goto(BASE + v); await A.waitForTimeout(400); const sw = await A.evaluate(() => document.documentElement.scrollWidth); ok('no h-scroll 360px ' + v, sw <= 360, 'sw=' + sw); }
  for (const v of ['#studio', '#studio-orders', '#studio-order-' + oid, '#studio-archive', '#studio-settings']) { await B.goto(BASE + v); await B.waitForTimeout(400); const sw = await B.evaluate(() => document.documentElement.scrollWidth); ok('no h-scroll 360px ' + v, sw <= 360, 'sw=' + sw); }
  for (const tab of ['materials', 'script', 'tasks', 'deliver', 'comms']) { await B.goto(BASE + '#studio-order-' + oid); await B.waitForTimeout(300); await B.click(`[data-tab="${tab}"]`); await B.waitForTimeout(300); const sw = await B.evaluate(() => document.documentElement.scrollWidth); ok('no h-scroll 360px tab ' + tab, sw <= 360, 'sw=' + sw); }
  ok('no JS errors / native dialogs', errors.length === 0, errors.slice(0, 5).join(' | '));
  const fails = results.filter((r) => !r.pass);
  console.log(`\n${results.length - fails.length}/${results.length} passed`);
  await b.close();
  process.exit(fails.length ? 1 : 0);
})();
