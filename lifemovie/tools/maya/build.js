// Builds the web versions of the "Maya & Gideon" film (golden anniversary) from the untouched source file
// and the narration recording.
//   node build.js <source.mp4> <narration.mp3> <workDir> <python-with-numpy>
// edit.json (from plan.py) holds the picture edit: every shot is slowed and/or held so the line
// that talks about it lands on it. Adds intro + end card, title, burned-in subtitles and a score.
const { chromium } = require('../node_modules/playwright');
const fs = require('fs'), path = require('path'), { execSync } = require('child_process');
const [, , SRC, NARR, WORK, PY = 'python3'] = process.argv;
const ROOT = path.join(__dirname, '..', '..'), OUT = path.join(ROOT, 'media/demo/maya');
const SEGD = path.join(WORK, 'seg');
[OUT, SEGD, path.join(WORK, 'ov')].forEach((d) => fs.mkdirSync(d, { recursive: true }));
const sh = (c) => execSync(c, { stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 1 << 26 }).toString();
const dur = (f) => parseFloat(sh(`ffprobe -v error -show_entries format=duration -of csv=p=0 "${f}"`));
const ED = JSON.parse(fs.readFileSync(path.join(__dirname, 'edit.json'), 'utf8'));
const SEG = ED.segments, TEMPO = ED.tempo, FPS = 24;

// ---- picture: per-shot slow-motion (motion interpolated) + hold with a slow push-in ----
const F = (t) => Math.round(t * FPS);
const jobs = SEG.map((g, k) => {
  const n = F(g.at + g.D) - F(g.at), out = path.join(SEGD, `g${String(k).padStart(2, '0')}.mp4`);
  let vf = `trim=start_frame=${F(g.vs)}:end_frame=${F(g.ve)},setpts=(PTS-STARTPTS)*${g.slow}`;
  if (g.slow > 1.02) vf += `,minterpolate=fps=${FPS}:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1`;
  vf += `,fps=${FPS},tpad=stop_mode=clone:stop=${Math.ceil(g.hold * FPS) + 12},trim=end_frame=${n},setpts=PTS-STARTPTS`;
  if (g.hold > 0.1) vf += `,scale=3840:-1,zoompan=z='1+0.07*on/${n}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=1920x1080:fps=${FPS}`;
  return `ffmpeg -y -v error -i "${SRC}" -vf "${vf}" -an -c:v libx264 -crf 12 -preset fast -pix_fmt yuv420p ${out}`;
});
if (!process.env.SKIP_SEG) {
  // a shot is re-rendered only when its command changed (the .sh file doubles as the cache key)
  const js = jobs.map((j, k) => { const f = path.join(SEGD, `j${k}.sh`), o = path.join(SEGD, `g${String(k).padStart(2, '0')}.mp4`); if (fs.existsSync(f) && fs.readFileSync(f, 'utf8') === j + '\n' && fs.existsSync(o)) return null; fs.writeFileSync(f, j + '\n'); return f; }).filter(Boolean);
  console.log('shots to render', js.length);
  if (js.length)
  sh(`printf '%s\\n' ${js.join(' ')} | xargs -P 4 -n 1 sh`);
}
const list = SEG.map((_, k) => `file '${path.join(SEGD, `g${String(k).padStart(2, '0')}.mp4`)}'`).join('\n');
fs.writeFileSync(path.join(WORK, 'list.txt'), list);
const FILM = path.join(WORK, 'film.mp4'), SOFT = path.join(WORK, 'film-soft.mp4');
sh(`ffmpeg -y -v error -f concat -safe 0 -i ${path.join(WORK, 'list.txt')} -c copy ${FILM}`);
// soft dissolves at every hard cut (edit.json "dissolves"), length-preserving
sh(`${PY} -I ${path.join(__dirname, '..', 'yossi', 'soften.py')} ${FILM} ${SOFT} ${path.join(__dirname, 'edit.json')}`);
// closing photo album (../yossi/montage.js with album.json) after the last shot: film fades to black, the album fades up
const FILM_D = dur(SOFT), BLACK = path.join(WORK, 'black.png'), MONT = path.join(WORK, 'montage.mp4'), BODY = path.join(WORK, 'body.mp4');
if (!process.env.REUSE_MONT || !fs.existsSync(MONT)) {
  sh(`ffmpeg -y -v error -f lavfi -i color=black:s=1920x1080 -frames:v 1 ${BLACK}`);
  execSync(`node ${path.join(__dirname, '..', 'yossi', 'montage.js')} ${BLACK} ${MONT} ${path.join(__dirname, 'album.json')}`, { stdio: 'inherit' });
}
sh(`ffmpeg -y -v error -i ${SOFT} -i ${MONT} -filter_complex "[0:v]fade=t=out:st=${(FILM_D - 0.8).toFixed(2)}:d=0.8,setsar=1,fps=24[a];[1:v]setsar=1,fps=24[b];[a][b]concat=n=2:v=1:a=0[v]" -map "[v]" -r 24 -c:v libx264 -crf 12 -preset fast -pix_fmt yuv420p ${BODY}`);
const BODY_D = dur(BODY), INTRO = 2.6, END = 4.0, TOTAL = INTRO + BODY_D + END;
const font = (f) => 'data:font/woff2;base64,' + fs.readFileSync(path.join(__dirname, '../node_modules/@fontsource', f)).toString('base64');
const b64 = (f) => 'data:image/png;base64,' + fs.readFileSync(path.join(ROOT, f)).toString('base64');

// ---- timeline (final film clock) ----
const cues = [], subs = [], ov = [];
const phr = SEG.flatMap((g) => g.nar);
phr.forEach(([a, b, at, text], k) => {
  const prevB = k ? phr[k - 1][1] : 0, nextA = k + 1 < phr.length ? phr[k + 1][0] : b + 1;
  const a0 = Math.max(a - 0.06, (a + prevB) / 2), b0 = Math.min(b + 0.14, (b + nextA) / 2);
  const T = INTRO + at - (a - a0) / TEMPO, d = (b0 - a0) / TEMPO;
  cues.push({ a: a0, b: b0, at: T });
  const nextT = k + 1 < phr.length ? INTRO + phr[k + 1][2] : TOTAL;
  const s0 = INTRO + at - 0.05, s1 = Math.min(Math.max(INTRO + at + (b - a) / TEMPO + 0.35, s0 + 1.1), nextT - 0.08);
  subs.push({ text, at: s0, d: s1 - s0 });
});
ov.push({ kind: 'title', at: INTRO + SEG[1].at + 0.2, d: 4.0 });

const css = `@font-face{font-family:F;src:url(${font('frank-ruhl-libre/files/frank-ruhl-libre-hebrew-500-normal.woff2')})}
@font-face{font-family:H;src:url(${font('heebo/files/heebo-hebrew-400-normal.woff2')})}
*{margin:0;box-sizing:border-box}html,body{width:1920px;height:1080px;background:transparent;overflow:hidden;direction:rtl}
.sub{position:absolute;left:220px;right:220px;bottom:96px;text-align:center}
.sub span{font:400 46px/1.5 H;color:#fff;background:rgba(0,0,0,.42);padding:4px 18px;border-radius:10px;box-decoration-break:clone;-webkit-box-decoration-break:clone;text-shadow:0 2px 3px rgba(0,0,0,.6)}
.title{position:absolute;inset:0;display:grid;place-content:center;text-align:center;background:radial-gradient(ellipse at center,rgba(0,0,0,.55),rgba(0,0,0,0) 62%)}
.title h1{font:500 132px/1 F;color:#EBC46C;text-shadow:0 6px 30px rgba(0,0,0,.6)}.title p{font:400 44px H;color:#fff;margin-top:22px;text-shadow:0 3px 14px #000}
.card{position:absolute;inset:0;background:radial-gradient(ellipse at 50% 42%,#18264d 0,#0b1430 55%,#05070d 100%);display:grid;place-content:center;text-align:center;color:#f6efe0}
.card .k{font:400 34px H;letter-spacing:.3em;color:#EBC46C;margin-top:30px}.card h2{font:500 92px/1.15 F}.card p{font:400 36px/1.5 H;color:#d9dcea;margin-top:20px}
.card .demo{position:absolute;bottom:70px;left:0;right:0;font:400 28px H;color:#9aa3bd;letter-spacing:.04em}`;
const logo = b64('media/brand/logo-light.png');

(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
  const shot = async (html, file, bg = false) => { await p.setContent(`<!DOCTYPE html><html><head><style>${css}</style></head><body>${html}</body></html>`); await p.evaluate(() => document.fonts.ready); await p.screenshot({ path: file, omitBackground: !bg }); };
  for (const [k, o] of ov.entries()) { o.png = path.join(WORK, 'ov', `o${k}.png`); await shot(`<div class="title"><div><h1>מאיה וגדעון</h1><p>על אותו התדר</p></div></div>`, o.png); }
  for (const [k, s] of subs.entries()) { s.png = path.join(WORK, 'ov', `s${k}.png`); await shot(`<div class="sub"><span>${s.text}</span></div>`, s.png); }
  await shot(`<div class="card"><div><img src="${logo}" style="width:420px"><div class="k">מציגה</div></div></div>`, path.join(WORK, 'intro.png'), true);
  await shot(`<div class="card"><div><h2>הסיפור שלכם<br>הוא הסרט הבא</h2><p>ספרו לנו על מי שאתם אוהבים. אנחנו נהפוך את זה לסרט.</p></div></div>`, path.join(WORK, 'end.png'), true);
  await b.close();
  console.log('subs', subs.length, 'film', FILM_D.toFixed(2), 'album', (BODY_D - FILM_D).toFixed(2), 'total', TOTAL.toFixed(2));

  // ---- audio: score + narration (tempo-adjusted phrases) with ducking ----
  const music = path.join(WORK, 'music.wav');
  sh(`${PY} ${path.join(__dirname, '..', 'music.py')} ${TOTAL.toFixed(2)} ${path.join(WORK, 'score.wav')}`);
  // the album gets its own upbeat cue: the score fades out as the album fades up, the cue runs to the end card
  const CUE0 = INTRO + FILM_D - 0.6, cue = path.join(WORK, 'album-cue.wav');
  sh(`${PY} ${path.join(__dirname, '..', 'music-album.py')} ${(TOTAL - CUE0).toFixed(2)} ${cue} 3.4`);
  sh(`ffmpeg -y -v error -i ${path.join(WORK, 'score.wav')} -i ${cue} -filter_complex "[0:a]afade=t=out:st=${CUE0.toFixed(2)}:d=2.0[s];[1:a]volume=0.95,afade=t=in:d=1.2,adelay=${Math.round(CUE0 * 1000)}|${Math.round(CUE0 * 1000)}[c];[s][c]amix=inputs=2:normalize=0:duration=first[a]" -map "[a]" -c:a pcm_s16le ${music}`);
  const nF = cues.map((c, k) => { const ms = Math.round(c.at * 1000); return `[r${k}]atrim=${c.a.toFixed(3)}:${c.b.toFixed(3)},asetpts=PTS-STARTPTS,atempo=${TEMPO},afade=t=in:d=0.02,afade=t=out:st=${((c.b - c.a) / TEMPO - 0.05).toFixed(3)}:d=0.05,aresample=44100,aformat=channel_layouts=stereo,adelay=${ms}|${ms}[n${k}]`; }).join(';');
  const split = `[1:a]asplit=${cues.length}${cues.map((_, k) => `[r${k}]`).join('')}`;
  fs.writeFileSync(path.join(WORK, 'agraph.txt'), `${split};[0:a]volume=0.6[m];${nF};${cues.map((c, k) => `[n${k}]`).join('')}amix=inputs=${cues.length}:normalize=0,highpass=f=80,acompressor=threshold=0.25:ratio=3:attack=5:release=120,volume=1.15,apad[v];[v]asplit[v1][v2];[m][v1]sidechaincompress=threshold=0.03:ratio=5:attack=30:release=500[md];[md][v2]amix=inputs=2:normalize=0,alimiter=limit=0.9[a]`);
  sh(`ffmpeg -y -v error -i ${music} -i "${NARR}" -filter_complex_script ${path.join(WORK, 'agraph.txt')} -map "[a]" -t ${TOTAL.toFixed(2)} -c:a pcm_s16le ${path.join(WORK, 'mix.wav')}`);

  // ---- video master: intro + film + end, overlays ----
  const all = [...ov, ...subs];
  const inputs = all.map((o) => `-loop 1 -t ${o.d.toFixed(2)} -i ${o.png}`).join(' ');
  let g = `[0:v]scale=1920:1080,setsar=1,fps=24,format=yuv420p,fade=t=out:st=${INTRO - 0.5}:d=0.5[i];[1:v]scale=1920:1080,setsar=1,fps=24,format=yuv420p,fade=t=in:st=0:d=0.6,fade=t=out:st=${(BODY_D - 0.8).toFixed(2)}:d=0.8[s];[2:v]scale=1920:1080,setsar=1,fps=24,format=yuv420p,fade=t=in:st=0:d=0.6[e];[i][s][e]concat=n=3:v=1:a=0[b0]`;
  all.forEach((o, k) => { const fd = o.kind ? 0.35 : 0.12; g += `;[${k + 3}:v]format=rgba,fade=t=in:st=0:d=${fd}:alpha=1,fade=t=out:st=${(o.d - fd).toFixed(2)}:d=${fd}:alpha=1,setpts=PTS-STARTPTS+${o.at.toFixed(3)}/TB[o${k}];[b${k}][o${k}]overlay=0:0:eof_action=pass:enable='between(t,${o.at.toFixed(3)},${(o.at + o.d).toFixed(3)})'[b${k + 1}]`; });
  fs.writeFileSync(path.join(WORK, 'graph.txt'), g);
  const master = path.join(WORK, 'master.mp4');
  sh(`ffmpeg -y -v error -loop 1 -t ${INTRO} -i ${path.join(WORK, 'intro.png')} -i "${BODY}" -loop 1 -t ${END} -i ${path.join(WORK, 'end.png')} ${inputs} -i ${path.join(WORK, 'mix.wav')} -filter_complex_script ${path.join(WORK, 'graph.txt')} -map "[b${all.length}]" -map ${all.length + 3}:a -c:v libx264 -crf 16 -preset medium -pix_fmt yuv420p -c:a aac -b:a 160k -t ${TOTAL.toFixed(2)} ${master}`);
  console.log('master done');
  // brand outro (media/brand/outro.mp4) after the end card: video dissolve + audio crossfade
  const OUTRO = path.join(ROOT, 'media/brand/outro.mp4'), masterO = path.join(WORK, 'master-outro.mp4');
  sh(`ffmpeg -y -v error -i ${master} -i ${OUTRO} -filter_complex "[1:v]fps=24,scale=1920:1080,setsar=1,format=yuv420p,settb=1/24,setpts=PTS-STARTPTS[ov];[0:v]fps=24,settb=1/24,setpts=PTS-STARTPTS[mv];[mv][ov]xfade=transition=fade:duration=0.6:offset=${(TOTAL - 0.6).toFixed(3)}[v];[1:a]aresample=48000,aformat=channel_layouts=stereo,volume=1.6[oa];[0:a]aresample=48000[ma];[ma][oa]acrossfade=d=0.6[a]" -map "[v]" -map "[a]" -c:v libx264 -crf 16 -preset medium -pix_fmt yuv420p -c:a aac -b:a 160k ${masterO}`);

  // ---- web encodes: two-pass, ~28MB (1080) / ~19MB (720), under the 32MB asset limit ----
  const enc = (args, out) => sh(`ffmpeg -y -v error ${args} -movflags +faststart ${path.join(OUT, out)}`);
  const two = (vf, vb, ab, out) => { const pl = path.join(WORK, 'x264-' + out); sh(`ffmpeg -y -v error -i ${masterO} ${vf} -c:v libx264 -preset slow -tune film -b:v ${vb} -pass 1 -passlogfile ${pl} -an -f mp4 /dev/null`); enc(`-i ${masterO} ${vf} -c:v libx264 -preset slow -tune film -b:v ${vb} -pass 2 -passlogfile ${pl} -pix_fmt yuv420p -c:a aac -b:a ${ab}`, out); };
  two('', '680k', '96k', 'maya-1080.mp4');
  two('-vf scale=1280:720', '480k', '80k', 'maya-720.mp4');
  sh(`ffmpeg -y -v error -ss 172.0 -i "${SRC}" -frames:v 1 -vf scale=1280:-2 -q:v 3 ${path.join(OUT, 'poster.jpg')}`);
  fs.writeFileSync(path.join(OUT, 'meta.json'), JSON.stringify({ intro: INTRO, total: +TOTAL.toFixed(2) }));
  console.log('done', fs.readdirSync(OUT).map((f) => f + ':' + Math.round(fs.statSync(path.join(OUT, f)).size / 1024) + 'K').join(' '));
})();
