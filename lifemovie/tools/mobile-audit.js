// Mobile audit: visits every view at phone sizes, screenshots, and flags
// horizontal overflow, small tap targets, tiny text and inputs that trigger iOS zoom.
// Usage: node tools/mobile-audit.js <baseUrl> <fixturesDir> <outDir> [width]
const { chromium, devices } = require('playwright');
const path = require('path'); const fs = require('fs');
const [, , BASE = 'http://localhost:8765/index.html', FIX, OUT = 'out', W] = process.argv;
fs.mkdirSync(OUT, { recursive: true });
const sizes = W ? [{ name: 'w' + W, viewport: { width: +W, height: 780 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 }]
  : [{ name: 'se', ...devices['iPhone SE'], deviceScaleFactor: 1 }, { name: 'i13', ...devices['iPhone 13'], deviceScaleFactor: 1 }, { name: 'g360', viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 }];

const audit = () => {
  const vw = document.documentElement.clientWidth; const out = { overflow: [], small: [], tiny: [], zoom: [], docW: document.documentElement.scrollWidth, vw };
  const vis = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const desc = (el) => (el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '') + ' "' + (el.innerText || el.value || el.getAttribute('aria-label') || '').trim().slice(0, 24) + '"');
  const clipped = (el) => { for (let p = el.parentElement; p; p = p.parentElement) { const s = getComputedStyle(p); if (/(auto|scroll|hidden|clip)/.test(s.overflowX)) return true; } return false; };
  for (const el of document.querySelectorAll('body *')) {
    if (!vis(el)) continue; const r = el.getBoundingClientRect();
    if ((r.right > vw + 1 || r.left < -1) && !clipped(el) && getComputedStyle(el).position !== 'fixed') out.overflow.push(desc(el) + ` [${Math.round(r.left)}..${Math.round(r.right)}]`);
    if (el.matches('a,button,[role=button],input[type=checkbox],input[type=radio],select,summary,label.chip') && !el.closest('.wz-steps,.side')) { if ((r.height < 36 || r.width < 36) && !el.matches('a:not(.btn)') ) out.small.push(desc(el) + ` ${Math.round(r.width)}x${Math.round(r.height)}`); }
    if (el.matches('input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]),select,textarea') && parseFloat(getComputedStyle(el).fontSize) < 16) out.zoom.push(desc(el) + ' ' + getComputedStyle(el).fontSize);
    if (el.childNodes.length && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && parseFloat(getComputedStyle(el).fontSize) < 12) out.tiny.push(desc(el) + ' ' + getComputedStyle(el).fontSize);
  }
  for (const k of ['overflow', 'small', 'tiny', 'zoom']) out[k] = [...new Set(out[k])].slice(0, 15);
  return out;
};

(async () => {
  const b = await chromium.launch(); const report = {};
  for (const sz of sizes) {
    const ctx = await b.newContext({ ...sz }); const p = await ctx.newPage(); const errs = [];
    p.on('pageerror', (e) => errs.push(e.message));
    const check = async (name, full = true) => { await p.waitForTimeout(450); report[sz.name + ':' + name] = await p.evaluate(audit); await p.screenshot({ path: path.join(OUT, `${sz.name}-${name}.png`), fullPage: full }); };
    await p.goto(BASE + '#home'); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(700);
    await check('home');
    await p.click('.top .menu-btn, .top [data-menu]').catch(() => {});
    await p.goto(BASE + '#yossi'); await check('yossi');
    await p.goto(BASE + '#start'); await check('w0');
    await p.click('[data-ev="birthday"]'); const d = new Date(); d.setDate(d.getDate() + 30);
    await p.fill('#evDate', d.toISOString().slice(0, 10)); await p.dispatchEvent('#evDate', 'change'); await p.click('[data-next]'); await p.waitForTimeout(500);
    for (let i = 1; i <= 7; i++) {
      await p.click(`[data-go="${i}"]`).catch(async () => { await p.evaluate((i) => document.querySelector(`[data-go="${i}"]`)?.click(), i); });
      await p.waitForTimeout(300);
      if (i === 1) { await p.click('[data-pk="classic"]').catch(() => {}); }
      if (i === 2) { await p.fill('#hName', 'רות שמעוני').catch(() => {}); }
      if (i === 3) { await p.click('[data-open="childhood"]').catch(() => {}); }
      if (i === 4 && FIX) { await p.setInputFiles('#phIn', ['portrait-before.jpg', 'party-before.jpg', 'car-before.jpg', 'farm-before.jpg', 'walk-before.jpg'].map((n) => path.join(FIX, n))); await p.waitForTimeout(2500); await p.click('.ph[data-ph] >> nth=0').catch(()=>{}); await p.waitForTimeout(200); await p.click('.ph[data-ph] >> nth=1').catch(()=>{}); }
      if (i === 6) { await p.fill('#cName', 'מאיה'); await p.fill('#cPhone', '052-1234567'); await p.check('[data-bind="contact.consent"]'); }
      await check('w' + i);
    }
    await p.click('[data-pay]').catch(() => {}); await p.waitForTimeout(1500); await check('paid-modal', false);
    await p.keyboard.press('Escape'); await p.waitForTimeout(600); await check('track');
    await p.goto(BASE + '#my'); await check('my');
    await p.goto(BASE + '#studio'); await check('studio');
    await p.goto(BASE + '#studio-orders'); await check('st-orders');
    for (const t of ['overview', 'materials', 'script', 'tasks', 'deliver', 'comms']) {
      await p.goto(BASE + '#studio-order-ord-r4ch'); await p.waitForTimeout(300);
      await p.click(`[data-tab="${t}"]`).catch(() => {}); await check('st-order-' + t);
    }
    await p.goto(BASE + '#studio-archive'); await check('st-archive');
    await p.goto(BASE + '#studio-settings'); await check('st-settings');
    report[sz.name + ':errors'] = errs; await ctx.close();
  }
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 1));
  for (const [k, v] of Object.entries(report)) { if (Array.isArray(v)) { if (v.length) console.log(k, v); continue; } const iss = ['overflow', 'small', 'tiny', 'zoom'].filter((x) => v[x].length); if (iss.length || v.docW > v.vw) console.log(k, 'docW', v.docW, '/', v.vw, JSON.stringify(Object.fromEntries(iss.map((x) => [x, v[x]])))); }
  await b.close();
})();
