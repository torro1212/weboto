// QA against the Cloudflare server (worker + D1), e.g. `wrangler dev` on :8787.
// A customer orders and pays on one device, logs in on a second device, and the studio (an admin phone) works the order.
// Usage: node tools/qa-cf.js <baseUrl> <fixturesDir> <adminPhone>
const { chromium } = require('playwright');
const path = require('path');
const [, , BASE = 'http://localhost:8787/', FIX, ADMIN = '0549999999'] = process.argv;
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
  const A = await dev();
  await A.goto(BASE + '#start'); await A.waitForTimeout(1200);
  ok('runs on the Cloudflare server', await A.evaluate(() => LM.data.backend === 'cf' && /^a-/.test(LM.data.uid)));
  ok('visitor is not studio', await A.evaluate(() => !LM.data.isStudio) && !(await A.$('a[href="#studio"]')));
  await A.click('[data-pk="classic"]'); await A.click('[data-next]'); await A.waitForFunction(() => location.hash.startsWith('#draft-'), null, { timeout: 15000 }).catch(() => {});
  ok('draft saved on the server', (await A.evaluate(() => location.hash)).startsWith('#draft-'));
  const oid = (await A.evaluate(() => location.hash)).slice(7);
  await A.fill('#cName', 'בדיקת מערכת'); await A.fill('#cPhone', PHONE); await A.check('[data-bind="contact.consent"]');
  await A.click('[data-next]');
  const c1 = await code(A);
  ok('code made by the server and shown (sending not connected yet)', /^\d{6}$/.test(c1 || '') && (await txt(A)).includes('הקוד'));
  await A.fill('#otpCode', '000000'); await A.click('[data-next]'); await A.waitForTimeout(800);
  ok('wrong code rejected', (await txt(A)).includes('הקוד לא נכון'));
  await A.fill('#otpCode', c1); await A.click('[data-next]'); await A.waitForFunction(() => document.body.innerText.includes('סך הכול לתשלום'), null, { timeout: 15000 }).catch(() => {});
  ok('right code → payment', (await txt(A)).includes('סך הכול לתשלום'));
  ok('account id after code', await A.evaluate(() => /^u-/.test(LM.data.uid)));
  await A.reload(); await A.waitForFunction(() => document.body.innerText.includes('סך הכול לתשלום'), null, { timeout: 15000 }).catch(() => {});
  ok('after reload: still logged in, draft resumes at payment', (await txt(A)).includes('סך הכול לתשלום') && (await A.evaluate(() => !!LM.auth.session())));
  await A.click('[data-paybar]');
  await A.waitForSelector('.modal', { timeout: 8000 }).catch(() => {});
  ok('payment recorded by the server', ((await A.textContent('.modal').catch(() => '')) || '').includes('התשלום התקבל'));
  await A.click('.modal [data-close]').catch(() => {}); await A.waitForTimeout(600);
  const srv = await A.evaluate(async (id) => (await LM.data.db.doc(`clients/${LM.data.uid}/orders/${id}`).get()).data(), oid);
  ok('server doc: paid + verified + materials', srv && srv.payment && srv.payment.status === 'paid' && srv.contact.verified && srv.status === 'materials', JSON.stringify([srv && srv.status, srv && srv.payment && srv.payment.ref]));
  // customer cannot forge payment
  const forged = await A.evaluate(async (id) => { await LM.data.db.doc(`clients/${LM.data.uid}/orders/${id}`).update({ payment: { status: 'refunded' }, status: 'delivered' }); return (await LM.data.db.doc(`clients/${LM.data.uid}/orders/${id}`).get()).data(); }, oid);
  ok('customer cannot change payment or jump status', forged.payment.status === 'paid' && forged.status === 'materials');
  // build steps + a photo
  await A.goto(BASE + `#edit-${oid}-6`); await A.waitForTimeout(1500);
  await A.setInputFiles('#phIn', [f('portrait-before.jpg'), f('party-before.jpg')]);
  await A.waitForFunction(() => document.querySelectorAll('.ph[data-ph] img').length >= 2, null, { timeout: 20000 }).catch(() => {});
  ok('photos upload to the server', (await A.$$('.ph[data-ph] img')).length >= 2);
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

  ok('no JS errors', errors.length === 0, errors.slice(0, 4).join(' | '));
  console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
  await b.close();
  process.exit(results.every(Boolean) ? 0 : 1);
})();
