# Original, generated upbeat cue for the closing photo album (no samples, no copyright):
# bright and warm, 116 bpm in E major, I–V–vi–IV. Piano eighths, bass, kick/clap/shaker groove,
# a bell melody and a string pad. Opens with a short swell (album title), ends on a ringing tonic.
# Usage: python music-album.py <seconds> <out.wav> [grooveStart=2.4]
import sys, numpy as np, soundfile as sf
T = float(sys.argv[1]); out = sys.argv[2]; G0 = float(sys.argv[3]) if len(sys.argv) > 3 else 2.4
SR = 44100; n = int(T * SR); t = np.arange(n) / SR
mix = np.zeros((n, 2)); rng = np.random.default_rng(3)
def hz(m): return 440 * 2 ** ((m - 69) / 12)
def add(sig, start, pan=0.5, g=1.0):
    i = int(start * SR)
    if i >= n or i + len(sig) <= 0: return
    j = min(n, i + len(sig)); s = sig[: j - i] * g
    mix[i:j, 0] += s * (1 - pan) * 2 ** .5 * .7; mix[i:j, 1] += s * pan * 2 ** .5 * .7
def piano(f, dur, vel):
    k = int(dur * SR); tt = np.arange(k) / SR
    env = np.exp(-tt * 3.0) * np.minimum(1, tt / 0.003)
    return vel * sum(a * np.sin(2 * np.pi * f * h * tt + h) for h, a in [(1, 1), (2, .5), (3, .2), (4, .1), (6, .04)]) * env
def bell(f, dur, vel):
    k = int(dur * SR); tt = np.arange(k) / SR
    env = np.exp(-tt * 2.2) * np.minimum(1, tt / 0.002)
    return vel * (np.sin(2 * np.pi * f * tt) + .45 * np.sin(2 * np.pi * f * 2.76 * tt) * np.exp(-tt * 5) + .25 * np.sin(2 * np.pi * f * 5.4 * tt) * np.exp(-tt * 9)) * env
def bassn(f, dur, vel):
    k = int(dur * SR); tt = np.arange(k) / SR
    env = np.minimum(1, tt / 0.01) * np.exp(-tt * 1.6) * np.minimum(1, (dur - tt) / 0.05)
    return vel * (np.sin(2 * np.pi * f * tt) + .3 * np.sin(4 * np.pi * f * tt)) * env
def kick():
    k = int(.35 * SR); tt = np.arange(k) / SR
    return np.sin(2 * np.pi * (50 * tt + 90 / 30 * (1 - np.exp(-tt * 30)))) * np.exp(-tt * 9)
def clap():
    k = int(.22 * SR); tt = np.arange(k) / SR
    nz = rng.standard_normal(k); env = sum(np.exp(-np.maximum(0, tt - d) * 40) * (tt >= d) for d in (0, .011, .022)) * np.exp(-tt * 14)
    x = nz * env; return np.convolve(x, [1, -0.6], 'same') * .5
def shaker():
    k = int(.07 * SR); tt = np.arange(k) / SR
    return np.diff(np.concatenate([[0], rng.standard_normal(k)])) * np.exp(-tt * 60) * .5

bpm = 116; beat = 60 / bpm; bar = 4 * beat
E = 64
chords = [[0, 4, 7], [7, 11, 14], [9, 12, 16], [5, 9, 12]]          # E B C#m A
roots = [E - 24, E - 17, E - 15, E - 19]
mel = [  # (beat offset in 2-bar phrase, semitone over E, length in beats)
    [(0, 16, 1.5), (1.5, 14, .5), (2, 12, 1), (3, 11, 1), (4, 11, 1.5), (5.5, 12, .5), (6, 14, 2)],
    [(0, 16, 1.5), (1.5, 19, .5), (2, 21, 1), (3, 19, 1), (4, 16, 1.5), (5.5, 14, .5), (6, 12, 2)],
]
# intro swell: pad + rising piano arpeggio over E until the groove starts
tt = t[: int(G0 * SR)]
sw = sum(np.sin(2 * np.pi * hz(E + m) * tt * (1 + 0.002 * d)) for m in (0, 4, 7, 12) for d in (-1, 1)) * (tt / G0) ** 1.5 * 0.05
mix[: len(tt), 0] += sw; mix[: len(tt), 1] += sw
for k, m in enumerate([0, 4, 7, 11, 12, 16, 19, 23]):
    add(piano(hz(E + m), 2.0, .12 + .015 * k), G0 - 8 * beat / 2 + k * beat / 2, .4 + .03 * k)
END = T - 3.2   # last full downbeat region: hold tonic and ring out
b = 0; s0 = G0
while s0 < END:
    c = chords[b % 4]; full = b >= 2
    for k in range(8):                                   # piano eighths
        when = s0 + k * beat / 2
        if when >= END: break
        vel = (.15 if k % 2 == 0 else .10) * (1.1 if full else .9)
        for m in c: add(piano(hz(E + m), .6, vel / 2), when, .35)
        if k in (0, 3, 6): add(piano(hz(E + c[0] - 12), .8, .08), when, .6)
    for k, (o, d) in enumerate([(0, 1.5), (1.5, 1), (2.5, 1.5)]):  # bass push
        if s0 + o * beat < END: add(bassn(hz(roots[b % 4]), d * beat, .32), s0 + o * beat, .5)
    for k in range(4):                                   # drums
        when = s0 + k * beat
        if when >= END: break
        if k in (0, 2) or (full and k == 3 and b % 2): add(kick(), when, .5, .55 if k != 3 else .35)
        if k in (1, 3) and b >= 1: add(clap(), when, .55, .32)
    if b >= 1:
        for k in range(16):
            when = s0 + k * beat / 4
            if when < END: add(shaker(), when, .7, .10 if k % 2 else .16)
    if full:                                             # bell melody, 2-bar phrases
        for o, m, d in mel[(b // 2) % 2] if b % 2 == 0 else []:
            if s0 + o * beat < END: add(bell(hz(E + m + 12), d * beat + .8, .10), s0 + o * beat, .62)
    i = int(s0 * SR); j = min(n, int((s0 + bar + .6) * SR)); tp = np.arange(j - i) / SR   # pad
    env = np.minimum(1, tp / .3) * np.minimum(1, np.maximum(0, (bar + .6 - tp) / .6))
    pad = sum(np.sin(2 * np.pi * hz(E + m) * tp * (1 + .003 * d)) for m in c for d in (-1, 1)) * env * .028
    mix[i:j, 0] += pad; mix[i:j, 1] += pad
    b += 1; s0 += bar
# ending: big tonic chord + kick, ringing out
for m in (0, 4, 7, 12, 16): add(piano(hz(E + m), 3.4, .16), s0, .4)
add(bell(hz(E + 28), 3.0, .10), s0, .6); add(bassn(hz(E - 24), 3.0, .3), s0, .5); add(kick(), s0, .5, .55)
i = int(s0 * SR); tp = np.arange(n - i) / SR
pad = sum(np.sin(2 * np.pi * hz(E + m) * tp) for m in (0, 4, 7)) * np.exp(-tp * .8) * .04; mix[i:, 0] += pad; mix[i:, 1] += pad
for d, g in [(0.029, .3), (0.043, .26), (0.067, .2), (0.101, .16), (0.149, .1)]:   # room
    k = int(d * SR)
    for ch in (0, 1):
        x = mix[:, ch].copy(); y = np.zeros(n); y[k:] = x[:-k] * g; mix[:, ch] += y if ch == 0 else np.roll(y, 9)
mix *= np.minimum(1, (T - t) / 2.0)[:, None]
mix /= np.max(np.abs(mix)) * 1.12
sf.write(out, mix.astype(np.float32), SR)
print('album cue', T, 'bars', b)
