// LifeMovie accessibility audit: axe-core (WCAG 2.0–2.2 A/AA + best practice) plus checks axe can't do:
// keyboard focus walk (visible / not obscured / not on hidden elements), dialogs (name, focus in, trap, Escape,
// focus return), skip link, page title per route, autocomplete tokens, form error wiring, media, reflow at 320px,
// text spacing and 200% text zoom. Runs the real customer flow and the studio against a running server.
//
// Usage: node tools/a11y/audit.js [baseUrl] [--fixtures dir] [--admin phone] [--json out.json] [--strict]
//   baseUrl   default http://localhost:8787/ (wrangler dev — the same Worker + D1 as production)
//   --strict  exit 1 if any finding that is not advisory (used by `npm run test:a11y`)
//   --only desktop|mobile   run one viewport. Setup and what each check covers: tools/a11y/README.md
const { chromium, devices } = require('playwright');
const fs = require('fs'); const path = require('path');

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const BASE = (args.find((a) => /^https?:/.test(a)) || 'http://localhost:8787/').replace(/#.*$/, '');
const FIX = opt('--fixtures', path.join(__dirname, '..', '..', 'media', 'demo')); // needs portrait-before.jpg
const ADMIN = opt('--admin', '0549999999');
const JSON_OUT = opt('--json', '');
const STRICT = args.includes('--strict');
const ONLY = opt('--only', ''); // desktop | mobile
const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];

// axe rule → WCAG success criteria (axe reports tags like wcag143; turn them into 1.4.3)
const scOf = (tags) => tags.filter((t) => /^wcag\d{3,4}$/.test(t)).map((t) => t.slice(4).split('').join('.').replace(/^(\d)\.(\d)\.(\d)\.(\d)$/, '$1.$2.$3$4'));
const findings = []; const coverage = []; const pageErrors = [];
const add = (f) => findings.push(f);

async function axeScan(p, state, vp) {
  await p.addScriptTag({ content: AXE });
  const r = await p.evaluate(async (tags) => {
    const res = await window.axe.run(document, { runOnly: { type: 'tag', values: tags }, resultTypes: ['violations'] });
    return res.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, tags: v.tags, nodes: v.nodes.map((n) => ({ t: n.target.join(' '), s: (n.failureSummary || '').split('\n').slice(1, 2).join(' ').trim() })) }));
  }, TAGS);
  for (const v of r) {
    const bp = !v.tags.some((t) => /^wcag2/.test(t));
    add({ state, vp, test: 'axe', rule: v.id, impact: v.impact, sc: scOf(v.tags).join(', ') || (bp ? 'best practice' : ''), advisory: bp && v.impact !== 'critical' && v.impact !== 'serious', msg: v.help, where: v.nodes.slice(0, 4).map((n) => n.t + (n.s ? ' — ' + n.s : '')) });
  }
  return r.length;
}

// page structure + forms + media checks that run in the page
async function domChecks(p, state, vp) {
  const r = await p.evaluate(() => {
    const out = []; const vis = (e) => { const s = getComputedStyle(e); const b = e.getBoundingClientRect(); return s.display !== 'none' && s.visibility !== 'hidden' && b.width > 0 && b.height > 0; };
    const html = document.documentElement;
    if (html.lang !== 'he') out.push(['lang', 'serious', '3.1.1', 'html lang is "' + html.lang + '"']);
    if (html.dir !== 'rtl') out.push(['dir', 'serious', '1.3.2', 'html dir is "' + html.dir + '"']);
    const h1 = [...document.querySelectorAll('h1')]; if (h1.length !== 1) out.push(['h1-count', 'moderate', '1.3.1', h1.length + ' h1 elements']);
    const mains = document.querySelectorAll('main,[role=main]'); if (mains.length !== 1) out.push(['main-count', 'moderate', '1.3.1', mains.length + ' main landmarks']);
    const skip = document.querySelector('.skip-link'); if (!skip) out.push(['skip-link', 'moderate', '2.4.1', 'no skip link to the main content']);
    // personal-data fields need autocomplete tokens (1.3.5)
    const want = { cName: 'name', cPhone: 'tel', cMail: 'email', lgTo: null };
    for (const [id, tok] of Object.entries(want)) { const e = document.getElementById(id); if (!e) continue; const ac = (e.getAttribute('autocomplete') || '').trim(); if (!ac || (tok && !ac.split(/\s+/).includes(tok))) out.push(['autocomplete', 'serious', '1.3.5', '#' + id + ' autocomplete="' + ac + '"' + (tok ? ' (expected ' + tok + ')' : '')]); }
    const otp = document.getElementById('otpCode'); if (otp && otp.getAttribute('autocomplete') !== 'one-time-code') out.push(['otp-autocomplete', 'serious', '3.3.8', 'OTP field lacks autocomplete=one-time-code']);
    // visible error messages must be tied to their field or announced
    document.querySelectorAll('.err-msg').forEach((m) => { if (!vis(m) || !m.textContent.trim()) return; const live = m.closest('[role=alert],[aria-live]') || m.getAttribute('role') === 'alert'; const linked = m.id && document.querySelector(`[aria-describedby~="${m.id}"]`); if (!live && !linked) out.push(['error-wiring', 'serious', '3.3.1, 4.1.3', 'error "' + m.textContent.trim().slice(0, 40) + '" is neither announced nor linked to its field']); });
    document.querySelectorAll('.in.err').forEach((f) => { if (f.getAttribute('aria-invalid') !== 'true') out.push(['aria-invalid', 'moderate', '3.3.1', (f.id ? '#' + f.id : f.className) + ' shown as invalid but has no aria-invalid']); });
    // inputs hidden visually but still focusable must show focus somewhere (file inputs behind styled labels)
    // media
    document.querySelectorAll('video').forEach((v) => {
      const src = (v.currentSrc || v.src || (v.querySelector('source') || {}).src || '').split('/').pop();
      if (v.autoplay && !v.muted) out.push(['autoplay-sound', 'serious', '1.4.2', src + ' autoplays with sound']);
      if (v.autoplay && v.loop && !document.querySelector('[data-trpause]')) out.push(['autoplay-pause', 'serious', '2.2.2', src + ' moves for more than 5s with no pause control']);
      if (v.controls && !v.querySelector('track')) out.push(['captions-manual', 'minor', '1.2.2, 1.2.5', src + ': no <track>; captions are burned into the video (open captions) — verify by viewing', true]);
    });
    // new-window links should say so (advisory, G201)
    document.querySelectorAll('a[target=_blank]').forEach((a) => { if (vis(a) && !/חלון|לשונית/.test(a.textContent + (a.getAttribute('aria-label') || ''))) out.push(['new-window', 'minor', '3.2.5 (AAA, advisory)', '"' + a.textContent.trim().slice(0, 30) + '" opens a new tab without saying so', true]); });
    return { out, title: document.title };
  });
  for (const [rule, impact, sc, msg, advisory] of r.out) add({ state, vp, test: 'dom', rule, impact, sc, msg, advisory: !!advisory, where: [] });
  return r.title;
}

// Tab through the page: every stop must be visible, show a focus indicator and not be hidden under sticky bars
async function focusWalk(p, state, vp, max = 60) {
  await p.evaluate(() => { document.activeElement && document.activeElement.blur(); window.scrollTo(0, 0); const t = document.createElement('div'); t.tabIndex = -1; document.body.prepend(t); t.focus(); t.remove(); });
  const seen = new Set(); let stops = 0; const bad = { hidden: [], noRing: [], obscured: [] };
  for (let i = 0; i < max; i++) {
    await p.keyboard.press('Tab');
    const r = await p.evaluate(() => {
      const e = document.activeElement; if (!e || e === document.body) return null;
      const d = (e.id ? '#' + e.id : e.tagName.toLowerCase() + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/)[0] : '')) + ' "' + (e.getAttribute('aria-label') || e.textContent || '').trim().slice(0, 24) + '"';
      const b = e.getBoundingClientRect(); const s = getComputedStyle(e);
      const tiny = b.width <= 2 || b.height <= 2 || s.opacity === '0' || s.clipPath !== 'none' && s.clipPath.includes('inset(50%') || s.clip === 'rect(0px, 0px, 0px, 0px)';
      // the indicator may be drawn on a visible wrapper (e.g. a label for a hidden file input)
      const ringOn = (x) => { const c = getComputedStyle(x); return (c.outlineStyle !== 'none' && parseFloat(c.outlineWidth) >= 1) || (c.boxShadow && c.boxShadow !== 'none'); };
      const lab = e.id && document.querySelector(`label[for="${e.id}"]`);
      const ring = ringOn(e) || (lab && ringOn(lab)) || [...e.querySelectorAll('*')].some(ringOn) || e.matches(':focus-within');
      let obscured = false;
      if (!tiny) { const pts = [[b.left + b.width / 2, b.top + b.height / 2], [b.left + 2, b.top + 2], [b.right - 2, b.bottom - 2]]; obscured = pts.every(([x, y]) => { if (y < 0 || y > innerHeight || x < 0 || x > innerWidth) return false; const h = document.elementFromPoint(x, y); return h && h !== e && !e.contains(h) && !h.contains(e) && !(lab && (lab === h || lab.contains(h))); }); }
      return { d, tiny: tiny && !(lab && lab.getBoundingClientRect().width > 2), ring: !!ring, obscured, key: d + Math.round(b.top) };
    });
    if (!r) continue; if (seen.has(r.key)) break; seen.add(r.key); stops++;
    if (r.tiny) bad.hidden.push(r.d); else { if (!r.ring) bad.noRing.push(r.d); if (r.obscured) bad.obscured.push(r.d); }
  }
  if (bad.hidden.length) add({ state, vp, test: 'keyboard', rule: 'focus-invisible-element', impact: 'serious', sc: '2.4.7', msg: 'focus lands on an element that is not visible', where: bad.hidden.slice(0, 6) });
  if (bad.noRing.length) add({ state, vp, test: 'keyboard', rule: 'focus-indicator', impact: 'serious', sc: '2.4.7', msg: 'no visible focus indicator', where: bad.noRing.slice(0, 6) });
  if (bad.obscured.length) add({ state, vp, test: 'keyboard', rule: 'focus-obscured', impact: 'serious', sc: '2.4.11', msg: 'focused element entirely hidden by other content (sticky bar)', where: bad.obscured.slice(0, 6) });
  return stops;
}

// reflow at 320 CSS px (= 400% zoom), text spacing (1.4.12), 200% text-only zoom (1.4.4)
async function layoutChecks(p, state, vp) {
  const size = p.viewportSize();
  await p.setViewportSize({ width: 320, height: 700 }); await p.waitForTimeout(250);
  const sw = await p.evaluate(() => document.documentElement.scrollWidth);
  if (sw > 322) add({ state, vp, test: 'cognitive', rule: 'reflow', impact: 'serious', sc: '1.4.10', msg: 'horizontal scroll at 320px (' + sw + 'px)', where: [] });
  await p.setViewportSize(size); await p.waitForTimeout(150);
  const clipped = await p.evaluate(async () => {
    const st = document.createElement('style'); st.id = 'a11y-ts';
    st.textContent = '*{line-height:1.5!important;letter-spacing:.12em!important;word-spacing:.16em!important}p{margin-bottom:2em!important}';
    document.head.appendChild(st); await new Promise((r) => setTimeout(r, 150));
    const bad = [];
    document.querySelectorAll('#app *').forEach((e) => { const s = getComputedStyle(e); if (!e.children.length && e.textContent.trim() && /hidden|clip/.test(s.overflow + s.overflowX + s.overflowY) && !e.closest('.sr-only,.sr') && (e.scrollWidth > e.clientWidth + 2 || e.scrollHeight > e.clientHeight + 2) && s.textOverflow !== 'ellipsis' && e.clientWidth > 2) bad.push((e.className || e.tagName) + ' "' + e.textContent.trim().slice(0, 20) + '"'); });
    st.remove(); return bad;
  });
  if (clipped.length) add({ state, vp, test: 'cognitive', rule: 'text-spacing', impact: 'moderate', sc: '1.4.12', msg: 'text clipped when spacing is increased', where: clipped.slice(0, 6) });
  const zoom = await p.evaluate(async () => {
    document.documentElement.style.fontSize = '200%'; await new Promise((r) => setTimeout(r, 150));
    const over = document.documentElement.scrollWidth > innerWidth + 2; document.documentElement.style.fontSize = ''; return over;
  });
  if (zoom) add({ state, vp, test: 'cognitive', rule: 'resize-text', impact: 'moderate', sc: '1.4.4', msg: 'horizontal scroll with text at 200%', where: [] });
}

// open dialog: name, focus inside, Tab stays in, Escape closes, focus returns to the trigger
async function dialogCheck(p, state, vp, open) {
  const trig = await open(); await p.waitForTimeout(400);
  const d = await p.evaluate(() => { const m = document.querySelector('[role=dialog]'); if (!m) return null; const lb = m.getAttribute('aria-labelledby'); const name = m.getAttribute('aria-label') || (lb && document.getElementById(lb) && document.getElementById(lb).textContent.trim()); return { name: name || '', inside: m.contains(document.activeElement), inert: [...document.body.children].filter((c) => !c.contains(m) && !c.classList.contains('toasts')).every((c) => c.inert || c.getAttribute('aria-hidden') === 'true') }; });
  if (!d) { add({ state, vp, test: 'dialog', rule: 'dialog-missing', impact: 'serious', sc: '4.1.2', msg: 'expected a dialog to open', where: [] }); return; }
  if (!d.name) add({ state, vp, test: 'dialog', rule: 'dialog-name', impact: 'serious', sc: '4.1.2', msg: 'dialog has no accessible name', where: [] });
  if (!d.inside) add({ state, vp, test: 'dialog', rule: 'dialog-focus-in', impact: 'serious', sc: '2.4.3', msg: 'focus does not move into the dialog', where: [] });
  let escaped = false;
  for (let i = 0; i < 12; i++) { await p.keyboard.press('Tab'); if (!(await p.evaluate(() => { const m = document.querySelector('[role=dialog]'); return m && m.contains(document.activeElement); }))) { escaped = true; break; } }
  if (escaped) add({ state, vp, test: 'dialog', rule: 'dialog-focus-trap', impact: 'serious', sc: '2.4.3', msg: 'Tab moves focus out of the open modal into the page behind it', where: [] });
  if (!d.inert) add({ state, vp, test: 'dialog', rule: 'dialog-background', impact: 'moderate', sc: '1.3.1, 4.1.2', msg: 'page behind the modal stays reachable by screen readers (not inert)', where: [] });
  await axeScan(p, state + ' (dialog open)', vp);
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  const after = await p.evaluate((sel) => ({ open: !!document.querySelector('[role=dialog]'), back: !sel || (document.activeElement && document.activeElement.matches(sel)) }), trig || null);
  if (after.open) add({ state, vp, test: 'dialog', rule: 'dialog-escape', impact: 'serious', sc: '2.1.2', msg: 'Escape does not close the dialog', where: [] });
  else if (!after.back) add({ state, vp, test: 'dialog', rule: 'dialog-focus-return', impact: 'moderate', sc: '2.4.3', msg: 'focus does not return to the button that opened the dialog', where: [trig] });
}

// behaviour checks: an assertion that fails becomes a finding
const expect = (cond, state, vp, test, rule, impact, sc, msg) => { if (!cond) add({ state, vp, test, rule, impact, sc, msg, where: [] }); return !!cond; };
const active = (p) => p.evaluate(() => { const e = document.activeElement; return e ? { tag: e.tagName, id: e.id, cls: typeof e.className === 'string' ? e.className : '', data: Object.assign({}, e.dataset), text: (e.textContent || '').trim().slice(0, 30) } : null; });

const titles = {};
async function state(p, name, vp, { layout = true, walk = true } = {}) {
  await p.waitForTimeout(500);
  const n = await axeScan(p, name, vp); const t = await domChecks(p, name, vp);
  (titles[vp] = titles[vp] || []).push([name, t]);
  const stops = walk ? await focusWalk(p, name, vp) : 0;
  if (layout) await layoutChecks(p, name, vp);
  coverage.push({ state: name, vp, axe: n, tabStops: stops, layout });
  process.stderr.write(`  ${vp} · ${name}: axe ${n}, tab stops ${stops}\n`);
}

async function run(vpName, ctxOpts) {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...ctxOpts, locale: 'he-IL', bypassCSP: true }); const p = await ctx.newPage();
  p.on('pageerror', (e) => pageErrors.push(vpName + ': ' + e.message));
  p.on('dialog', (d) => d.dismiss());
  const go = async (h) => { await p.goto(BASE + h); await p.waitForTimeout(900); };
  const code = async () => { await p.waitForSelector('#otpCode', { timeout: 8000 }); return p.evaluate(() => LM.auth.last && LM.auth.last.code); };

  await go('#home'); await p.evaluate(() => localStorage.clear()); await go('#home');
  await state(p, 'home', vpName);
  // skip link is the first Tab stop and moves focus to <main>
  await p.evaluate(() => { window.scrollTo(0, 0); const t = document.createElement('div'); t.tabIndex = -1; t.id = '__a11y_start'; document.body.prepend(t); t.focus(); });
  await p.keyboard.press('Tab'); await p.evaluate(() => { const t = document.getElementById('__a11y_start'); t && t.remove(); });
  const sk = await active(p);
  if (expect(sk && /skip-link/.test(sk.cls), 'home', vpName, 'keyboard', 'skip-link-first', 'moderate', '2.4.1', 'the skip link is not the first Tab stop')) {
    await p.keyboard.press('Enter'); await p.waitForTimeout(150);
    expect((await active(p) || {}).tag === 'MAIN', 'home', vpName, 'keyboard', 'skip-link-target', 'moderate', '2.4.1', 'the skip link does not move focus to the main content');
  }
  // a film played from the keyboard keeps focus on its new player
  await p.focus('.film[data-film="daphna"] .th'); await p.keyboard.press('Enter'); await p.waitForTimeout(500);
  expect((await active(p) || {}).tag === 'VIDEO', 'home: film plays in place', vpName, 'keyboard', 'film-focus', 'serious', '2.4.3', 'after Enter on a film, focus is lost instead of moving to the player');
  await p.evaluate(() => document.querySelectorAll('video').forEach((v) => v.pause()));
  // every film has a text transcript (1.2.1 / 1.2.3 alternative)
  const tr = await p.evaluate(async () => { const out = {}; for (const d of document.querySelectorAll('details[data-tr]')) { d.open = true; d.dispatchEvent(new Event('toggle')); } await new Promise((r) => setTimeout(r, 900)); document.querySelectorAll('details[data-tr]').forEach((d) => { out[d.dataset.tr] = d.querySelectorAll('.tr-body p').length; d.open = false; }); return out; });
  for (const f of ['yossi', 'daphna', 'maya']) expect((tr[f] || 0) >= 5, 'home: transcripts', vpName, 'media', 'transcript', 'serious', '1.2.1, 1.2.3', 'film "' + f + '" has no text transcript');
  // the film popup (used for chapters and in the studio) is a proper modal dialog
  await dialogCheck(p, 'film popup dialog', vpName, async () => { await p.evaluate(() => { const v = LM.ui.video('media/demo/maya/maya-720.mp4', 'מאיה וגדעון'); v.el.querySelector('video').muted = true; }); return null; });
  for (const h of ['terms', 'privacy', 'accessibility']) { await go('#' + h); await state(p, h, vpName, { walk: h === 'terms' }); }
  // in-app navigation moves focus to the new page's heading and changes the title
  await p.evaluate(() => { location.hash = '#privacy'; }); await p.waitForTimeout(500);
  const rf = await active(p);
  expect(rf && rf.tag === 'H1', 'route change', vpName, 'keyboard', 'route-focus', 'moderate', '2.4.3', 'after navigating, focus stays on the old (removed) element instead of the new heading');
  expect(/מדיניות פרטיות/.test(await p.title()), 'route change', vpName, 'structure', 'route-title', 'moderate', '2.4.2', 'title did not change on navigation');
  await go('#my'); await state(p, 'login (personal area)', vpName);
  await p.fill('#lgTo', '12'); await p.click('[data-lsend]'); await p.waitForTimeout(400); await state(p, 'login: invalid phone error', vpName, { layout: false, walk: false });

  // order wizard: 1 package + details (+ login code) → 2 story → 3 photos → 4 payment
  await go('#start'); await state(p, 'wizard: package + details', vpName);
  await p.click('[data-pk="classic"]'); await p.waitForTimeout(300);
  await p.click('[data-next]'); await p.waitForTimeout(500); await state(p, 'wizard: details errors', vpName, { layout: false, walk: false });
  expect((await active(p) || {}).id === 'cName', 'wizard: details errors', vpName, 'forms', 'error-focus', 'moderate', '3.3.1', 'after a failed submit, focus does not move to the first field with an error');
  expect(await p.evaluate(() => { const f = document.getElementById('cName'); const d = f.getAttribute('aria-describedby'); return f.getAttribute('aria-invalid') === 'true' && d && document.getElementById(d.split(' ').pop()).textContent.length > 2; }), 'wizard: details errors', vpName, 'forms', 'error-described', 'serious', '3.3.1', 'invalid field is not marked aria-invalid and described by its error');
  const phone = '05' + String(Math.floor(10000000 + Math.random() * 89999999));
  await p.fill('#cName', 'בדיקת נגישות'); await p.fill('#cPhone', phone); await p.check('[data-bind="contact.consent"]'); await p.click('[data-next]');
  const c1 = await code(); await state(p, 'wizard: OTP', vpName, { layout: false });
  const oid = (await p.evaluate(() => location.hash)).replace(/^#draft-/, '');
  await p.fill('#otpCode', c1); await p.waitForFunction(() => document.querySelectorAll('.blk').length === 4, null, { timeout: 15000 });
  await state(p, 'wizard: story', vpName);
  // choosing an option re-renders the step; keyboard focus must stay on the option
  const chip = await p.$('#wzBody .card-pick');
  if (chip) {
    await chip.focus(); const before = await active(p); await p.keyboard.press('Enter'); await p.waitForTimeout(400); const after = await active(p);
    expect(after && before && after.tag === before.tag && JSON.stringify(after.data) === JSON.stringify(before.data), 'wizard: story', vpName, 'keyboard', 'focus-kept', 'serious', '2.4.3', 'selecting an option with the keyboard drops focus to the top of the page');
  }
  // every collapsible part open at once
  for (const b of ['event', 'hero', 'tale', 'style']) { if ((await p.getAttribute(`[data-blk="${b}"]`, 'aria-expanded')) !== 'true') { await p.click(`[data-blk="${b}"]`); await p.waitForTimeout(250); } }
  await p.fill('#hName', 'בדיקה'); await p.click('[data-open="childhood"]').catch(() => {}); await p.waitForTimeout(300);
  await state(p, 'wizard: story, all parts open', vpName, { layout: false });
  await dialogCheck(p, 'save-for-later dialog', vpName, async () => { await p.click('[data-later]'); await p.waitForSelector('[role=dialog]', { timeout: 8000 }); return '[data-later]'; });
  await p.click('[data-next]'); await p.waitForFunction(() => !!document.getElementById('phIn'), null, { timeout: 15000 });
  await state(p, 'wizard: photos', vpName);
  {
    // add photos to a specific category with the keyboard: the "הוספה" control is focusable and opens the file picker
    let picked = false, why = null;
    // the step can re-render once more after it opens (save + sync); wait for the page to settle, then press Enter
    // only while the control still has focus, so a late re-render is retried instead of reported
    for (let k = 0; k < 3 && !picked; k++) {
      await p.waitForLoadState('networkidle').catch(() => {}); await p.waitForTimeout(600);
      const add = await p.$('.ph-add');
      why = add ? await add.evaluate((e) => ({ tab: e.tabIndex, shown: e.offsetParent !== null, tag: e.tagName })) : null;
      if (!add || why.tab !== 0) break;
      await add.focus();
      if (!(await add.evaluate((e) => e.isConnected && document.activeElement === e))) continue;
      // the picker counts as opened when Enter makes the page click the file input (Chromium's own chooser event
      // under headless mobile emulation is not reliable); the files are then set on that input
      await p.evaluate(() => { const i = document.getElementById('phIn'); window.__a11yPick = 0; i && i.addEventListener('click', (e) => { window.__a11yPick++; e.preventDefault(); }, { once: true }); });
      await p.keyboard.press('Enter'); await p.waitForTimeout(200);
      const cat = await p.evaluate(() => window.__a11yPick > 0 && LM.wz && LM.wz.upCat);
      if (cat) { await p.setInputFiles('#phIn', [path.join(FIX, 'portrait-before.jpg')]); picked = true; }
    }
    expect(picked, 'wizard: photos', vpName, 'keyboard', 'upload-keyboard', 'serious', '2.1.1', 'photos cannot be added to a category with the keyboard ' + JSON.stringify(why));
    if (!picked) await p.setInputFiles('#phIn', [path.join(FIX, 'portrait-before.jpg')]);
    await p.waitForTimeout(2500); await state(p, 'wizard: photos uploaded', vpName, { layout: false });
  }
  await p.click('[data-next]'); await p.waitForFunction(() => document.body.innerText.includes('סך הכול לתשלום'), null, { timeout: 15000 });
  await state(p, 'wizard: payment', vpName);
  await p.click('[data-paybar]'); await p.waitForSelector('[role=dialog]', { timeout: 8000 }); await p.waitForTimeout(400);
  await axeScan(p, 'payment confirmation dialog', vpName); await p.keyboard.press('Escape'); await p.waitForTimeout(800);
  // a paid order can still complete its story and photos
  for (const i of [1, 2]) { await go(`#edit-${oid}-${i}`); const lbl = await p.evaluate(() => (document.querySelector('.wz-stepno') || {}).textContent || ''); if (lbl) await state(p, 'after payment: ' + lbl.split('·').pop().trim(), vpName, { layout: false, walk: i === 1 }); }
  await go('#track-' + oid); await state(p, 'order tracking', vpName);
  await dialogCheck(p, 'confirm dialog', vpName, async () => { await p.evaluate(() => { LM.ui.confirm('למחוק את החומרים?', 'בדיקה', 'כן', true); }); return null; });
  await go('#my'); await state(p, 'my orders', vpName, { walk: false });

  // studio (admin)
  await p.evaluate(() => LM.auth.logout()); await p.waitForTimeout(1500);
  await go('#studio');
  for (let k = 0; k < 3; k++) { await p.fill('#lgTo', ADMIN); await p.click('[data-lsend]'); if (await p.waitForSelector('#otpCode', { timeout: 8000 }).catch(() => null)) break; const msg = await p.evaluate(() => (document.querySelector('.toasts') || {}).innerText || '');
    if (/יותר מדי/.test(msg)) throw new Error('the server refused to send another login code (limit: 5 codes an hour per phone). Use a fresh local database or wait an hour.');
    process.stderr.write('  (studio login: no code field yet, retrying in 31s)\n'); await p.waitForTimeout(31000); await go('#studio'); }
  await p.fill('#otpCode', await code()); await p.waitForTimeout(3500);
  for (const h of ['studio', 'studio-orders', 'studio-order-' + oid, 'studio-archive', 'studio-settings']) { await go('#' + h); await state(p, h.replace(oid, '…'), vpName, { layout: vpName === 'mobile' }); }
  for (const tab of ['materials', 'script', 'tasks', 'deliver', 'comms']) { await go('#studio-order-' + oid); const t = await p.$(`[data-tab="${tab}"]`); if (!t) continue; await t.click(); await p.waitForTimeout(400); await axeScan(p, 'studio order tab: ' + tab, vpName); }
  await b.close();
}

(async () => {
  const t0 = Date.now();
  if (ONLY !== 'mobile') await run('desktop', { viewport: { width: 1280, height: 900 } });
  if (ONLY !== 'desktop') await run('mobile', { ...devices['iPhone 13'], defaultBrowserType: undefined });
  // every route should have its own title (2.4.2)
  for (const [vp, list] of Object.entries(titles)) { const uniq = new Set(list.map((x) => x[1])); if (uniq.size < Math.min(4, list.length)) add({ state: 'all routes', vp, test: 'structure', rule: 'page-title', impact: 'moderate', sc: '2.4.2', msg: 'page title does not change between routes ("' + [...uniq].slice(0, 3).join('", "') + '")', where: [] }); }
  for (const e of pageErrors) add({ state: 'runtime', vp: '', test: 'js', rule: 'page-error', impact: 'serious', sc: '', msg: e, where: [] });
  const real = findings.filter((f) => !f.advisory);
  const by = {}; for (const f of findings) { const k = `${f.advisory ? 'advisory' : f.impact}|${f.test}|${f.rule}|${f.sc}`; (by[k] = by[k] || { f, states: [] }).states.push(f.vp + ':' + f.state); }
  const order = { critical: 0, serious: 1, moderate: 2, minor: 3, advisory: 4 };
  const rows = Object.entries(by).sort((a, b) => order[a[0].split('|')[0]] - order[b[0].split('|')[0]]);
  for (const [k, { f, states }] of rows) console.log(`[${k.split('|')[0]}] ${f.test}/${f.rule} (${f.sc}) ×${states.length} — ${f.msg}\n    states: ${[...new Set(states)].slice(0, 6).join('; ')}${states.length > 6 ? ' …' : ''}${f.where.length ? '\n    e.g. ' + f.where.slice(0, 2).join(' | ') : ''}`);
  console.log(`\n${coverage.length} states tested in ${Math.round((Date.now() - t0) / 1000)}s · ${real.length} findings (${rows.filter((r) => !r[0].startsWith('advisory')).length} distinct) · ${findings.length - real.length} advisory`);
  if (JSON_OUT) fs.writeFileSync(JSON_OUT, JSON.stringify({ base: BASE, date: new Date().toISOString(), axe: require('axe-core/package.json').version, coverage, findings }, null, 1));
  if (STRICT && real.length) { console.error('accessibility check failed'); process.exit(1); }
})().catch((e) => { console.error(e); process.exit(2); });
