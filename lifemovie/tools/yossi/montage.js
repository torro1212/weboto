// Closing photo montage for the Yossi demo film: "from the family album".
// Each photo enters with a different animation, settles with a slow zoom, then joins a pile of memories.
//   node montage.js <lastFilmFrame.png> <out.mp4> [config.json]
// config.json (optional, for another film): { album, photos: [[file-prefix, caption, big?]], title, sub, end, slot }
// Frames are rendered deterministically in Chromium (render(t) per frame) and piped to ffmpeg.
const { chromium } = require('../node_modules/playwright');
const fs = require('fs'), path = require('path'), { spawn } = require('child_process');
const [, , LAST, OUT, CFGF] = process.argv;
const CFG = CFGF ? JSON.parse(fs.readFileSync(CFGF, 'utf8')) : {};
const FPS = 24, W = 1920, H = 1080;
const ALBUM = CFG.album ? path.resolve(path.dirname(CFGF), CFG.album) : path.join(__dirname, 'album');
const PHOTOS = (CFG.photos || [
  ['01', '1969 · הרדיו של אבא'], ['07', 'יוסי הצעיר'], ['02', '1976 · האוטובוס הראשון'], ['03', '1978 · הדייט בבית הקפה'],
  ['08', 'יוסי ורונית'], ['04', '1980 · החתונה'], ['09', 'החתן והכלה'], ['05', '1983 · נועה נולדה'], ['10', 'רונית ונועה'],
  ['11', 'בבית'], ['18', 'היום הראשון בבית הספר'], ['20', 'משחקים בסלון'], ['19', 'ארוחת שישי'], ['06', 'יום בים'],
  ['12', 'בחוף'], ['15', 'יוצאים לטיול'], ['13', 'טיול בהרים'], ['17', 'שניים על השביל'], ['14', 'על המנגל'], ['16', 'שקיעה ביחד'],
  ['21', '', 1], // finale: the young driver, full size, no frame
]).map(([n, cap, big]) => ({ file: fs.readdirSync(ALBUM).find((f) => f.startsWith(n + '_')), cap, big: !!big }));
const T_IN = 1.2, T_TITLE = [0.9, 3.4], T0 = 3.0, SLOT = CFG.slot || 2.4, T_END = 5.6;
const TXT = { title: CFG.title || 'מהאלבום המשפחתי', sub: CFG.sub || 'יוסי · 1956–2026', end: CFG.end || 'שבעים שנה. אלבום אחד של אהבה.' };
const DUR = T0 + (PHOTOS.length - 1) * SLOT + 0.6 + T_END;
const font = (f) => 'data:font/woff2;base64,' + fs.readFileSync(path.join(__dirname, '../node_modules/@fontsource', f)).toString('base64');
const b64 = (f, t = 'image/jpeg') => `data:${t};base64,` + fs.readFileSync(f).toString('base64');

const html = `<!DOCTYPE html><html><head><style>
@font-face{font-family:F;src:url(${font('frank-ruhl-libre/files/frank-ruhl-libre-hebrew-500-normal.woff2')})}
@font-face{font-family:H;src:url(${font('heebo/files/heebo-hebrew-400-normal.woff2')})}
*{margin:0;box-sizing:border-box}html,body{width:${W}px;height:${H}px;overflow:hidden;direction:ltr;background:#1d130c}
#root{position:fixed;left:0;top:0;width:${W}px;height:${H}px;overflow:hidden;contain:strict}
.cap,#title,#endt{direction:rtl}
#bg{position:absolute;inset:0;background:radial-gradient(ellipse at 50% 45%,#5a3d27 0,#3a2618 55%,#1d130c 100%)}
#grain{position:absolute;inset:0;opacity:.13;mix-blend-mode:overlay}
.leak{position:absolute;left:0;top:0;width:1400px;height:1400px;border-radius:50%;mix-blend-mode:screen;opacity:.0}
#vig{position:absolute;inset:0;z-index:2500;pointer-events:none;background:radial-gradient(ellipse at center,rgba(0,0,0,0) 55%,rgba(0,0,0,.55) 100%)}
.ph{position:absolute;left:50%;top:50%;background:#f7f1e3;padding:22px 22px 0;box-shadow:0 30px 70px rgba(0,0,0,.55),0 4px 10px rgba(0,0,0,.35);transform-style:preserve-3d;will-change:transform}
.ph .im{overflow:hidden;position:relative}.ph img{display:block;width:100%;height:100%;object-fit:cover;transform-origin:50% 50%}
.ph.big{background:none;padding:0;box-shadow:0 40px 90px rgba(0,0,0,.65)}.ph.big .cap{display:none}
.ph .cap{font:500 40px/1 F;color:#4a3422;text-align:center;height:92px;display:flex;align-items:center;justify-content:center}
#title{position:absolute;inset:0;z-index:3000;display:grid;place-content:center;text-align:center;color:#f3e6c8}
#title h1{font:500 104px/1.1 F;color:#EBC46C;text-shadow:0 6px 30px rgba(0,0,0,.6)}#title p{font:400 38px H;margin-top:18px;letter-spacing:.12em;color:#e9dcc0}
#endt{position:absolute;z-index:3000;left:0;right:0;bottom:120px;text-align:center;font:500 76px/1.2 F;color:#EBC46C;text-shadow:0 6px 30px rgba(0,0,0,.75)}
#last{position:absolute;inset:0;z-index:4000;width:100%;height:100%;object-fit:cover}
#dark{position:absolute;inset:0;z-index:5000;background:#0b1430;opacity:0}
</style></head><body><div id="root">
<div id="bg"></div><canvas id="grain" width="960" height="540"></canvas>
<div class="leak" id="l1" style="background:radial-gradient(circle,#ffcf85,transparent 65%)"></div>
<div class="leak" id="l2" style="background:radial-gradient(circle,#ff9e6b,transparent 65%)"></div>
<div id="stage"></div><div id="vig"></div>
<div id="title"><div><h1>${TXT.title}</h1><p>${TXT.sub}</p></div></div>
<div id="endt">${TXT.end}</div>
<img id="last" src="${b64(LAST, 'image/png')}"><div id="dark"></div></div>
<script>
const P = ${JSON.stringify(PHOTOS.map((p) => ({ cap: p.cap, big: p.big, src: b64(path.join(ALBUM, p.file)) })))};
const T0=${T0},SLOT=${SLOT},DUR=${DUR},T_IN=${T_IN},TT=${JSON.stringify(T_TITLE)},T_END=${T_END};
const stage=document.getElementById('stage');
// deterministic pseudo-random
let seed=7;const rnd=()=>((seed=(seed*16807)%2147483647)/2147483647);
const els=P.map((p,i)=>{const d=document.createElement('div');d.className='ph'+(p.big?' big':'');d.innerHTML='<div class="im"><img src="'+p.src+'"></div><div class="cap">'+p.cap+'</div>';stage.appendChild(d);
  return {d,img:d.querySelector('img'),im:d.querySelector('.im'),rot:(rnd()*2-1)*4,dx:(rnd()*2-1)*60,dy:(rnd()*2-1)*20,
  pile:{x:(i%2?1:-1)*(560+rnd()*90),y:(rnd()*2-1)*170,r:(rnd()*2-1)*14},kb:i%2?1:-1};});
Promise.all(els.map(e=>e.img.decode())).then(()=>{els.forEach(e=>{const r=e.img.naturalWidth/e.img.naturalHeight;const big=e.d.classList.contains('big');let h=big?Math.min(860,1500/r):Math.min(700,1180/r,e.img.naturalHeight*1.5);e.im.style.width=h*r+'px';e.im.style.height=h+'px';e.w=h*r+44;e.h=h+22+92;});window.ready=true;});
// grain
const g=document.getElementById('grain').getContext('2d');const gi=g.createImageData(960,540);
const clamp=(x)=>Math.max(0,Math.min(1,x));const eo=(x)=>1-Math.pow(1-x,3);const ei=(x)=>x*x*(3-2*x);
const back=(x)=>{const c=1.4;x=x-1;return x*x*((c+1)*x+c)+1;};
const ENTER=0.95;
function enter(k,p){ // returns {x,y,s,r,ry,o,filter}
  const e=eo(p),b=back(p);
  switch(k%8){
    case 0:return{x:0,y:-1100*(1-b),s:1,r:-18*(1-e),ry:0,o:1};                       // drop in
    case 1:return{x:-1500*(1-e),y:0,s:1,r:12*(1-e),ry:0,o:1};                        // slide from right (RTL: comes from the right edge)
    case 2:return{x:0,y:0,s:1+0.7*(1-e),r:0,ry:0,o:clamp(p*2)};                      // zoom out from close
    case 3:return{x:0,y:0,s:1,r:0,ry:95*(1-e),o:clamp(p*3)};                         // flip
    case 4:return{x:0,y:0,s:1.04-0.04*e,r:0,ry:0,o:clamp(p*2.5),f:'brightness('+(1+2.2*(1-e))+') blur('+(14*(1-e))+'px)'}; // develop
    case 5:return{x:1500*(1-e),y:0,s:1,r:-12*(1-e),ry:0,o:1};                        // slide from left
    case 6:return{x:0,y:0,s:0.15+0.85*b,r:-200*(1-e),ry:0,o:clamp(p*3)};            // spin in
    case 7:return{x:0,y:1100*(1-e),s:1,r:9*(1-e),ry:0,o:1};                          // rise
  }
}
window.render=(t)=>{
  // background motion
  for(let i=0;i<gi.data.length;i+=4){const v=(Math.sin(i*12.9898+t*78.233)*43758.5453)%1;const c=128+Math.abs(v)*127|0;gi.data[i]=gi.data[i+1]=gi.data[i+2]=c;gi.data[i+3]=255;}g.putImageData(gi,0,0);
  const l1=document.getElementById('l1'),l2=document.getElementById('l2');
  l1.style.transform='translate('+(-300+260*Math.sin(t*0.21))+'px,'+(-500+180*Math.cos(t*0.17))+'px)';l1.style.opacity=0.22+0.08*Math.sin(t*0.5);
  l2.style.transform='translate('+(900+240*Math.cos(t*0.19))+'px,'+(200+160*Math.sin(t*0.23))+'px)';l2.style.opacity=0.16+0.06*Math.cos(t*0.4);
  document.getElementById('last').style.opacity=1-ei(clamp(t/T_IN));
  const ti=document.getElementById('title');ti.style.opacity=ei(clamp((t-TT[0])/0.6))*(1-ei(clamp((t-TT[1]+0.5)/0.5)));ti.style.transform='scale('+(1+0.03*clamp((t-TT[0])/3))+')';
  const tEndStart=T0+(P.length-1)*SLOT;
  els.forEach((e,i)=>{
    const ts=T0+i*SLOT,te=ts+SLOT;let x,y,s,r,ry=0,o,f='none',z=i;
    if(t<ts){e.d.style.opacity=0;return;}
    const isLast=i===P.length-1;const p=clamp((t-ts)/(isLast?1.6:ENTER));const en=isLast?enter(4,p):enter(i,p);if(isLast){e.rot=-1.5;e.dx=0;e.dy=-10;}
    // centre position
    x=e.dx+en.x;y=e.dy+en.y;s=en.s;r=e.rot+en.r;ry=en.ry;o=en.o;if(en.f)f=en.f;
    // move to pile after its slot (last photo stays centre)
    if(t>te-0.25&&!isLast){const q=ei(clamp((t-(te-0.25))/0.9));x=x+(e.pile.x-x)*q;y=y+(e.pile.y-y)*q;s=s+(0.5-s)*q;r=r+(e.pile.r-r)*q;
      const age=(t-te)/SLOT;o=o*(age>2.2?1-clamp((age-2.2)/0.8):1);z=i-100;}
    if(isLast&&t>tEndStart+1.6){const q=ei(clamp((t-tEndStart-1.6)/1.8));y=y-80*q;s=s*(1-0.14*q);}
    const kb=1+0.07*clamp((t-ts)/(SLOT+1))*1;e.img.style.transform='scale('+(e.kb>0?kb:1.07-0.07*clamp((t-ts)/(SLOT+1)))+')';
    if(!isLast&&t>tEndStart)o*=1-ei(clamp((t-tEndStart)/1.4));
    e.d.style.zIndex=1000+z;e.d.style.opacity=o;e.d.style.filter=f;
    e.d.style.transform='translate(-50%,-50%) perspective(1600px) translate('+x+'px,'+y+'px) scale('+s+') rotate('+r+'deg) rotateY('+ry+'deg)';
    e.d.style.marginLeft='0';
  });
  const en=document.getElementById('endt');en.style.opacity=ei(clamp((t-tEndStart-2.4)/0.9));en.style.transform='translateY('+(20*(1-ei(clamp((t-tEndStart-2.4)/0.9))))+'px)';
  document.getElementById('dark').style.opacity=ei(clamp((t-(DUR-0.9))/0.9));
};
</script></body></html>`;

(async () => {
  const work = path.dirname(OUT); const hf = path.join(work, 'montage.html'); fs.writeFileSync(hf, html);
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: W, height: H } });
  await p.goto('file://' + hf); await p.waitForFunction(() => window.ready === true, null, { timeout: 60000 }); await p.evaluate(() => document.fonts.ready);
  if (process.env.PREVIEW) { for (const t of process.env.PREVIEW.split(',').map(Number)) { await p.evaluate((t) => window.render(t), t); await p.screenshot({ path: path.join(work, `mprev-${t}.jpg`), type: 'jpeg', quality: 80 }); } await b.close(); return console.log('preview', DUR.toFixed(2)); }
  const n = Math.round(DUR * FPS);
  const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-crf', '14', '-preset', 'fast', '-pix_fmt', 'yuv420p', '-r', String(FPS), OUT], { stdio: ['pipe', 'inherit', 'inherit'] });
  for (let k = 0; k < n; k++) {
    await p.evaluate((t) => window.render(t), k / FPS);
    const buf = await p.screenshot({ type: 'jpeg', quality: 92 });
    if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
  }
  ff.stdin.end(); await new Promise((r) => ff.on('close', r)); await b.close();
  console.log('montage', n, 'frames', DUR.toFixed(2) + 's');
})();
