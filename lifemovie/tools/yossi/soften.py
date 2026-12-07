# Soft cross-dissolves at given cut frames without changing length or timing.
# Around a cut c with length L: frames [c-L/2, c+L/2) blend the outgoing shot (held on its last frame
# once it ends) with the incoming shot (held on its first frame before it starts), smoothstep weight.
# Usage: python soften.py <in.mp4> <out.mp4> <edit.json>
import sys, json, subprocess, numpy as np
src, dst, ed = sys.argv[1:4]
D = json.load(open(ed, encoding='utf-8'))['dissolves']
W, H = 1920, 1080; FS = W * H * 3 // 2
cuts = sorted((int(c), int(L)) for c, L in D['cuts'])
win = {}  # frame -> (cut, half)
for c, L in cuts:
    h = L // 2
    for t in range(c - h, c + h): win[t] = (c, h)
dec = subprocess.Popen(['ffmpeg', '-v', 'error', '-i', src, '-f', 'rawvideo', '-pix_fmt', 'yuv420p', '-'], stdout=subprocess.PIPE, bufsize=FS * 4)
enc = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'yuv420p', '-s', f'{W}x{H}', '-r', '24', '-i', '-',
                        '-c:v', 'libx264', '-crf', '12', '-preset', 'fast', '-pix_fmt', 'yuv420p', dst], stdin=subprocess.PIPE)
buf = {}; n_read = 0; eof = False
def get(i):
    global n_read, eof
    while i >= n_read and not eof:
        b = dec.stdout.read(FS)
        if len(b) < FS: eof = True; break
        buf[n_read] = b; n_read += 1
    return buf.get(i)
t = 0; done = 0
while True:
    f = get(t)
    if f is None: break
    if t in win:
        c, h = win[t]
        A = get(min(t, c - 1)); B = get(max(t, c))
        x = (t - (c - h) + 0.5) / (2 * h); w = x * x * (3 - 2 * x)
        out = (np.frombuffer(A, np.uint8) * (1 - w) + np.frombuffer(B, np.uint8) * w + 0.5).astype(np.uint8).tobytes()
        done += 1
    else:
        out = f
    enc.stdin.write(out)
    for k in [k for k in buf if k < t - 40]: del buf[k]
    t += 1
enc.stdin.close(); enc.wait(); dec.wait()
print('frames', t, 'blended', done, 'cuts', len(cuts))
