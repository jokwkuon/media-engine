import numpy as np, soundfile as sf, json
sr=48000; t=json.load(open('timing.json')); tot=t['total']
n=int(sr*tot); out=np.zeros(n)
def note(f,start,dur,vel):
    i=int(start*sr); L=int(dur*sr); tt=np.arange(L)/sr
    if i>=n: return
    w=sum((0.6**k)*np.sin(2*np.pi*f*(k+1)*tt)*np.exp(-tt*(1.2+k*0.8)) for k in range(5))
    w*=np.minimum(1,tt/0.008)*vel
    e=min(n,i+L); out[i:e]+=w[:e-i]
mid=lambda m:440*2**((m-69)/12)
prog=[[57,60,64],[53,57,60],[48,52,55],[55,59,62]]  # Am F C G
beat=60/68; bar=4*beat; s=0.0; k=0
while s<tot-2:
    ch=prog[k%4]
    note(mid(ch[0]-12),s,bar*1.2,0.35)
    for j,b in enumerate([0,1,2,3]):
        m=ch[[0,1,2,1][j]]+12
        note(mid(m),s+b*beat,beat*2.5,0.16 if j else 0.2)
    s+=bar; k+=1
# swell on final slam
note(mid(45),t['progress'],3,0.5); note(mid(57),t['progress'],3,0.25); note(mid(64),t['progress'],3,0.2)
# simple reverb: feedback delays
rv=out.copy()
for d,g in [(0.031,.5),(0.047,.4),(0.071,.3),(0.113,.25),(0.173,.2)]:
    D=int(d*sr); rv[D:]+=out[:-D]*g
rv=rv/np.max(np.abs(rv))*0.5
fade=np.ones(n); fo=int(1.2*sr); fade[-fo:]=np.linspace(1,0,fo); rv*=fade
sf.write('piano.wav',rv.astype(np.float32),sr)
