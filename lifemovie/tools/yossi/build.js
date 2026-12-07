// Builds the web versions of the "Yossi" demo film from the untouched source file.
//   node build.js <source.mp4> <narrationDir(s_<i>.wav)> <workDir> <python-with-numpy>
// Adds: branded intro + end card, bus-stop station signs, title, Hebrew narration, burned-in
// subtitles and a generated score. Writes media/demo/yossi/* (full 1080p/720p, trailer, posters, thumbs).
const { chromium } = require('../node_modules/playwright');
const fs = require('fs'), path = require('path'), { execSync } = require('child_process');
const [, , SRC, NAR, WORK, PY = 'python3'] = process.argv;
const ROOT = path.join(__dirname, '..', '..'), OUT = path.join(ROOT, 'media/demo/yossi');
fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync(path.join(WORK, 'ov'), { recursive: true });
const sh = (c) => execSync(c, { stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 1 << 26 }).toString();
const dur = (f) => parseFloat(sh(`ffprobe -v error -show_entries format=duration -of csv=p=0 "${f}"`));
const data = JSON.parse(fs.readFileSync(path.join(__dirname, 'yossi.json'), 'utf8'));
// picture edit (edit.json "video"): cut a range and stretch the following shot to fill it; same length
const VED = JSON.parse(fs.readFileSync(path.join(__dirname, 'edit.json'), 'utf8')).video;
const SRCV = path.join(WORK, 'src-edit.mp4');
const REUSE = process.env.REUSE && fs.existsSync(path.join(WORK, 'src-soft.mp4')); // skip picture edit + dissolves
if (REUSE) {} else if (VED) {
  const [c0, c1] = VED.cut, [s0, s1] = VED.stretch, n = s1 - s0 + (c1 - c0);
  sh(`ffmpeg -y -v error -i "${SRC}" -filter_complex "[0:v]split=3[x][y][z];[x]trim=start_frame=0:end_frame=${c0},setpts=PTS-STARTPTS[a];[y]trim=start_frame=${s0}:end_frame=${s1},setpts=(PTS-STARTPTS)*${n}/${s1 - s0},minterpolate=fps=24:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1,tpad=stop_mode=clone:stop=6,trim=end_frame=${n},setpts=PTS-STARTPTS[b];[z]trim=start_frame=${s1},setpts=PTS-STARTPTS[c];[a][b][c]concat=n=3:v=1:a=0[v]" -map "[v]" -r 24 -c:v libx264 -crf 12 -preset fast -pix_fmt yuv420p ${SRCV}`);
} else fs.copyFileSync(SRC, SRCV);
// soft dissolves at every cut (edit.json "dissolves"), length-preserving
const SRCS = path.join(WORK, 'src-soft.mp4');
if (!REUSE) sh(`${PY} -I ${path.join(__dirname, 'soften.py')} ${SRCV} ${SRCS} ${path.join(__dirname, 'edit.json')}`);
// closing photo montage (montage.js) after the last shot: film fades to black, the album fades up
const FILM_D = dur(SRCS), BLACK = path.join(WORK, 'black.png'), MONT = path.join(WORK, 'montage.mp4'), BODY = path.join(WORK, 'body.mp4');
sh(`ffmpeg -y -v error -f lavfi -i color=black:s=1920x1080 -frames:v 1 ${BLACK}`);
execSync(`node ${path.join(__dirname, 'montage.js')} ${BLACK} ${MONT}`, { stdio: 'inherit' });
sh(`ffmpeg -y -v error -i ${SRCS} -i ${MONT} -filter_complex "[0:v]fade=t=out:st=${(FILM_D - 0.8).toFixed(2)}:d=0.8,setsar=1[a];[1:v]setsar=1[b];[a][b]concat=n=2:v=1:a=0[v]" -map "[v]" -r 24 -c:v libx264 -crf 12 -preset fast -pix_fmt yuv420p ${BODY}`);
const ST = data.stations, SRC_D = dur(BODY), INTRO = 2.6, END = 4.0, TOTAL = INTRO + SRC_D + END;
const font = (f) => 'data:font/woff2;base64,' + fs.readFileSync(path.join(__dirname, '../node_modules/@fontsource', f)).toString('base64');
const b64 = (f) => 'data:image/png;base64,' + fs.readFileSync(path.join(ROOT, f)).toString('base64');

// ---- timeline (times on the final film clock) ----
const ov = []; // {png, at, d}
const cues = []; // narration
const subs = [];
// Narration is placed phrase by phrase (edit.json) so each line lands on the shot it talks about;
// every subtitle is timed to its own phrase.
const EDIT = JSON.parse(fs.readFileSync(path.join(__dirname, 'edit.json'), 'utf8')).phrases;
EDIT.forEach(([i, a, b, at, text], k) => {
  const T = INTRO + at, d = b - a, nextT = k + 1 < EDIT.length ? INTRO + EDIT[k + 1][3] : TOTAL;
  cues.push({ i, a, b, at: T });
  const s0 = T - 0.05, s1 = Math.min(Math.max(T + d + 0.35, s0 + 1.1), nextT - 0.08);
  subs.push({ text, at: s0, d: s1 - s0 });
});
ST.forEach((s, i) => {
  const t0 = INTRO + s.t, next = i + 1 < ST.length ? INTRO + ST[i + 1].t : INTRO + SRC_D;
  if (s.no) ov.push({ kind: 'sign', s, at: t0 + (i === 1 ? 4.4 : 0.35), d: Math.min(4.2, next - t0 - 0.6) });
});
ov.push({ kind: 'title', at: INTRO + ST[1].t + 0.2, d: 4.0 });

const css = `@font-face{font-family:F;src:url(${font('frank-ruhl-libre/files/frank-ruhl-libre-hebrew-500-normal.woff2')})}
@font-face{font-family:H;src:url(${font('heebo/files/heebo-hebrew-400-normal.woff2')})}
@font-face{font-family:HB;src:url(${font('heebo/files/heebo-hebrew-700-normal.woff2')})}
*{margin:0;box-sizing:border-box}html,body{width:1920px;height:1080px;background:transparent;overflow:hidden;direction:rtl}
.sign{position:absolute;top:84px;right:96px;display:flex;align-items:stretch;border-radius:22px;overflow:hidden;box-shadow:0 14px 40px rgba(0,0,0,.45)}
.sign .bus{background:#D9A53F;width:104px;display:grid;place-items:center}
.sign .txt{background:rgba(14,27,61,.92);padding:18px 30px 18px 34px;color:#fff;border:2px solid rgba(235,196,108,.55);border-right:0;border-radius:22px 0 0 22px}
.sign .no{font:700 24px HB;color:#EBC46C;letter-spacing:.06em}.sign .h{font:500 50px/1.15 F;margin-top:2px}.sign .y{font:400 26px H;color:#cfd3e2;margin-top:4px;letter-spacing:.08em}
.pole{position:absolute;top:84px;right:96px}
.sub{position:absolute;left:220px;right:220px;bottom:96px;text-align:center}
.sub span{font:400 46px/1.5 H;color:#fff;background:rgba(0,0,0,.42);padding:4px 18px;border-radius:10px;box-decoration-break:clone;-webkit-box-decoration-break:clone;text-shadow:0 2px 3px rgba(0,0,0,.6)}
.title{position:absolute;inset:0;display:grid;place-content:center;text-align:center;background:radial-gradient(ellipse at center,rgba(0,0,0,.55),rgba(0,0,0,0) 62%)}
.title h1{font:500 132px/1 F;color:#EBC46C;text-shadow:0 6px 30px rgba(0,0,0,.6)}.title p{font:400 44px H;color:#fff;margin-top:22px;text-shadow:0 3px 14px #000}
.card{position:absolute;inset:0;background:radial-gradient(ellipse at 50% 42%,#18264d 0,#0b1430 55%,#05070d 100%);display:grid;place-content:center;text-align:center;color:#f6efe0}
.card .k{font:400 34px H;letter-spacing:.3em;color:#EBC46C;margin-top:30px}.card h2{font:500 92px/1.15 F}.card p{font:400 36px/1.5 H;color:#d9dcea;margin-top:20px}
.card .demo{position:absolute;bottom:70px;left:0;right:0;font:400 28px H;color:#9aa3bd;letter-spacing:.04em}`;
const busSvg = '<svg width="58" height="58" viewBox="0 0 24 24" fill="none" stroke="#0E1B3D" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="3" width="16" height="15" rx="3"/><path d="M4 11h16M8 21v-3M16 21v-3"/><circle cx="8" cy="15" r="1"/><circle cx="16" cy="15" r="1"/></svg>';
const logo = b64('media/brand/logo-light.png');

(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
  const shot = async (html, file, bg = false) => { await p.setContent(`<!DOCTYPE html><html><head><style>${css}</style></head><body>${html}</body></html>`); await p.evaluate(() => document.fonts.ready); await p.screenshot({ path: file, omitBackground: !bg }); };
  for (const [k, o] of ov.entries()) {
    o.png = path.join(WORK, 'ov', `o${k}.png`);
    if (o.kind === 'sign') await shot(`<div class="sign"><div class="txt"><div class="no">${o.s.no}</div><div class="h">${o.s.h}</div><div class="y">${o.s.y}</div></div><div class="bus">${busSvg}</div></div>`, o.png);
    else await shot(`<div class="title"><div><h1>יוסי</h1><p>הנהג של החיים</p></div></div>`, o.png);
  }
  for (const [k, s] of subs.entries()) { s.png = path.join(WORK, 'ov', `s${k}.png`); await shot(`<div class="sub"><span>${s.text}</span></div>`, s.png); }
  await shot(`<div class="card"><div><img src="${logo}" style="width:420px"><div class="k">מציגה</div></div></div>`, path.join(WORK, 'intro.png'), true);
  await shot(`<div class="card"><div><h2>הסיפור שלכם<br>הוא הסרט הבא</h2><p>ספרו לנו על מי שאתם אוהבים. אנחנו נהפוך את זה לסרט.</p></div></div>`, path.join(WORK, 'end.png'), true);
  await b.close();
  console.log('overlays', ov.length, 'subs', subs.length, 'total', TOTAL.toFixed(2));

  // ---- audio: score + narration with ducking ----
  const music = path.join(WORK, 'music.wav');
  sh(`${PY} ${path.join(__dirname, '..', 'music.py')} ${TOTAL.toFixed(2)} ${path.join(WORK, 'score.wav')}`);
  // the album gets its own upbeat cue: the score fades out as the album fades up, the cue runs to the end card
  const MS = INTRO + FILM_D, CUE0 = MS - 0.6, cue = path.join(WORK, 'album-cue.wav');
  sh(`${PY} ${path.join(__dirname, '..', 'music-album.py')} ${(TOTAL - CUE0).toFixed(2)} ${cue} 3.4`);
  sh(`ffmpeg -y -v error -i ${path.join(WORK, 'score.wav')} -i ${cue} -filter_complex "[0:a]afade=t=out:st=${CUE0.toFixed(2)}:d=2.0[s];[1:a]volume=0.95,afade=t=in:d=1.2,adelay=${Math.round(CUE0 * 1000)}|${Math.round(CUE0 * 1000)}[c];[s][c]amix=inputs=2:normalize=0:duration=first[a]" -map "[a]" -c:a pcm_s16le ${music}`);
  const nIn = cues.map((c) => `-i ${path.join(NAR, `s_${c.i}.wav`)}`).join(' ');
  const nF = cues.map((c, k) => { const d = (c.b - c.a).toFixed(3), ms = Math.round(c.at * 1000); return `[${k + 1}:a]atrim=${c.a}:${c.b},asetpts=PTS-STARTPTS,afade=t=in:d=0.02,afade=t=out:st=${(c.b - c.a - 0.04).toFixed(3)}:d=0.04,aresample=44100,aformat=channel_layouts=stereo,adelay=${ms}|${ms}[n${k}]`; }).join(';');
  sh(`ffmpeg -y -v error -i ${music} ${nIn} -filter_complex "[0:a]volume=0.6[m];${nF};${cues.map((c, k) => `[n${k}]`).join('')}amix=inputs=${cues.length}:normalize=0,highpass=f=80,acompressor=threshold=0.25:ratio=3:attack=5:release=120,volume=1.15,apad[v];[v]asplit[v1][v2];[m][v1]sidechaincompress=threshold=0.03:ratio=5:attack=30:release=500[md];[md][v2]amix=inputs=2:normalize=0,alimiter=limit=0.9[a]" -map "[a]" -t ${TOTAL.toFixed(2)} -c:a pcm_s16le ${path.join(WORK, 'mix.wav')}`);

  // ---- video master: intro + source + end, overlays ----
  const all = [...ov, ...subs];
  const inputs = all.map((o) => `-loop 1 -t ${o.d.toFixed(2)} -i ${o.png}`).join(' ');
  let g = `[0:v]scale=1920:1080,setsar=1,fps=24,format=yuv420p,fade=t=out:st=${INTRO - 0.5}:d=0.5[i];[1:v]scale=1920:1080,setsar=1,fps=24,format=yuv420p,fade=t=in:st=0:d=0.6,fade=t=out:st=${(SRC_D - 0.8).toFixed(2)}:d=0.8[s];[2:v]scale=1920:1080,setsar=1,fps=24,format=yuv420p,fade=t=in:st=0:d=0.6[e];[i][s][e]concat=n=3:v=1:a=0[b0]`;
  all.forEach((o, k) => { g += `;[${k + 3}:v]format=rgba,fade=t=in:st=0:d=${o.kind ? 0.35 : 0.12}:alpha=1,fade=t=out:st=${(o.d - (o.kind ? 0.35 : 0.12)).toFixed(2)}:d=${o.kind ? 0.35 : 0.12}:alpha=1,setpts=PTS-STARTPTS+${o.at.toFixed(3)}/TB[o${k}];[b${k}][o${k}]overlay=0:0:eof_action=pass:enable='between(t,${o.at.toFixed(3)},${(o.at + o.d).toFixed(3)})'[b${k + 1}]`; });
  fs.writeFileSync(path.join(WORK, 'graph.txt'), g);
  const master = path.join(WORK, 'master.mp4');
  sh(`ffmpeg -y -v error -loop 1 -t ${INTRO} -i ${path.join(WORK, 'intro.png')} -i "${BODY}" -loop 1 -t ${END} -i ${path.join(WORK, 'end.png')} ${inputs} -i ${path.join(WORK, 'mix.wav')} -filter_complex_script ${path.join(WORK, 'graph.txt')} -map "[b${all.length}]" -map ${all.length + 3}:a -c:v libx264 -crf 16 -preset medium -pix_fmt yuv420p -c:a aac -b:a 160k -t ${TOTAL.toFixed(2)} ${master}`);
  console.log('master done');
  // brand outro (media/brand/outro.mp4) after the end card: video dissolve + audio crossfade
  const OUTRO = path.join(ROOT, 'media/brand/outro.mp4'), masterO = path.join(WORK, 'master-outro.mp4');
  sh(`ffmpeg -y -v error -i ${master} -i ${OUTRO} -filter_complex "[1:v]fps=24,scale=1920:1080,setsar=1,format=yuv420p,settb=1/24,setpts=PTS-STARTPTS[ov];[0:v]fps=24,settb=1/24,setpts=PTS-STARTPTS[mv];[mv][ov]xfade=transition=fade:duration=0.6:offset=${(TOTAL - 0.6).toFixed(3)}[v];[1:a]aresample=48000,aformat=channel_layouts=stereo,volume=1.6[oa];[0:a]aresample=48000[ma];[ma][oa]acrossfade=d=0.6[a]" -map "[v]" -map "[a]" -c:v libx264 -crf 16 -preset medium -pix_fmt yuv420p -c:a aac -b:a 160k ${masterO}`);

  // ---- web encodes ----
  const enc = (args, out) => sh(`ffmpeg -y -v error ${args} -movflags +faststart ${path.join(OUT, out)}`);
  // two-pass to fixed sizes: ~28MB (1080) / ~20MB (720), under the 32MB asset limit
  const two = (vf, vb, ab, out) => { const pl = path.join(WORK, 'x264-' + out); sh(`ffmpeg -y -v error -i ${masterO} ${vf} -c:v libx264 -preset slow -tune film -b:v ${vb} -pass 1 -passlogfile ${pl} -an -f mp4 /dev/null`); enc(`-i ${masterO} ${vf} -c:v libx264 -preset slow -tune film -b:v ${vb} -pass 2 -passlogfile ${pl} -pix_fmt yuv420p -c:a aac -b:a ${ab}`, out); };
  two('', '820k', '112k', 'yossi-1080.mp4');
  two('-vf scale=1280:720', '560k', '96k', 'yossi-720.mp4');
  if (process.env.SKIP_TRAILER) { console.log('done (no trailer/posters)'); return; }
  // trailer: the best beats (source clock), silent, for muted autoplay
  const beats = [[1.0, 3.2], [10.5, 2.4], [20.2, 1.8], [56.0, 4.0], [70.5, 3.0], [83.0, 2.6], [111.5, 3.2], [133.0, 3.0], [141.0, 3.2], [149.0, 2.8], [166.0, 2.6], [173.0, 3.4]];
  const tf = beats.map(([s, d], k) => `[0:v]trim=start=${s}:duration=${d},setpts=PTS-STARTPTS,scale=1280:720,fps=24,format=yuv420p${k ? ',fade=t=in:st=0:d=0.25' : ''}[t${k}]`).join(';');
  sh(`ffmpeg -y -v error -i "${SRC}" -filter_complex "${tf};${beats.map((_, k) => `[t${k}]`).join('')}concat=n=${beats.length}:v=1:a=0,fade=t=out:st=${(beats.reduce((a, x) => a + x[1], 0) - 0.6).toFixed(2)}:d=0.6[v]" -map "[v]" -an -c:v libx264 -crf 27 -preset slow -tune film -maxrate 1100k -bufsize 2200k -pix_fmt yuv420p -movflags +faststart ${path.join(OUT, 'yossi-trailer.mp4')}`);
  // posters + station thumbnails (source frames: sharp, no overlays)
  sh(`ffmpeg -y -v error -ss 166.5 -i "${SRC}" -frames:v 1 -vf scale=1280:-2 -q:v 3 ${path.join(OUT, 'poster.jpg')}`);
  sh(`ffmpeg -y -v error -ss 5.5 -i "${SRC}" -frames:v 1 -vf scale=1280:-2 -q:v 3 ${path.join(OUT, 'poster-grill.jpg')}`);
  const thumbAt = [6, 13, 29.5, 46, 57.5, 72, 83, 104, 112, 124, 135, 143, 152, 170];
  ST.forEach((s, i) => sh(`ffmpeg -y -v error -ss ${thumbAt[i]} -i "${SRC}" -frames:v 1 -vf scale=480:-2 -q:v 4 ${path.join(OUT, `st-${i}.jpg`)}`));
  fs.writeFileSync(path.join(OUT, 'chapters.json'), JSON.stringify({ intro: INTRO, total: +TOTAL.toFixed(2), stations: ST.map((s, i) => ({ ...s, at: +(INTRO + s.t).toFixed(2), thumb: `media/demo/yossi/st-${i}.jpg` })) }, null, 1));
  console.log('done', fs.readdirSync(OUT).map((f) => f + ':' + Math.round(fs.statSync(path.join(OUT, f)).size / 1024) + 'K').join(' '));
})();
