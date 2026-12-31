// The site's own visit statistics (js/stats.js) with the cookie choice (js/consent.js), in a simulated browser.
// Run: node tools/stats-test.mjs <lifemovie dir>   (needs jsdom: NODE_PATH=<dir with node_modules/jsdom>)
import fs from 'node:fs'; import { createRequire } from 'node:module';
const require = createRequire(process.env.NODE_PATH ? process.env.NODE_PATH + '/' : import.meta.url);
const { JSDOM } = require('jsdom');
const dir = process.argv[2] || '.';
const CONSENT = fs.readFileSync(`${dir}/js/consent.js`, 'utf8').replace(/const CLARITY_ID = '[a-z0-9]*';/i, "const CLARITY_ID = '';");
const STATS = fs.readFileSync(`${dir}/js/stats.js`, 'utf8');
let fails = 0; const ok = (c, m) => { if (!c) { fails++; console.error('FAIL', m); } else console.log('ok  ', m); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function page({ url = 'https://lifemovie.co.il/#home', referrer = '', consent = null, session = {}, studio = false, ua = '' } = {}) {
  const dom = new JSDOM('<!DOCTYPE html><html><head></head><body><div id="app"><a id="go" href="#start">להזמנה</a><a id="pk" href="#start" data-pkg="story">חבילה</a></div></body></html>', { url, ...(referrer ? { referrer } : {}), runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  if (consent !== null) w.localStorage.setItem('lm_consent', JSON.stringify({ ads: consent, at: 1, ver: '1' }));
  for (const [k, v] of Object.entries(session)) w.sessionStorage.setItem(k, v);
  w.Blob = class { constructor(p) { this.t = p.join(''); } };
  w.__sent = []; w.navigator.sendBeacon = (u, blob) => { w.__sent.push({ u, b: JSON.parse(blob.t) }); return true; };
  if (ua) Object.defineProperty(w.navigator, 'userAgent', { value: ua, configurable: true });
  w.LM = { ui: { toast: () => {} }, data: { isStudio: studio } };
  w.eval(CONSENT.replace(/const META_PIXEL = '\d*';/, "const META_PIXEL = '123456789012345';"));
  w.eval(STATS);
  return w;
}
const flushNow = async (w) => { w.document.dispatchEvent(new w.Event('visibilitychange')); Object.defineProperty(w.document, 'visibilityState', { value: 'hidden', configurable: true }); w.document.dispatchEvent(new w.Event('visibilitychange')); await wait(20); };
const names = (w) => w.__sent.flatMap((s) => s.b.e.map((e) => e.n));
const hash = (w, h) => { w.location.hash = h; w.dispatchEvent(new w.HashChangeEvent('hashchange')); };

// 1. a first visit from an Instagram ad, no choice yet: counted, with the source, and no visit id
let w = await page({ url: 'https://lifemovie.co.il/?utm_source=ig&utm_campaign=dec_launch#home' });
await wait(5); w.document.getElementById('go').click(); w.document.getElementById('pk').click();
w.LM.track.step('start');
await flushNow(w);
ok(w.__sent.length && w.__sent.every((s) => s.u === '/api/t'), 'sends to the site\'s own endpoint');
ok(JSON.stringify(names(w)) === JSON.stringify(['visit', 'pv_home', 'cta_order', 'cta_pkg', 'step_1_package_details']), 'visit, home page, clicks and the first step: ' + names(w));
ok(w.__sent[0].b.src === 'instagram' && w.__sent[0].b.camp === 'dec_launch', 'source and campaign from the ad link');
ok(w.__sent.every((s) => s.b.v === ''), 'no visit id without consent');
ok(!w.sessionStorage.getItem('lm_v'), 'nothing identifying stored without consent');
const step1 = w.__sent.flatMap((s) => s.b.e).find((e) => e.n === 'step_1_package_details');
ok(typeof step1.ms === 'number' && step1.ms >= 0, 'the step carries the time since the visit began');

// 2. a refresh in the same tab is not a second visit, and a step is counted once
const st = w.sessionStorage.getItem('lm_st');
w = await page({ session: { lm_st: st } }); await wait(5); w.LM.track.step('start'); await flushNow(w);
ok(!names(w).includes('visit') && !names(w).includes('step_1_package_details'), 'refresh: no second visit, no second step');

// 3. with consent: a visit id goes with the events, and withdrawing deletes it
w = await page({ consent: true, referrer: 'https://l.facebook.com/' }); await wait(5); await flushNow(w);
const v = w.__sent[0] && w.__sent[0].b.v;
ok(/^[A-Za-z0-9]{16}$/.test(v || ''), 'consented visit has a random visit id');
ok(w.__sent[0].b.src === 'facebook', 'source from the referring site');
w.LM.stats.forget(); ok(!w.sessionStorage.getItem('lm_v'), 'withdrawing deletes the visit id');

// 3b. Instagram's and Facebook's in-app browsers send no referrer: the app is the source; a utm tag still wins
const IG_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 300.0.0.0';
const FB_UA = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/450.0.0.0;]';
w = await page({ ua: IG_UA }); await wait(5); await flushNow(w); ok(w.__sent[0].b.src === 'instagram', 'Instagram in-app browser without referrer counts as instagram');
w = await page({ ua: FB_UA }); await wait(5); await flushNow(w); ok(w.__sent[0].b.src === 'facebook', 'Facebook in-app browser without referrer counts as facebook');
w = await page({ ua: IG_UA, url: 'https://lifemovie.co.il/?utm_source=whatsapp#home' }); await wait(5); await flushNow(w); ok(w.__sent[0].b.src === 'whatsapp', 'a utm tag wins over the in-app browser');
w = await page({ url: 'https://lifemovie.co.il/?utm_source=facebook&utm_medium=social#home' }); await wait(5); await flushNow(w); ok(w.__sent[0].b.src === 'facebook', 'the facebook link he posts');
w = await page({ ua: 'Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 Mobile/15E148 musical_ly_34.1.0 BytedanceWebview/d8a21c6' }); await wait(5); await flushNow(w); ok(w.__sent[0].b.src === 'tiktok', 'TikTok in-app browser counts as tiktok');
w = await page({ url: 'https://lifemovie.co.il/?utm_source=tiktok&utm_medium=social#home' }); await wait(5); await flushNow(w); ok(w.__sent[0].b.src === 'tiktok', 'the tiktok link he posts');
w = await page(); await wait(5); await flushNow(w); ok(w.__sent[0].b.src === 'direct', 'a plain browser with no referrer is direct');

// 4. order events go through the whitelist only, with nothing personal
w = await page(); await wait(5); w.LM.track.event('code_wrong'); w.LM.track.event('my phone 0501234567'); await flushNow(w);
ok(names(w).includes('code_wrong') && !JSON.stringify(w.__sent).includes('0501234567'), 'only named events, nothing typed');

// 5. not counted: the studio, an admin, or off the live site
w = await page({ url: 'https://lifemovie.co.il/#studio' }); await wait(5); await flushNow(w); ok(!w.__sent.length, 'studio pages are not counted');
w = await page({ studio: true }); await wait(5); await flushNow(w); ok(!w.__sent.length, 'an admin is not counted');
w = await page({ url: 'http://localhost:8787/#home' }); await wait(5); await flushNow(w); ok(!w.__sent.length, 'nothing off the live site');

// 6. legal pages and the personal area are counted by kind only
w = await page(); await wait(5); hash(w, '#privacy'); hash(w, '#track-ABC123'); await flushNow(w);
ok(names(w).includes('pv_legal') && names(w).includes('pv_track') && !JSON.stringify(w.__sent).includes('ABC123'), 'page kinds, never the order code');

// 7. how long the site stays in view and which home sections were reached: once each, no exact times, nothing while the tab is hidden
w = await page({ session: { lm_st: JSON.stringify({ src: 'facebook', camp: '', sent: ['visit'], last: Date.now(), on: 9 }) } });
{ const s = w.document.createElement('section'); s.dataset.see = 'compare'; w.document.body.appendChild(s); const t = w.document.createElement('section'); t.dataset.see = 'end'; t.getBoundingClientRect = () => ({ top: 5000 }); w.document.body.appendChild(t); }
w.dispatchEvent(new w.Event('scroll')); await wait(1100); w.dispatchEvent(new w.Event('scroll')); await wait(300); await flushNow(w);
ok(names(w).filter((n) => n === 'stay_10').length === 1 && !names(w).includes('stay_3'), 'the 10 second mark, once, going on from the seconds before the refresh: ' + names(w));
ok(names(w).filter((n) => n === 'see_compare').length === 1 && !names(w).includes('see_end'), 'a section in view is counted once, one below the screen is not');
{ const on = JSON.parse(w.sessionStorage.getItem('lm_st')).on; await wait(1200); ok(JSON.parse(w.sessionStorage.getItem('lm_st')).on === on, 'a hidden tab does not count time'); }
w = await page(); await wait(5); w.LM.track.step('event'); w.LM.track.step('start'); await flushNow(w);
ok(names(w).join().includes('step_0_event,step_1_package_details'), 'the event step comes before the package step');

if (fails) { console.error(fails + ' failed'); process.exit(1); }
console.log('stats passed'); process.exit(0); // the pages' clocks are still running
