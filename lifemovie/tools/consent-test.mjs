// Cookie choice, visit statistics and ad measurement (js/consent.js) in a simulated browser.
// Run: node tools/consent-test.mjs <lifemovie dir>   (needs jsdom: NODE_PATH=<dir with node_modules/jsdom>)
import fs from 'node:fs'; import { createRequire } from 'node:module';
const require = createRequire(process.env.NODE_PATH ? process.env.NODE_PATH + '/' : import.meta.url);
const { JSDOM } = require('jsdom');
const dir = process.argv[2] || '.';
const SRC = fs.readFileSync(`${dir}/js/consent.js`, 'utf8');
const PIX = '123456789012345';
const CLA = 'abc123xyz9';
let fails = 0; const ok = (c, m) => { if (!c) { fails++; console.error('FAIL', m); } else console.log('ok  ', m); };

async function page({ url = 'https://lifemovie.co.il/#home', pixel = true, clarity = false, store = {}, session = {}, cookie = '' } = {}) {
  const dom = new JSDOM('<!DOCTYPE html><html><head></head><body><div id="app"></div></body></html>', { url, runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  for (const [k, v] of Object.entries(store)) w.localStorage.setItem(k, v);
  for (const [k, v] of Object.entries(session)) w.sessionStorage.setItem(k, v);
  if (cookie) w.document.cookie = cookie;
  w.LM = { ui: { toast: (m) => { w.__toast = m; } } };
  w.eval(SRC.replace(/const META_PIXEL = '\d*';/, `const META_PIXEL = '${pixel ? PIX : ''}';`).replace(/const CLARITY_ID = '[a-z0-9]*';/i, `const CLARITY_ID = '${clarity ? CLA : ''}';`));
  if (w.document.readyState === 'loading') await new Promise((r) => w.document.addEventListener('DOMContentLoaded', r));
  return w;
}
const q = (w) => (w.fbq && w.fbq.queue ? w.fbq.queue.map((a) => Array.from(a)) : []);
const tracks = (w, ev) => q(w).filter((a) => a[0] === 'track' && a[1] === ev);
const hash = (w, h) => { w.location.hash = h; w.dispatchEvent(new w.HashChangeEvent('hashchange')); };
const scripts = (w) => Array.from(w.document.querySelectorAll('script')).map((s) => s.src);

// 1. no pixel ID yet: statistics only, nothing to choose
let w = await page({ pixel: false });
const cf = w.document.querySelector('script[data-cf-beacon]');
ok(cf && cf.src === 'https://static.cloudflareinsights.com/beacon.min.js', 'statistics script loads on the live site');
ok(cf && JSON.parse(cf.getAttribute('data-cf-beacon')).token === '6dc2db9ef3d944b0b49e44c005bafec3', 'statistics script carries the site token');
ok(!w.document.getElementById('ckBanner'), 'no banner without a pixel');
ok(w.LM.consent.footerLink() === '', 'no footer link without a pixel');
ok(!scripts(w).some((s) => s.includes('facebook')), 'no Meta script without a pixel');

// 2. localhost / tests: nothing third-party at all
w = await page({ url: 'http://localhost:8787/#home' });
ok(!w.document.querySelector('script[data-cf-beacon]') && !scripts(w).some((s) => s.includes('facebook')), 'nothing loads off the live site');

// 3. first visit with a pixel: banner, and Meta waits
w = await page();
const b = w.document.getElementById('ckBanner');
ok(!!b, 'banner shows on first visit');
ok(b && b.getAttribute('role') === 'region' && b.getAttribute('aria-label') === 'בחירת עוגיות', 'banner is a labelled region');
ok(b && b.querySelectorAll('[data-ck]').length === 2 && b.querySelector('a[href="#privacy"]'), 'banner has two choice buttons and the privacy link');
ok(b && b.querySelector('[data-ck-x]') && b.querySelector('[data-ck-x]').getAttribute('aria-label'), 'banner has a labelled close button');
ok(!w.fbq && !scripts(w).some((s) => s.includes('facebook')), 'Meta does not load before a choice');
ok(w.LM.consent.footerLink().includes('data-cookie-settings'), 'footer link offered');

// 4. "only necessary"
b.querySelector('[data-ck="0"]').click();
ok(!w.document.getElementById('ckBanner'), 'banner closes after "only necessary"');
ok(JSON.parse(w.localStorage.getItem('lm_consent')).ads === false, 'refusal saved');
ok(!w.fbq, 'Meta still not loaded after refusal');
w = await page({ store: { lm_consent: w.localStorage.getItem('lm_consent') } });
ok(!w.document.getElementById('ckBanner') && !w.fbq, 'refusal remembered on the next visit');

// 5. accept
w = await page();
w.document.querySelector('#ckBanner [data-ck="1"]').click();
const saved = JSON.parse(w.localStorage.getItem('lm_consent'));
ok(saved.ads === true && saved.ver === '1' && !isNaN(Date.parse(saved.at)), 'consent saved with date and version');
ok(scripts(w).includes('https://connect.facebook.net/en_US/fbevents.js'), 'Meta script loads after consent');
const Q = q(w);
ok(Q.some((a) => a[0] === 'set' && a[1] === 'autoConfig' && a[2] === false && a[3] === PIX), 'automatic form and button scanning off');
ok(Q.some((a) => a[0] === 'consent' && a[1] === 'grant'), 'consent granted to Meta');
ok(Q.some((a) => a[0] === 'init' && a[1] === PIX && a.length === 2), 'init with the pixel ID and no customer data');
ok(tracks(w, 'PageView').length === 1, 'one page view on accept');
ok(w.fbq.disablePushState === true, "Meta's own automatic page views are off");

// 6. which pages are measured
hash(w, '#draft-abc123'); hash(w, '#track-abc123'); hash(w, '#my'); hash(w, '#studio-orders'); hash(w, '#edit-abc-1');
ok(tracks(w, 'PageView').length === 1, 'no page views on order, personal area or studio pages');
hash(w, '#start');
ok(tracks(w, 'PageView').length === 2 && tracks(w, 'InitiateCheckout').length === 1, 'order form: page view + start of order');
hash(w, '#home'); hash(w, '#start');
ok(tracks(w, 'InitiateCheckout').length === 1, 'start of order counted once per visit');

// 7. purchase: amount only
w.LM.track.purchase({ id: 'o1', code: 'LM-1042', pkg: 'premium', contact: { name: 'דנה', phone: '0501234567', email: 'd@x.co' }, hero: { name: 'סבא' } }, 1290);
const p = tracks(w, 'Purchase')[0];
ok(p && p[2].value === 1290 && p[2].currency === 'ILS' && p[3].eventID === 'order-LM-1042', 'purchase sent with amount, currency and order code');
ok(p && !/דנה|0501234567|d@x\.co|סבא/.test(JSON.stringify(p)), 'purchase carries no name, phone, email or story');

// 8. returning visitor who accepted: no banner, Meta loads
w = await page({ store: { lm_consent: JSON.stringify(saved) } });
ok(!w.document.getElementById('ckBanner') && scripts(w).some((s) => s.includes('fbevents')), 'consent remembered on the next visit');

// 9. change of mind from the footer link
w = await page({ store: { lm_consent: JSON.stringify(saved) }, cookie: '_fbp=fb.1.123.456; path=/' });
ok(w.document.cookie.includes('_fbp'), '(setup) Meta cookie present');
const a = w.document.createElement('a'); a.href = '#'; a.setAttribute('data-cookie-settings', ''); w.document.body.appendChild(a); a.click();
ok(!!w.document.getElementById('ckBanner'), 'footer link reopens the choice');
w.document.querySelector('#ckBanner [data-ck="0"]').click();
ok(q(w).some((x) => x[0] === 'consent' && x[1] === 'revoke'), 'consent revoked at Meta');
ok(!w.document.cookie.includes('_fbp'), 'Meta cookie deleted');
ok(JSON.parse(w.localStorage.getItem('lm_consent')).ads === false, 'withdrawal saved');

// 10. the studio is not asked; a new text version asks again
w = await page({ url: 'https://lifemovie.co.il/#studio' });
ok(!w.document.getElementById('ckBanner'), 'no banner in the studio');
w = await page({ store: { lm_consent: JSON.stringify({ ads: true, at: '2026-01-01T00:00:00Z', ver: '0' }) } });
ok(!!w.document.getElementById('ckBanner') && !w.fbq, 'an old consent version asks again and loads nothing');

// 11. the site's CSP lets these hosts in, and nothing else new
const hdr = fs.readFileSync(`${dir}/_headers`, 'utf8');
const csp = (hdr.match(/Content-Security-Policy: (.*)/) || [])[1] || '';
const dirOf = (n) => (csp.split(';').map((s) => s.trim()).find((s) => s.startsWith(n + ' ')) || '');
ok(dirOf('script-src') === "script-src 'self' https://static.cloudflareinsights.com https://connect.facebook.net https://*.clarity.ms", 'CSP script-src');
ok(dirOf('connect-src').includes('https://*.clarity.ms') && dirOf('img-src').includes('https://*.clarity.ms'), 'CSP lets Clarity send and show');
ok(dirOf('connect-src').includes('https://cloudflareinsights.com') && dirOf('connect-src').includes('https://www.facebook.com'), 'CSP connect-src');
ok(dirOf('img-src').includes('https://www.facebook.com'), 'CSP img-src');
ok(!/unsafe-inline/.test(dirOf('script-src')), 'still no inline scripts');

// 12. Microsoft Clarity: same "מאשר/ת", masks, order-form funnel
const cq = (w) => (w.clarity && w.clarity.q ? w.clarity.q.map((a) => Array.from(a)) : []);
const cev = (w) => cq(w).filter((a) => a[0] === 'event').map((a) => a[1]);
w = await page({ clarity: true });
ok(!scripts(w).some((s) => s.includes('clarity')) && !w.clarity, 'Clarity does not load before a choice');
ok(/Microsoft/.test(w.document.getElementById('ckBanner').textContent) && /Meta/.test(w.document.getElementById('ckBanner').textContent), 'banner names both Meta and Clarity');
ok(!w.document.getElementById('app').hasAttribute('data-clarity-mask'), 'home page is not masked');
hash(w, '#my'); ok(w.document.getElementById('app').getAttribute('data-clarity-mask') === 'true', 'personal area masked whole');
hash(w, '#track-abc'); ok(w.document.getElementById('app').getAttribute('data-clarity-mask') === 'true', 'order page masked whole');
hash(w, '#edit-abc-1'); ok(w.document.getElementById('app').getAttribute('data-clarity-mask') === 'true', 'paid order editing masked whole');
hash(w, '#studio-orders'); ok(w.document.getElementById('app').getAttribute('data-clarity-mask') === 'true', 'studio masked whole');
hash(w, '#start'); ok(!w.document.getElementById('app').hasAttribute('data-clarity-mask'), 'order form not masked whole (its body masks itself)');
hash(w, '#draft-ord-abc'); ok(!w.document.getElementById('app').hasAttribute('data-clarity-mask'), 'draft form not masked whole');
w.LM.track.step('start'); w.LM.track.event('code_sent');
ok(!w.clarity, 'no step events before consent');
w.document.querySelector('#ckBanner [data-ck="1"]').click();
ok(scripts(w).includes('https://www.clarity.ms/tag/' + CLA), 'Clarity loads after consent');
ok(cq(w).some((a) => a[0] === 'consentv2' && a[1].analytics_Storage === 'granted' && a[1].ad_Storage === 'denied'), 'Clarity told: analytics yes, ads no');
ok(cev(w).includes('step_1_package_details'), 'step already open is reported once Clarity loads');
ok(JSON.parse(w.localStorage.getItem('lm_consent')).ver === '2', 'consent version 2 with Clarity');
w.LM.track.step('start'); ok(cev(w).filter((e) => e === 'step_1_package_details').length === 1, 'a redraw of the same step is not counted again');
w.LM.track.event('code_sent'); w.LM.track.event('code_ok');
w.LM.track.step('story'); w.LM.track.step('photos'); w.LM.track.event('photos_added'); w.LM.track.step('pay'); w.LM.track.event('pay_clicked'); w.LM.track.event('pay_not_open');
w.LM.track.event('Dana 0501234567');
ok(JSON.stringify(cev(w)) === JSON.stringify(['step_1_package_details', 'code_sent', 'code_ok', 'step_2_story', 'step_3_photos', 'photos_added', 'step_4_payment', 'pay_clicked', 'pay_not_open']), 'funnel events in order, unknown names dropped');
ok(cq(w).some((a) => a[0] === 'upgrade'), 'recordings of order-form visits are kept');
w.LM.track.purchase({ id: 'o1', code: 'LM-1', pkg: 'story', contact: { name: 'דנה' } }, 990);
ok(cev(w).includes('payment_done'), 'payment reported to Clarity');
ok(!/דנה|0501234567/.test(JSON.stringify(cq(w))), 'nothing personal sent to Clarity');
ok(!cq(w).some((a) => a[0] === 'identify'), 'no identify call');

// 13. Clarity accepted earlier: loads; an old (Meta-only) consent asks again
const saved2 = w.localStorage.getItem('lm_consent');
w = await page({ clarity: true, store: { lm_consent: saved2 } });
ok(!w.document.getElementById('ckBanner') && scripts(w).some((s) => s.includes('clarity.ms/tag')), 'Clarity consent remembered');
w = await page({ clarity: true, store: { lm_consent: JSON.stringify(saved) } });
ok(!!w.document.getElementById('ckBanner') && !w.clarity && !w.fbq, 'a Meta-only consent is asked again once Clarity is on');
w = await page({ clarity: true, pixel: false });
ok(/Microsoft Clarity/.test(w.document.getElementById('ckBanner').textContent) && !/Meta/.test(w.document.getElementById('ckBanner').textContent), 'Clarity alone: banner names only Clarity');
w = await page({ clarity: false });
ok(!w.document.getElementById('app').hasAttribute('data-clarity-mask') && !/Clarity/.test(w.document.getElementById('ckBanner').textContent), 'no Clarity ID: nothing about Clarity');
w = await page({ url: 'http://localhost:8787/#home', clarity: true, store: { lm_consent: saved2 } });
ok(!scripts(w).some((s) => s.includes('clarity')), 'Clarity does not load off the live site');

// 14. withdrawal: Clarity told, its cookies deleted, page reloads
w = await page({ clarity: true, store: { lm_consent: saved2 }, cookie: '_clck=abc; path=/' });
w.document.cookie = '_clsk=def; path=/';
const a2 = w.document.createElement('a'); a2.href = '#'; a2.setAttribute('data-cookie-settings', ''); w.document.body.appendChild(a2); a2.click();
w.document.querySelector('#ckBanner [data-ck="0"]').click();
ok(cq(w).some((x) => x[0] === 'consentv2' && x[1].analytics_Storage === 'denied') && cq(w).some((x) => x[0] === 'consent' && x[1] === false), 'Clarity told consent is withdrawn');
ok(!/_clck|_clsk/.test(w.document.cookie), 'Clarity cookies deleted');

// 15. the X: closes without a choice, nothing loads, back on a later visit
w = await page({ clarity: true });
w.document.querySelector('#ckBanner [data-ck-x]').click();
ok(!w.document.getElementById('ckBanner'), 'X closes the banner');
ok(!w.localStorage.getItem('lm_consent'), 'X saves no choice');
ok(!w.fbq && !w.clarity && !scripts(w).some((s) => /facebook|clarity/.test(s)), 'nothing that needs consent loads after X');
ok(w.LM.consent.agreed() === false && w.LM.track.adMeta() === null, 'after X there is no consent and no ad details for the server');
hash(w, 'start');
ok(!w.fbq && !w.document.getElementById('ckBanner'), 'after X, moving on loads nothing and the banner stays away');
const xs = w.sessionStorage.getItem('lm_ck_x');
w = await page({ clarity: true, session: { lm_ck_x: xs } });
ok(!w.document.getElementById('ckBanner') && !w.fbq && !w.clarity, 'same visit (next page load): banner stays closed, nothing loads');
const a3 = w.document.createElement('a'); a3.href = '#'; a3.setAttribute('data-cookie-settings', ''); w.document.body.appendChild(a3); a3.click();
ok(!!w.document.getElementById('ckBanner'), 'after X the footer link still opens the choice');
w = await page({ clarity: true });
ok(!!w.document.getElementById('ckBanner'), 'a later visit asks again');

if (fails) { console.error(fails + ' failed'); process.exit(1); }
console.log('consent passed');
