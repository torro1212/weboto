// Renders the fictional sample film (a short life-story documentary) to media/demo/sample-film.mp4
// Structure: cold open (an old print comes to life) → title → chapters (full-bleed shots, Ken Burns,
// narration + subtitles) → family greetings → ending. Frames are drawn in Chromium (proper Hebrew
// shaping) and encoded with ffmpeg. Narration: narration/n_<i>.wav (narrate.py). Score: music.py.
// Usage: node film.js <python-with-numpy>   (python is only needed for music.py)
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const ROOT = path.join(__dirname, '..');
const FR = path.join(__dirname, 'frames');
const PY = process.argv[2] || 'python3';
fs.rmSync(FR, { recursive: true, force: true });
fs.mkdirSync(FR, { recursive: true });
const FPS = 24, FADE = 0.8, LEAD = 0.7, GAP = 0.55;
const font = (f) => 'data:font/woff2;base64,' + fs.readFileSync(path.join(__dirname, 'node_modules/@fontsource', f)).toString('base64');
const img = (f) => 'data:image/' + (f.endsWith('png') ? 'png' : 'jpeg') + ';base64,' + fs.readFileSync(path.join(ROOT, f)).toString('base64');
const N = fs.readdirSync(path.join(__dirname, 'narration')).filter((f) => /^n_\d+\.wav$/.test(f)).length;
const nd = (i) => parseFloat(execSync(`ffprobe -v error -show_entries format=duration -of csv=p=0 ${path.join(__dirname, 'narration', `n_${i}.wav`)}`).toString());
const lines = JSON.parse(fs.readFileSync(path.join(__dirname, 'narration/lines.json'), 'utf8'));
if (N !== lines.length) throw new Error('run narrate.py first');

// ---- the film, as segments ----
// pan: [objectPositionX%, objectPositionY%, scale] from → to
const SEG = [
  { k: 'open', old: 'media/demo/portrait-before.jpg', now: 'media/demo/portrait-after.jpg', n: [0] },
  { k: 'title', d: 3.8, h: 'משה ורחל', p: 'סרט חיים · שישים שנה ביחד' },
  { k: 'chap', no: 'פרק ראשון', h: 'הבחור מנווה צדק', y: '1956' },
  { k: 'shot', src: 'media/demo/portrait-after.jpg', n: [1], pan: [[50, 26, 1.0], [50, 34, 1.05]], cap: 'תל אביב, 1956' },
  { k: 'chap', no: 'פרק שני', h: 'הריקוד השלישי', y: '1958' },
  { k: 'shot', src: 'media/demo/party-after.jpg', n: [2, 3], pan: [[50, 2, 1.06], [50, 12, 1.0]], cap: 'מסיבת הקיץ, 1958' },
  { k: 'chap', no: 'פרק שלישי', h: 'המכונית של השכן', y: '1960' },
  { k: 'shot', src: 'media/demo/car-after.jpg', n: [4], pan: [[40, 10, 1.0], [58, 16, 1.05]], cap: 'רחוב דיזנגוף, 1960' },
  { k: 'chap', no: 'פרק רביעי', h: 'בונים בית', y: '1963' },
  { k: 'shot', src: 'media/demo/farm-after.jpg', n: [5], pan: [[50, 6, 1.06], [50, 24, 1.0]], cap: 'המושב, 1963' },
  { k: 'chap', no: 'פרק חמישי', h: 'שישים שנה, יד ביד', y: 'היום' },
  { k: 'shot', src: 'media/demo/walk-after.jpg', n: [6], pan: [[50, 0, 1.0], [50, 6, 1.04]], cap: 'והדרך נמשכת' },
  { k: 'greet', bg: 'media/demo/walk-after.jpg', d: 8.7, q: [['״סבא, אתה הגיבור שלי. ותודה שלימדת אותי לתקן אופניים.״', 'נועה, הנכדה'], ['״סבתא, הקפה השחור שלך הוא הבית שלי.״', 'איתי, הנכד'], ['״אמא ואבא, אתם ההוכחה שאהבה מחזיקה שישים שנה.״', 'רונית, הבת']] },
  { k: 'end', n: [7], h: 'מזל טוב, סבא וסבתא', p: 'באהבה, מכל המשפחה' },
];
// timing
let t = 0; const cues = [];
for (const s of SEG) {
  s.s = t;
  if (s.n) {
    let c = t + (s.k === 'open' ? 1.6 : s.k === 'end' ? 1.0 : LEAD);
    s.sub = [];
    for (const i of s.n) { const d = nd(i); cues.push({ i, at: c }); s.sub.push({ at: c - t, d, text: lines[i] }); c += d + GAP; }
    s.d = c - t + (s.k === 'end' ? 3.0 : s.k === 'open' ? 0.6 : 1.1);
  } else if (s.k === 'chap') s.d = 2.5;
  t += s.d;
}
const total = +t.toFixed(2);

const html = `<!DOCTYPE html><html dir="rtl"><head><style>
@font-face{font-family:F;src:url(${font('frank-ruhl-libre/files/frank-ruhl-libre-hebrew-500-normal.woff2')})}
@font-face{font-family:H;src:url(${font('heebo/files/heebo-hebrew-400-normal.woff2')})}
*{margin:0;box-sizing:border-box}body{width:1280px;height:720px;overflow:hidden;background:#000}
.seg{position:absolute;inset:0;overflow:hidden;background:#05070d;opacity:0}
.full{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;transform-origin:50% 40%}
.shade{position:absolute;inset:0;background:linear-gradient(180deg,#0008 0,#0000 22%,#0000 62%,#000c 100%)}
.cap{position:absolute;top:66px;right:70px;font:500 26px F;color:#f3d48a;letter-spacing:.02em;text-shadow:0 2px 10px #000c}
.sub{position:fixed;z-index:30;bottom:62px;left:150px;right:150px;text-align:center;font:400 29px/1.45 H;color:#fff;text-shadow:0 2px 3px #000,0 0 18px #000c}
.chap{display:grid;place-content:center;text-align:center;background:radial-gradient(ellipse at 50% 45%,#141c33 0,#05070d 70%)}
.chap .no{font:400 22px H;letter-spacing:.32em;color:#d9a53f}
.chap h2{font:500 76px/1.1 F;color:#f6efe0;margin:18px 0 20px}
.chap .ln{width:90px;height:2px;background:#d9a53f;margin:0 auto 16px}
.chap .y{font:400 24px H;letter-spacing:.3em;color:#cfc6b2}
.title{display:grid;place-content:center;text-align:center;background:#05070d}
.title h1{font:500 104px/1 F;color:#e7c46e}.title p{font:400 28px H;color:#efe6d4;margin-top:26px;letter-spacing:.06em}
.print{position:absolute;left:50%;top:50%;width:300px;height:400px;background:#efe6d2;padding:14px 14px 46px;box-shadow:0 30px 80px #000;transform-origin:50% 50%}
.print img{position:absolute;inset:14px 14px 46px;width:calc(100% - 28px);height:calc(100% - 60px);object-fit:cover;object-position:50% 25%}
.print .hand{position:absolute;bottom:10px;left:0;right:0;text-align:center;font:500 20px F;color:#4a3d28}
.greet .q{position:absolute;inset:0;display:grid;place-content:center;text-align:center;padding:0 170px;opacity:0}
.greet .q p{font:500 44px/1.35 F;color:#fff;text-shadow:0 2px 16px #000}.greet .q span{display:block;font:400 22px H;color:#e7c46e;margin-top:22px;letter-spacing:.08em}
.end{display:grid;place-content:center;text-align:center;background:#05070d}.end h1{font:500 78px F;color:#e7c46e}.end p{font:400 26px H;color:#efe6d4;margin-top:16px}
.bars:before,.bars:after{content:"";position:fixed;left:0;right:0;height:44px;background:#000;z-index:40}.bars:before{top:0}.bars:after{bottom:0}
.vig{position:fixed;inset:0;z-index:35;background:radial-gradient(ellipse at center,transparent 58%,#0009 100%)}
#grain{position:fixed;inset:0;width:100%;height:100%;z-index:36;opacity:.07;mix-blend-mode:screen}
</style></head><body class="bars"><div id="v"></div><div class="sub" id="sub"></div><div class="vig"></div><canvas id="grain" width="320" height="180"></canvas>
<script>
const SEG=${JSON.stringify(SEG.map((s) => ({ ...s, old: s.old && img(s.old), now: s.now && img(s.now), src: s.src && img(s.src), bg: s.bg && img(s.bg) })))};
const logo=${JSON.stringify(img('media/brand/logo-light.png'))};
const FADE=${FADE},TOTAL=${total};
const cl=(x,a=0,b=1)=>Math.max(a,Math.min(b,x)), lerp=(a,b,p)=>a+(b-a)*p, ease=t=>t<.5?2*t*t:1-Math.pow(-2*t+2,2)/2;
const v=document.getElementById('v'), sub=document.getElementById('sub');
v.innerHTML=SEG.map((s,i)=>{
  if(s.k==='open')return '<div class="seg" id="g'+i+'"><img class="full" style="filter:blur(30px) brightness(.25)" src="'+s.now+'"><div class="print"><img src="'+s.old+'"><img class="now" style="opacity:0" src="'+s.now+'"><div class="hand">משה, 1956</div></div></div>';
  if(s.k==='title')return '<div class="seg title" id="g'+i+'"><div><h1>'+s.h+'</h1><p>'+s.p+'</p></div></div>';
  if(s.k==='chap')return '<div class="seg chap" id="g'+i+'"><div><div class="no">'+s.no+'</div><h2>'+s.h+'</h2><div class="ln"></div><div class="y">'+s.y+'</div></div></div>';
  if(s.k==='shot')return '<div class="seg" id="g'+i+'"><img class="full" src="'+s.src+'"><div class="shade"></div><div class="cap">'+s.cap+'</div></div>';
  if(s.k==='greet')return '<div class="seg greet" id="g'+i+'"><img class="full" style="filter:blur(14px) brightness(.32)" src="'+s.bg+'">'+s.q.map(q=>'<div class="q"><div><p>'+q[0]+'</p><span>'+q[1]+'</span></div></div>').join('')+'</div>';
  return '<div class="seg end" id="g'+i+'"><div><h1>'+s.h+'</h1><p>'+s.p+'</p><img src="'+logo+'" style="width:210px;margin:44px auto 0;display:block;opacity:.92"></div></div>';
}).join('');
const g=document.getElementById('grain'),gx=g.getContext('2d'),gd=gx.createImageData(320,180);
let seed=1;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647;
window.renderAt=(t)=>{
  seed=1+Math.floor(t*24)*7919; for(let i=0;i<gd.data.length;i+=4){const c=rnd()*255;gd.data[i]=gd.data[i+1]=gd.data[i+2]=c;gd.data[i+3]=255;} gx.putImageData(gd,0,0);
  let subText='';
  SEG.forEach((s,i)=>{
    const el=document.getElementById('g'+i), lt=t-s.s, next=SEG[i+1];
    const visible=lt>=0 && t<(next?next.s+FADE:TOTAL+1);
    const last=i===SEG.length-1;
    el.style.opacity=visible?(i===0?cl(lt/1.0):cl(lt/FADE))*(last?cl((s.d-lt)/1.4):1):0; el.style.zIndex=i+1;
    if(!visible)return;
    const p=cl(lt/(s.d+FADE));
    if(s.k==='shot'){const [a,b]=s.pan,q=ease(p);const im=el.querySelector('.full');im.style.objectPosition=lerp(a[0],b[0],q)+'% '+lerp(a[1],b[1],q)+'%';im.style.transform='scale('+lerp(a[2],b[2],q)+')';el.querySelector('.cap').style.opacity=cl((lt-0.5)/0.6);}
    if(s.k==='open'){const pr=el.querySelector('.print');
      pr.style.transform='translate(-50%,-50%) rotate('+lerp(-2.5,0,cl(lt/s.d))+'deg) scale('+lerp(0.94,1.12,ease(cl(lt/s.d)))+')';
      el.querySelector('.now').style.opacity=ease(cl((lt-(s.d-4.8))/2.2));
    }
    if(s.k==='chap'){el.firstElementChild.style.transform='translateY('+lerp(10,-6,p)+'px)';}
    if(s.k==='greet'){const qs=el.querySelectorAll('.q'),each=s.d/qs.length;qs.forEach((q,k)=>{const x=lt-k*each;q.style.opacity=cl(x/0.7)*cl((each-x)/0.6);q.style.transform='translateY('+lerp(8,-8,cl(x/each))+'px)';});el.querySelector('.full').style.transform='scale('+lerp(1.08,1.0,p)+')';}
    if(s.sub)s.sub.forEach(u=>{if(lt>=u.at-0.15&&lt<=u.at+u.d+0.35)subText=u.text;});
  });
  sub.textContent=subText;
};
</script></body></html>`;

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  await p.setContent(html, { waitUntil: 'load' });
  await p.evaluate(() => document.fonts.ready);
  if (process.env.NOSUB) await p.addStyleTag({ content: '.sub{display:none!important}' });
  if (process.env.PREVIEW) { for (const x of process.env.PREVIEW.split(',')) { await p.evaluate((tt) => window.renderAt(tt), +x); await p.screenshot({ path: path.join(process.env.OUT, 'pv-' + x + '.jpg'), type: 'jpeg', quality: 80 }); } await b.close(); console.log('total', total, JSON.stringify(SEG.map((s) => [s.k, +s.s.toFixed(1)]))); return; }
  const n = Math.round(total * FPS);
  for (let f = 0; f < n; f++) {
    await p.evaluate((tt) => window.renderAt(tt), f / FPS);
    await p.screenshot({ path: path.join(FR, String(f).padStart(5, '0') + '.jpg'), type: 'jpeg', quality: 88 });
  }
  await b.close();
  console.log('frames', n, 'seconds', total);
  const music = path.join(FR, 'music.wav');
  execSync(`${PY} ${path.join(__dirname, 'music.py')} ${total + 0.5} ${music}`);
  const nar = cues.map((c) => `-i ${path.join(__dirname, 'narration', `n_${c.i}.wav`)}`).join(' ');
  const dl = cues.map((c, k) => `[${k + 2}:a]aresample=44100,aformat=channel_layouts=stereo,adelay=${Math.round(c.at * 1000)}|${Math.round(c.at * 1000)}[n${k}]`).join(';');
  const mixIn = cues.map((c, k) => `[n${k}]`).join('');
  execSync(`ffmpeg -y -loglevel error -framerate ${FPS} -i ${FR}/%05d.jpg -i ${music} ${nar} -filter_complex "[1:a]volume=0.55[m];${dl};${mixIn}amix=inputs=${cues.length}:normalize=0,highpass=f=80,acompressor=threshold=0.25:ratio=3:attack=5:release=120,volume=1.1[v];[v]asplit[v1][v2];[m][v1]sidechaincompress=threshold=0.03:ratio=5:attack=30:release=500[md];[md][v2]amix=inputs=2:normalize=0,alimiter=limit=0.9[a]" -map 0:v -map "[a]" -vf hqdn3d=2:1:3:3 -c:v libx264 -pix_fmt yuv420p -crf 27 -preset slow -tune film -maxrate 1400k -bufsize 2800k -movflags +faststart -c:a aac -b:a 128k -t ${total} ${ROOT}/media/demo/sample-film.mp4`);
  // poster (with subtitles; the site uses clean ones: NOSUB=1 PREVIEW=34,8,22,38,54,66,80,90,100 OUT=dir node film.js)
  const party = SEG.find((s) => s.src && s.src.includes('party'));
  execSync(`ffmpeg -y -loglevel error -i ${FR}/${String(Math.round((party.s + 3) * FPS)).padStart(5, '0')}.jpg -q:v 3 ${ROOT}/media/demo/film-poster.jpg`);
  fs.writeFileSync(path.join(ROOT, 'media/demo/sample-film-chapters.json'), JSON.stringify(SEG.filter((s) => s.k === 'chap' || s.k === 'open' || s.k === 'greet').map((s) => ({ k: s.k, t: +s.s.toFixed(1), h: s.h || '', no: s.no || '', y: s.y || '' }))));
  fs.rmSync(FR, { recursive: true, force: true });
  console.log('done', total);
})();
