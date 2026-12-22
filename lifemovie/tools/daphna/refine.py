# Refines whisper phrase bounds to the real speech onset/offset using the audio level (20 ms frames).
# Usage: python refine.py <narration audio> narration.json > narration.json
import sys, json, subprocess, numpy as np
a = np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', sys.argv[1], '-ac', '1', '-ar', '16000', '-f', 'f32le', '-'], capture_output=True).stdout, np.float32)
hop = 320; n = len(a) // hop
db = 20 * np.log10(np.sqrt((a[: n * hop].reshape(n, hop) ** 2).mean(1)) + 1e-9)
th = np.percentile(db, 20) + 12            # speech threshold above the noise floor
sp = db > th
P = json.load(open(sys.argv[2]))
out = []
fr = lambda t: int(round(t * 50))
for k, (s, e, tx) in enumerate(P):
    lo = fr(out[-1][1]) + 2 if out else 0
    hi = fr(P[k + 1][0]) if k + 1 < len(P) else n - 1
    # onset: first speech frame from s-0.5, but not before previous end
    i = max(lo, fr(s - 0.5))
    while i < fr(s + 0.5) and not sp[i: i + 3].all(): i += 1
    # offset: last speech frame before e+0.6 (and before next phrase)
    j = min(hi - 2, fr(e + 0.6))
    while j > i + 10 and not sp[j - 3: j].all(): j -= 1
    out.append([round(i / 50, 2), round(j / 50, 2), tx])
print(json.dumps(out, ensure_ascii=False, indent=0))
