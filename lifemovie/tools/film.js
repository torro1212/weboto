// Renders the fictional sample film to media/demo/sample-film.mp4
// Frames are drawn in Chromium (proper Hebrew shaping), encoded with ffmpeg.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const ROOT = path.join(__dirname, '..');
const FR = path.join(__dirname, 'frames');
fs.rmSync(FR, { recursive: true, force: true });
fs.mkdirSync(FR, { recursive: true });
const FPS = 24;
const font = (f) => 'data:font/woff2;base64,' + fs.readFileSync(path.join(__dirname, 'node_modules/@fontsource', f)).toString('base64');
const img = (f) => 'data:image/' + (f.endsWith('png') ? 'png' : 'jpeg') + ';base64,' + fs.readFileSync(path.join(ROOT, f)).toString('base64');

// shots: [img, oldImg|null, seconds, caption, line]
const shots = [
  ['media/demo/portrait-after.jpg', 'media/demo/portrait-before.jpg', 6, 'תל אביב, 1956', 'הוא היה בן עשרים, עם כובע קסקט וחיוך שאי אפשר היה לסרב לו.'],
  ['media/demo/party-after.jpg', 'media/demo/party-before.jpg', 6, 'מסיבת הקיץ, 1958', 'ובמסיבה אחת, מתחת לדגלונים, הוא פגש את רחל.'],
  ['media/demo/car-after.jpg', 'media/demo/car-before.jpg', 6, 'רחוב דיזנגוף, 1960', 'המכונית הייתה של השכן. הם סיפרו לכולם שהיא שלהם.'],
  ['media/demo/farm-after.jpg', 'media/demo/farm-before.jpg', 6, 'המושב, 1963', 'בנו בית קטן, טרקטור אחד ואינסוף תוכניות.'],
  ['media/demo/walk-after.jpg', 'media/demo/walk-before.jpg', 6, 'והדרך נמשכת', 'שישים שנה אחר כך, הם עדיין הולכים יד ביד.'],
];
// narration: tools/narration/n_<i>.wav (0 = intro, 1..5 = shots, 6 = outro) — generate with narrate.py
const dur = (i) => parseFloat(execSync(`ffprobe -v error -show_entries format=duration -of csv=p=0 ${path.join(__dirname, 'narration', 'n_' + i + '.wav')}`).toString());
const N = [0, 1, 2, 3, 4, 5, 6].map(dur);
const LEAD = 1.0; // narration starts this long after a shot begins
shots.forEach((s, i) => { s[2] = Math.max(6, +(LEAD + N[i + 1] + 1.6).toFixed(2)); });
const INTRO = Math.max(4, +(0.8 + N[0] + 1.4).toFixed(2)), OUTRO = Math.max(5.5, +(0.8 + N[6] + 1.8).toFixed(2));
const total = INTRO + shots.reduce((a, s) => a + s[2], 0) + OUTRO;
const cues = [0.8]; { let st = INTRO; shots.forEach((s) => { cues.push(st + LEAD); st += s[2]; }); cues.push(st + 0.8); }

const html = `<!DOCTYPE html><html dir="rtl"><head><style>
@font-face{font-family:F;src:url(${font('frank-ruhl-libre/files/frank-ruhl-libre-hebrew-500-normal.woff2')})}
@font-face{font-family:H;src:url(${font('heebo/files/heebo-hebrew-400-normal.woff2')})}
*{margin:0;box-sizing:border-box}body{width:1280px;height:720px;overflow:hidden;background:#05080f}
.st{position:absolute;inset:0;overflow:hidden}
.st .bg{position:absolute;inset:-40px;width:calc(100% + 80px);height:calc(100% + 80px);object-fit:cover;filter:blur(28px) brightness(.45)}.st .frame{position:absolute;top:50%;left:50%;width:420px;height:525px;background:#efe6d2;padding:12px 12px 12px;box-shadow:0 30px 70px #000c;border-radius:3px}.st .p{position:absolute;inset:12px;width:calc(100% - 24px);height:calc(100% - 24px);object-fit:cover;object-position:50% 30%;display:block}.cap{position:absolute;top:70px;right:72px;z-index:3;font:500 30px F;color:#f3d48a;letter-spacing:.02em;text-shadow:0 2px 12px #000a}
.line{position:absolute;z-index:3;bottom:58px;left:120px;right:120px;text-align:center;font:400 30px/1.4 H;color:#fff;text-shadow:0 2px 14px #000}
.bars:before,.bars:after{content:"";position:absolute;left:0;right:0;height:46px;background:#000;z-index:5}.bars:before{top:0}.bars:after{bottom:0}
.title{position:absolute;inset:0;display:grid;place-content:center;text-align:center;color:#f6efe0}
.title h1{font:500 92px/1 F;color:#e7c46e}.title p{font:400 28px H;margin-top:22px;opacity:.85}
.grain{position:absolute;inset:0;background:radial-gradient(ellipse at center,transparent 55%,#000a 100%);z-index:4}
</style></head><body><div id="v" class="st bars"></div>
<script>
const shots=${JSON.stringify(shots.map(s => [img(s[0]), s[1] ? img(s[1]) : null, s[2], s[3], s[4]]))};
const logo=${JSON.stringify(img('media/brand/logo-light.png'))};
const INTRO=${INTRO},OUTRO=${OUTRO},TOTAL=${total};
const v=document.getElementById('v');
const cl=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const ease=t=>t<.5?2*t*t:1-Math.pow(-2*t+2,2)/2;
// build DOM once
v.innerHTML='<div class="title" id="t0"><h1>משה ורחל</h1><p>שישים שנה ביחד · סרט חיים</p></div>'+
 shots.map((s,i)=>'<div class="st" id="s'+i+'"><img class="bg" src="'+s[0]+'"><div class="frame"><img class="p" src="'+s[0]+'">'+(s[1]?'<img class="p old" src="'+s[1]+'">':'')+'</div><div class="cap">'+s[3]+'</div><div class="line">'+s[4]+'</div></div>').join('')+
 '<div class="title" id="t1"><h1 style="font-size:76px">מזל טוב, סבא וסבתא</h1><p>באהבה, מכל המשפחה</p><img src="'+logo+'" style="width:220px;margin:46px auto 0;opacity:.9"></div><div class="grain"></div>';
window.renderAt=(t)=>{
  const o0=t<INTRO?cl(t/1.2)*cl((INTRO-t)/0.8):0; document.getElementById('t0').style.opacity=o0;
  let st=INTRO;
  shots.forEach((s,i)=>{
    const el=document.getElementById('s'+i),d=s[2],lt=t-st;
    const fadeIn=cl(lt/0.9),fadeOut=cl((d-lt)/0.9+ (i===shots.length-1?0:1));
    const on=lt>-0.01&&lt<d+0.9;
    el.style.opacity=on?Math.min(fadeIn,i===shots.length-1?cl((d-lt)/0.9):1):0;
    el.style.zIndex=i+1;
    const p=cl(lt/d);
    const sc=1.0+0.05*(i%2?1-p:p), tx=(i%2?-1:1)*8*p;
    el.querySelector('.frame').style.transform='translate(-50%,-54%) translateX('+tx+'px) scale('+sc+')';
    const old=el.querySelector('.old'); if(old) old.style.opacity=1-ease(cl((lt-1.4)/1.6));
    el.querySelector('.cap').style.opacity=cl((lt-0.6)/0.6)*cl((d-lt)/0.5);
    el.querySelector('.line').style.opacity=cl((lt-0.8)/0.5)*cl((d-lt-0.3)/0.5);
    st+=d;
  });
  const lt=t-st; document.getElementById('t1').style.opacity=cl(lt/1.2)*cl((OUTRO-lt)/0.8);
  document.getElementById('t1').style.zIndex=20;
};
</script></body></html>`;

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  await p.setContent(html, { waitUntil: 'load' });
  await p.evaluate(() => document.fonts.ready);
  const n = Math.round(total * FPS);
  for (let f = 0; f < n; f++) {
    await p.evaluate((t) => window.renderAt(t), f / FPS);
    await p.screenshot({ path: path.join(FR, String(f).padStart(5, '0') + '.jpg'), type: 'jpeg', quality: 88 });
  }
  await b.close();
  console.log('frames', n, 'seconds', total);
  // soft ambient pad (generated, royalty-free) — A major-ish chord with slow swell
  const T = total;
  const expr = `0.10*sin(2*PI*220*t)*(0.6+0.4*sin(2*PI*0.08*t))+0.08*sin(2*PI*277.18*t)*(0.6+0.4*sin(2*PI*0.06*t+1))+0.07*sin(2*PI*329.63*t)*(0.6+0.4*sin(2*PI*0.05*t+2))+0.05*sin(2*PI*440*t)*(0.5+0.5*sin(2*PI*0.1*t))`;
  const nar = cues.map((c, i) => `-i ${path.join(__dirname, 'narration', 'n_' + i + '.wav')}`).join(' ');
  const dl = cues.map((c, i) => `[${i + 2}:a]aresample=44100,adelay=${Math.round(c * 1000)}|${Math.round(c * 1000)},volume=1.0[n${i}]`).join(';');
  const mixIn = cues.map((c, i) => `[n${i}]`).join('');
  execSync(`ffmpeg -y -loglevel error -framerate ${FPS} -i ${FR}/%05d.jpg -f lavfi -i "aevalsrc='${expr}':s=44100:d=${T}" ${nar} -filter_complex "[1:a]afade=t=in:d=2,afade=t=out:st=${T - 3}:d=3,lowpass=f=1800,volume=0.45[m];${dl};${mixIn}amix=inputs=${cues.length}:normalize=0,aformat=channel_layouts=stereo,highpass=f=80,acompressor=threshold=0.25:ratio=3:attack=5:release=120[v];[m]aformat=channel_layouts=stereo[m2];[v]asplit[v1][v2];[m2][v1]sidechaincompress=threshold=0.03:ratio=6:attack=20:release=400[md];[md][v2]amix=inputs=2:normalize=0,alimiter=limit=0.9[a]" -map 0:v -map "[a]" -c:v libx264 -pix_fmt yuv420p -crf 26 -preset slow -movflags +faststart -c:a aac -b:a 128k -t ${T} ${ROOT}/media/demo/sample-film.mp4`);
  // poster
  execSync(`ffmpeg -y -loglevel error -i ${FR}/${String(Math.round((total - OUTRO - shots[4][2] + 4.2) * FPS)).padStart(5, '0')}.jpg -q:v 4 ${ROOT}/media/demo/film-poster.jpg`);
  fs.rmSync(FR, { recursive: true, force: true });
  console.log('done');
})();
