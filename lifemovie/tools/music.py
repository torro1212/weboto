# Original, generated score for the sample film (no samples, no copyright):
# a slow piano arpeggio over a warm string pad, I–vi–IV–V in D major, ~66 bpm.
# Usage: python music.py <seconds> <out.wav>
import sys, numpy as np, soundfile as sf
T = float(sys.argv[1]); out = sys.argv[2]; SR = 44100
n = int(T * SR); t = np.arange(n) / SR
mix = np.zeros((n, 2))
def hz(m): return 440 * 2 ** ((m - 69) / 12)
def piano(f, dur, vel):
    k = int(dur * SR); tt = np.arange(k) / SR
    env = np.exp(-tt * 2.2) * np.minimum(1, tt / 0.004)
    w = sum(a * np.sin(2 * np.pi * f * h * tt + h) for h, a in [(1, 1), (2, .42), (3, .18), (4, .1), (5, .05)])
    return vel * w * env
def add(sig, start, pan):
    i = int(start * SR); j = min(n, i + len(sig))
    if i >= n: return
    s = sig[: j - i]; mix[i:j, 0] += s * (1 - pan); mix[i:j, 1] += s * pan
bpm = 66; beat = 60 / bpm; bar = beat * 4
chords = [[62, 66, 69, 74], [59, 62, 66, 71], [55, 59, 62, 67], [57, 61, 64, 69]]  # D Bm G A
bass = [38, 35, 31, 33]
pattern = [0, 1, 2, 3, 2, 1, 2, 3]
b = 0; start = 0.0
while start < T:
    c = chords[b % 4]
    for k, p in enumerate(pattern):
        when = start + k * beat / 2
        vel = 0.16 if k else 0.22
        if b >= 2 and k in (3, 7): add(piano(hz(c[3] + 12), 2.5, 0.06), when, 0.65)
        add(piano(hz(c[p]), 3.0, vel), when, 0.35 + 0.1 * (k % 2))
    add(piano(hz(bass[b % 4]), bar + 1, 0.26), start, 0.5)
    # pad
    i = int(start * SR); j = min(n, int((start + bar + 1) * SR)); tt = np.arange(j - i) / SR
    env = np.minimum(1, tt / 1.2) * np.minimum(1, (bar + 1 - tt) / 1.0)
    pad = sum(np.sin(2 * np.pi * hz(m) * tt * (1 + 0.002 * d)) for m in c[:3] for d in (-1, 1)) * env * 0.022
    mix[i:j, 0] += pad; mix[i:j, 1] += pad
    b += 1; start += bar
# simple reverb: a few feedback delays
for d, g in [(0.031, .35), (0.047, .3), (0.071, .25), (0.113, .2), (0.173, .15)]:
    k = int(d * SR)
    for ch in (0, 1):
        x = mix[:, ch].copy(); y = np.zeros(n); y[k:] = x[:-k] * g; mix[:, ch] += y if ch == 0 else np.roll(y, 7)
fade = np.minimum(1, t / 3) * np.minimum(1, (T - t) / 4)
mix *= fade[:, None]; mix /= np.max(np.abs(mix)) * 1.15
sf.write(out, mix.astype(np.float32), SR)
print('music', T)
