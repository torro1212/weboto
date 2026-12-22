# Fits the narration (narration.json, whisper phrase times) to the source film's shots.
# Each shot is slowed (motion-interpolated, capped per shot) and, if still short, held, so its lines land on it.
# Usage: python plan.py <tempo> <maxSlow> <overlap> narration.json edit.json
import json,sys
T=float(sys.argv[1]); SMAX=float(sys.argv[2]); OV=float(sys.argv[3])
segs=[0,3.417,8.875,10.875,15.375,21.5,26,29.417,38.542,43.958,47,53.33,62,69.083,78.62,84.833,90.542,92.542,98.33,110.5,116.333,123.0,128.833,134.25,136.625,140.25,143.625,150.38,158.083,160.083,167.5,173.333,180]
asg=[[2.28,5.76],[7.28,11.64],[13.42],[18.7,20.12,23.8,28.44],[31.5,33.24],[34.18],[41.5],[43.26],[47.74,50.96],[54.38,57.54],[59.9],[65.54,69.64,71.1],[79.38,85.4,88.8],[92.2,96.02],[98.46,100.74],[105.18,107.38,110.24],[112.78],[117.8,122.0,126.72],[129.16,130.68,133.66],[138.76,141.2,144.2],[148.6,149.66,154.04],[160,161.14,163.06,167.54],[169.32,171.52],[179.06],[182.8,185.28,188.06,191.96],[193.18,198.24,199.78],[206.54,208.56,209.98,211.58],[214.88,217.62,218.58,219.52,224.66],[226.6],[231.82,233.36],[239.58,240.32,242.96,245.66],[249.52,251.96,256.6]]
SM={2:2.6,3:2.8,9:2.2,24:2.8,25:2.8,28:2.6,17:2.0}
W=json.load(open(sys.argv[4])); ph={round(s[0],2):[s[1],s[2],s[3]] for s in W}  # key = whisper start; value = refined [onset, offset, text]
O=0; tn=1.2; out=[]; frz=0; prev_end=None
for k in range(len(segs)-1):
    L=segs[k+1]-segs[k]; P=[ph[x] for x in asg[k]]
    t=max(tn, O+0.3); nar=[]
    for i,p in enumerate(P):
        if i: t+=min(max((p[0]-P[i-1][1])/T,0.3),0.8)
        d=(p[1]-p[0])/T; nar.append([p[0],p[1],round(t,3),p[2].strip()]); t+=d
    last=k==len(segs)-2
    D=max(L, t+(1.2 if last else 0.35-OV)-O)
    s=D/L; slow=min(s,SM.get(k,SMAX)); hold=D-L*slow; frz+=hold
    out.append(dict(k=k,vs=segs[k],ve=segs[k+1],at=round(O,3),D=round(D,3),slow=round(slow,4),hold=round(hold,3),nar=nar))
    print(f"{k:2d} L{L:5.2f} D{D:5.1f} slow{slow:4.2f} hold{hold:4.1f} spill{max(0,t-O-D):4.1f}")
    O+=D; tn=t+0.45
print('total',round(O,2),'freeze',round(frz,1))
CUTS=[3.417,7.208,8.875,10.875,15.375,19.083,21.5,26,29.417,35.542,38.542,43.958,47,49.375,56.208,59.542,62,65.5,69.083,75.417,84.833,90.542,92.542,95.75,101.542,105.167,110.5,116.333,119.75,128.833,134.25,136.625,140.25,143.625,154.5,158.083,160.083,173.333]
cf=[]
for c in CUTS:
    g=next(g for g in out if g['vs']<=c<g['ve'])
    cf.append([round((g['at']+(c-g['vs'])*g['slow'])*24),14])
json.dump(dict(tempo=T,total=round(O,3),segments=out,dissolves=dict(cuts=cf)),open(sys.argv[5],'w'),ensure_ascii=False,indent=0)
