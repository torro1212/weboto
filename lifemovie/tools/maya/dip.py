# Short fade-through-dark at given cut frames, without frozen frames and without changing length:
# the outgoing shot keeps playing while it fades down, the incoming one fades up already moving.
# Usage: python dip.py <in.mp4> <out.mp4> <edit.json>   (edit.json "dissolves": {"cuts": [[frame, length], ...]})
import sys, json, subprocess, numpy as np
src, dst, ed = sys.argv[1:4]
cuts = json.load(open(ed, encoding='utf-8'))['dissolves']['cuts']
W, H = 1920, 1080; FS = W * H * 3 // 2; Y = W * H
gain = {}
for c, L in cuts:
    h = int(L) // 2
    for i in range(h):
        x = (i + 0.5) / h; w = x * x * (3 - 2 * x)  # 0 at the cut, 1 away from it
        gain[int(c) - 1 - i] = min(gain.get(int(c) - 1 - i, 1), 0.12 + 0.88 * w)
        gain[int(c) + i] = min(gain.get(int(c) + i, 1), 0.12 + 0.88 * w)
dec = subprocess.Popen(['ffmpeg', '-v', 'error', '-i', src, '-f', 'rawvideo', '-pix_fmt', 'yuv420p', '-'], stdout=subprocess.PIPE, bufsize=FS * 4)
enc = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'yuv420p', '-s', f'{W}x{H}', '-r', '24', '-i', '-',
                        '-c:v', 'libx264', '-crf', '12', '-preset', 'fast', '-pix_fmt', 'yuv420p', dst], stdin=subprocess.PIPE)
t = 0
while True:
    b = dec.stdout.read(FS)
    if len(b) < FS: break
    g = gain.get(t)
    if g is not None and g < 0.999:
        a = np.frombuffer(b, np.uint8).astype(np.float32)
        a[:Y] = 16 + (a[:Y] - 16) * g            # luma toward black
        a[Y:] = 128 + (a[Y:] - 128) * g          # chroma toward neutral
        b = np.clip(a + 0.5, 0, 255).astype(np.uint8).tobytes()
    enc.stdin.write(b); t += 1
enc.stdin.close(); enc.wait(); dec.wait()
