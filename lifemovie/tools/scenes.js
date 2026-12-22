// Renders fictional demo illustrations (no real people) to PNG with Playwright.
// Usage: node tools/scenes.js  -> tools/out/<name>.png
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const OUT = path.join(__dirname, 'out');
fs.mkdirSync(OUT, { recursive: true });

const W = 1200, H = 900;
// simple flat person: x,y = feet center; s = scale; c = clothing; hair color; skin
function person(x, y, s, c, opt = {}) {
  const skin = opt.skin || '#e9b48f', hair = opt.hair || '#3b2a20';
  const h = 300 * s, headR = 30 * s, bodyW = 78 * s;
  const top = y - h;
  const dress = opt.dress;
  return `<g>
    <ellipse cx="${x}" cy="${y + 4 * s}" rx="${50 * s}" ry="${9 * s}" fill="#000" opacity=".18"/>
    ${dress
      ? `<path d="M${x - bodyW * .45} ${top + 95 * s} L${x + bodyW * .45} ${top + 95 * s} L${x + bodyW * .9} ${y} L${x - bodyW * .9} ${y} Z" fill="${c}"/>`
      : `<rect x="${x - 26 * s}" y="${top + 180 * s}" width="${22 * s}" height="${h - 180 * s}" rx="${8 * s}" fill="${opt.legs || '#2b3550'}"/>
         <rect x="${x + 4 * s}" y="${top + 180 * s}" width="${22 * s}" height="${h - 180 * s}" rx="${8 * s}" fill="${opt.legs || '#2b3550'}"/>`}
    <rect x="${x - bodyW / 2}" y="${top + 72 * s}" width="${bodyW}" height="${dress ? 70 * s : 125 * s}" rx="${26 * s}" fill="${c}"/>
    <rect x="${x - bodyW / 2 - 14 * s}" y="${top + 82 * s}" width="${18 * s}" height="${100 * s}" rx="${9 * s}" fill="${c}" transform="rotate(${opt.armL || 8} ${x - bodyW / 2} ${top + 82 * s})"/>
    <rect x="${x + bodyW / 2 - 4 * s}" y="${top + 82 * s}" width="${18 * s}" height="${100 * s}" rx="${9 * s}" fill="${c}" transform="rotate(${opt.armR || -8} ${x + bodyW / 2} ${top + 82 * s})"/>
    <rect x="${x - 9 * s}" y="${top + 52 * s}" width="${18 * s}" height="${26 * s}" fill="${skin}"/>
    <circle cx="${x}" cy="${top + 36 * s}" r="${headR}" fill="${skin}"/>
    ${opt.bald ? `<path d="M${x - headR} ${top + 36 * s} a${headR} ${headR} 0 0 1 ${headR * .5} -${headR * .7}" stroke="${hair}" stroke-width="${7 * s}" fill="none"/>`
      : opt.long ? `<path d="M${x - headR - 4 * s} ${top + 70 * s} Q${x - headR - 8 * s} ${top} ${x} ${top + 2 * s} Q${x + headR + 8 * s} ${top} ${x + headR + 4 * s} ${top + 70 * s} L${x + headR - 6 * s} ${top + 40 * s} Q${x} ${top + 16 * s} ${x - headR + 6 * s} ${top + 40 * s} Z" fill="${hair}"/>`
      : `<path d="M${x - headR} ${top + 34 * s} Q${x - headR} ${top + 2 * s} ${x} ${top + 4 * s} Q${x + headR + 2 * s} ${top + 4 * s} ${x + headR} ${top + 30 * s} Q${x} ${top + 18 * s} ${x - headR} ${top + 34 * s} Z" fill="${hair}"/>`}
    ${opt.veil ? `<path d="M${x - 10 * s} ${top + 6 * s} Q${x + 70 * s} ${top + 60 * s} ${x + 60 * s} ${top + 240 * s} L${x + 20 * s} ${top + 230 * s} Q${x + 40 * s} ${top + 80 * s} ${x - 10 * s} ${top + 6 * s}" fill="#fff" opacity=".7"/>` : ''}
  </g>`;
}

const scenes = {
  childhood: `
  <defs><linearGradient id="sk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9fd0ea"/><stop offset="1" stop-color="#f6e2b8"/></linearGradient>
  <linearGradient id="rd" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c9b79a"/><stop offset="1" stop-color="#a8936f"/></linearGradient></defs>
  <rect width="${W}" height="${H}" fill="url(#sk)"/>
  <circle cx="930" cy="190" r="70" fill="#fff4cf" opacity=".9"/>
  <g fill="#f3ede1" stroke="#d8cdb8" stroke-width="3">
    <rect x="40" y="300" width="330" height="330"/><rect x="420" y="360" width="260" height="270"/><rect x="760" y="330" width="380" height="300"/>
  </g>
  <g fill="#6f8aa3">${[0,1,2].map(i=>`<rect x="${80+i*100}" y="350" width="60" height="80" rx="4"/><rect x="${80+i*100}" y="470" width="60" height="80" rx="4"/>`).join('')}
  ${[0,1].map(i=>`<rect x="${460+i*110}" y="410" width="70" height="70" rx="4"/>`).join('')}
  ${[0,1,2].map(i=>`<rect x="${800+i*115}" y="380" width="70" height="90" rx="4"/>`).join('')}</g>
  <g fill="#e2d6bf"><rect x="40" y="440" width="330" height="10"/><rect x="760" y="490" width="380" height="12"/></g>
  <rect x="540" y="520" width="60" height="110" fill="#8a5a3c"/>
  <g><rect x="700" y="250" width="26" height="380" fill="#7a6250"/>
    <circle cx="713" cy="230" r="110" fill="#5f8f5a"/><circle cx="640" cy="290" r="80" fill="#6c9b62"/><circle cx="790" cy="285" r="85" fill="#557f50"/></g>
  <rect y="630" width="${W}" height="270" fill="url(#rd)"/>
  <rect y="630" width="${W}" height="22" fill="#d9ccb3"/>
  <g transform="translate(470 790)">
    <circle cx="-95" cy="0" r="62" fill="none" stroke="#2c2c2c" stroke-width="10"/><circle cx="105" cy="0" r="62" fill="none" stroke="#2c2c2c" stroke-width="10"/>
    <path d="M-95 0 L-10 -80 L70 -80 L105 0 M-10 -80 L10 0 L-95 0 M10 0 L70 -80" stroke="#b33a2c" stroke-width="10" fill="none" stroke-linejoin="round"/>
    <path d="M-20 -100 L5 -100 M70 -80 L60 -120 L90 -125" stroke="#2c2c2c" stroke-width="9" fill="none" stroke-linecap="round"/>
  </g>
  ${person(475, 705, .62, '#f2c14e', { legs: '#3f5a8a', armL: -40, armR: 30, hair: '#4a3020' })}
  <g opacity=".85">${person(1010, 720, .55, '#7aa6c2', { dress: true, long: true, hair: '#2a1d15' })}${person(1090, 720, .58, '#a35d4b', { hair: '#1d1612' })}</g>`,

  wedding: `
  <defs><radialGradient id="wg" cx=".5" cy=".35" r=".8"><stop offset="0" stop-color="#3c4f7d"/><stop offset="1" stop-color="#121a33"/></radialGradient>
  <radialGradient id="glow"><stop offset="0" stop-color="#ffe7a6" stop-opacity=".9"/><stop offset="1" stop-color="#ffe7a6" stop-opacity="0"/></radialGradient></defs>
  <rect width="${W}" height="${H}" fill="url(#wg)"/>
  ${Array.from({length:40},(_,i)=>{const x=60+i*28,y=120+Math.sin(i/3)*40;return `<circle cx="${x}" cy="${y}" r="26" fill="url(#glow)"/><circle cx="${x}" cy="${y}" r="5" fill="#fff3c9"/>`}).join('')}
  <path d="M40 120 Q600 220 1160 110" stroke="#fff3c9" stroke-width="2" fill="none" opacity=".5"/>
  <rect x="300" y="250" width="16" height="520" fill="#d8c7a4"/><rect x="884" y="250" width="16" height="520" fill="#d8c7a4"/>
  <path d="M260 250 Q600 170 940 250 L940 290 Q600 220 260 290 Z" fill="#f4ecdc"/>
  <path d="M270 280 Q600 215 930 280" stroke="#e8d9b8" stroke-width="10" fill="none"/>
  <rect y="770" width="${W}" height="130" fill="#20253a"/>
  <rect x="200" y="760" width="800" height="18" rx="9" fill="#3a3550" opacity=".6"/>
  ${person(530, 780, 1.25, '#fbf7ee', { dress: true, long: true, hair: '#3a2416', veil: true, armR: -20 })}
  ${person(680, 780, 1.32, '#1f2433', { legs: '#1b1f2c', hair: '#20150e', armL: 20 })}
  <circle cx="610" cy="560" r="20" fill="#f6d2d8"/><circle cx="625" cy="575" r="16" fill="#f3e6b2"/><circle cx="598" cy="578" r="15" fill="#fff"/>`,

  beach: `
  <defs><linearGradient id="bs" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7fc4e6"/><stop offset="1" stop-color="#e9f4f4"/></linearGradient>
  <linearGradient id="sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2f86ad"/><stop offset="1" stop-color="#5fb3c9"/></linearGradient></defs>
  <rect width="${W}" height="${H}" fill="url(#bs)"/>
  <circle cx="220" cy="170" r="80" fill="#fff6d6"/>
  <ellipse cx="900" cy="150" rx="120" ry="28" fill="#fff" opacity=".8"/><ellipse cx="980" cy="135" rx="80" ry="24" fill="#fff" opacity=".9"/>
  <rect y="430" width="${W}" height="190" fill="url(#sea)"/>
  ${[0,1,2,3].map(i=>`<path d="M0 ${470+i*40} Q150 ${458+i*40} 300 ${470+i*40} T600 ${470+i*40} T900 ${470+i*40} T1200 ${470+i*40}" stroke="#d8f0f5" stroke-width="3" fill="none" opacity=".55"/>`).join('')}
  <path d="M0 600 Q300 580 600 600 T1200 595 L1200 900 L0 900 Z" fill="#ecd7a6"/>
  <path d="M0 600 Q300 580 600 600 T1200 595" stroke="#fff" stroke-width="8" fill="none" opacity=".8"/>
  <g transform="translate(860 470)"><rect x="-5" y="0" width="10" height="300" fill="#7a5a3a"/>
    <path d="M-200 30 Q0 -110 200 30 Z" fill="#d6463d"/><path d="M-200 30 Q-120 -40 -66 -26 L-66 30 Z M66 -26 Q120 -40 200 30 L66 30 Z" fill="#f4efe4"/></g>
  <rect x="740" y="740" width="230" height="40" rx="8" fill="#3a7fb4" transform="rotate(-4 855 760)"/>
  ${person(330, 800, .95, '#e66a4f', { legs: '#2f3c66', armR: -60, hair: '#2d1e15' })}
  ${person(470, 800, .9, '#f4c64e', { dress: true, long: true, hair: '#5a3420', armL: 50 })}
  ${person(590, 810, .55, '#4fa3a5', { legs: '#e8e2d2', armL: -50, armR: 60, hair: '#5a3420' })}
  ${person(680, 815, .48, '#f08fa4', { dress: true, long: true, hair: '#3b2a20', armR: -70 })}
  <circle cx="210" cy="760" r="34" fill="#fff"/><path d="M178 752 Q210 730 242 752 M182 776 Q210 795 238 776" stroke="#e24b4b" stroke-width="8" fill="none"/>`,

  career: `
  <defs><linearGradient id="wl" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#5a4637"/><stop offset="1" stop-color="#3a2d24"/></linearGradient>
  <linearGradient id="ray" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff3c4" stop-opacity=".55"/><stop offset="1" stop-color="#fff3c4" stop-opacity="0"/></linearGradient></defs>
  <rect width="${W}" height="${H}" fill="url(#wl)"/>
  <rect x="120" y="90" width="330" height="300" fill="#cfe4ee"/><rect x="120" y="90" width="330" height="300" fill="none" stroke="#2b211b" stroke-width="16"/>
  <path d="M285 90 V390 M120 240 H450" stroke="#2b211b" stroke-width="12"/>
  <path d="M120 390 L450 390 L900 900 L300 900 Z" fill="url(#ray)"/>
  <g stroke="#2b211b" stroke-width="6">${[0,1,2,3,4,5].map(i=>`<line x1="${620+i*80}" y1="120" x2="${620+i*80}" y2="300"/>`).join('')}</g>
  <rect x="580" y="110" width="520" height="14" fill="#2b211b"/><rect x="580" y="300" width="520" height="14" fill="#2b211b"/>
  <g fill="#9b9b9b">${[0,1,2,3,4,5].map(i=>`<rect x="${612+i*80}" y="150" width="16" height="${60+((i*37)%50)}" rx="3"/>`).join('')}</g>
  <rect y="760" width="${W}" height="140" fill="#2a201a"/>
  <rect x="380" y="560" width="660" height="40" fill="#b88a5a"/><rect x="400" y="600" width="26" height="170" fill="#8a643f"/><rect x="990" y="600" width="26" height="170" fill="#8a643f"/>
  <rect x="520" y="520" width="300" height="40" fill="#e0b47e"/><path d="M560 520 l20 -40 l12 40" fill="#d9cba9"/>
  <g fill="#e8c999" opacity=".8">${[0,1,2,3,4,5,6].map(i=>`<circle cx="${560+i*40}" cy="${560+(i%2)*6}" r="5"/>`).join('')}</g>
  ${person(300, 770, 1.15, '#4f6f8f', { legs: '#2a3448', armR: -70, hair: '#2a1d15' })}
  <rect x="250" y="470" width="105" height="140" rx="20" fill="#c98a4b" opacity=".9"/>`,

  family: `
  <defs><linearGradient id="fw" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f2e3cc"/><stop offset="1" stop-color="#e3cfae"/></linearGradient>
  <radialGradient id="lamp" cx=".2" cy=".2" r=".9"><stop offset="0" stop-color="#fff2c8" stop-opacity=".7"/><stop offset="1" stop-color="#fff2c8" stop-opacity="0"/></radialGradient></defs>
  <rect width="${W}" height="${H}" fill="url(#fw)"/><rect width="${W}" height="${H}" fill="url(#lamp)"/>
  <rect x="760" y="110" width="300" height="220" fill="#8fa8b8"/><rect x="760" y="110" width="300" height="220" fill="none" stroke="#c8a77a" stroke-width="14"/>
  <path d="M760 280 L860 200 L940 260 L1000 220 L1060 270 L1060 330 L760 330 Z" fill="#6a8a6a"/>
  <rect x="160" y="140" width="140" height="180" fill="#c9b18c"/><rect x="175" y="155" width="110" height="150" fill="#7d6a58"/>
  <rect x="330" y="170" width="110" height="140" fill="#c9b18c"/><rect x="342" y="182" width="86" height="116" fill="#a8846a"/>
  <rect y="690" width="${W}" height="210" fill="#8a5c3c"/>
  <rect x="150" y="470" width="900" height="200" rx="40" fill="#3f5a7a"/><rect x="120" y="560" width="960" height="150" rx="30" fill="#4b6a8c"/>
  ${person(420, 700, 1.05, '#d9d2c4', { legs: '#4a4a4a', bald: true, hair: '#c9c4bb', armR: -30 })}
  ${person(580, 700, 1.0, '#a85a6a', { dress: true, long: true, hair: '#d8d4cc', armL: 30 })}
  ${person(330, 740, .55, '#f2c14e', { legs: '#3f5a8a', hair: '#6a4024', armR: -50 })}
  ${person(720, 742, .6, '#56a39b', { dress: true, long: true, hair: '#3a2416', armL: 40 })}
  ${person(830, 745, .5, '#e66a4f', { legs: '#2f3c66', hair: '#2a1d15', armL: 60, armR: -60 })}
  <rect x="560" y="740" width="200" height="110" rx="10" fill="#c8a77a"/><circle cx="660" cy="760" r="18" fill="#f4e5c2"/>`,

  kibbutz: `
  <defs><linearGradient id="ks" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f3b46b"/><stop offset=".55" stop-color="#f7d9a0"/><stop offset="1" stop-color="#f3e7c4"/></linearGradient></defs>
  <rect width="${W}" height="${H}" fill="url(#ks)"/>
  <circle cx="820" cy="380" r="110" fill="#fff0c4"/>
  <path d="M0 470 Q200 380 420 450 T820 430 T1200 420 L1200 900 L0 900 Z" fill="#b9a27a" opacity=".7"/>
  <path d="M0 540 Q300 470 600 530 T1200 500 L1200 900 L0 900 Z" fill="#9aa25e"/>
  ${Array.from({length:14},(_,i)=>`<path d="M${-200+i*110} 900 L${300+i*60} 560" stroke="#c9b964" stroke-width="14" opacity=".55"/>`).join('')}
  <path d="M0 640 Q400 600 800 650 T1200 630 L1200 900 L0 900 Z" fill="#c9a94f"/>
  ${Array.from({length:16},(_,i)=>`<path d="M${-100+i*90} 900 L${200+i*70} 650" stroke="#e0c46a" stroke-width="10" opacity=".6"/>`).join('')}
  <g transform="translate(250 600)"><rect x="0" y="-60" width="150" height="70" rx="10" fill="#b03a2e"/><rect x="90" y="-120" width="60" height="70" rx="6" fill="#b03a2e"/><rect x="100" y="-112" width="40" height="40" fill="#cfe4ee"/>
    <circle cx="125" cy="20" r="45" fill="#2c2c2c"/><circle cx="125" cy="20" r="18" fill="#888"/><circle cx="25" cy="30" r="28" fill="#2c2c2c"/><circle cx="25" cy="30" r="10" fill="#888"/></g>
  <g fill="#4f6b45">${[0,1,2,3,4,5].map(i=>`<rect x="${980+i*34}" y="${430-((i*13)%30)}" width="8" height="90"/><ellipse cx="${984+i*34}" cy="${420-((i*13)%30)}" rx="16" ry="44"/>`).join('')}</g>
  <g fill="#3b2f2a" opacity=".55">${[0,1,2,3].map(i=>`<path d="M${560+i*40} ${300-i*12} q10 -8 20 0 q10 -8 20 0" stroke="#3b2f2a" stroke-width="3" fill="none"/>`).join('')}</g>`,
};

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: W, height: H } });
  for (const [name, body] of Object.entries(scenes)) {
    await p.setContent(`<html><body style="margin:0"><svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${body}</svg></body></html>`);
    await p.screenshot({ path: path.join(OUT, name + '.png') });
    console.log('rendered', name);
  }
  await b.close();
})();
