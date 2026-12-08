import json,re,numpy as np,soundfile as sf,sys
spec=json.load(open('script.json'))
def syl(w):
    w=re.sub(r"[^a-z]","",w.lower()); n=len(re.findall(r"[aeiouy]+",w))
    if w.endswith("e") and n>1 and not w.endswith("le"): n-=1
    return max(1,n)
gaps={"l2":0.8,"l6":0.9,"l7":1.6}
t=0.25; out=[]; audio=[]
for l in spec["lines"]:
    x,sr=sf.read(f"voice2/{l['id']}.wav"); d=len(x)/sr
    env=np.convolve(np.abs(x),np.ones(int(.02*sr))/int(.02*sr),'same')[::int(.01*sr)]
    words=l["text"].split(); wts=np.array([syl(w)+0.35+(0.25 if re.search(r"[.,]$",w) else 0) for w in words])
    cum=np.concatenate([[0],np.cumsum(wts)])/wts.sum()*d
    on=[0.0]
    for b in cum[1:-1]:
        i=int(b*100); lo,hi=max(1,i-12),min(len(env)-1,i+12)
        j=lo+int(np.argmin(env[lo:hi])); on.append(j/100+0.02)
    ws=[{"w":w,"t":round(t+o,3),"slam":re.sub(r"\W","",w.lower())==l["slam"]} for w,o in zip(words,on)]
    out.append({"id":l["id"],"start":round(t,3),"end":round(t+d,3),"words":ws}); audio.append((l["id"],t))
    t+=d+gaps.get(l["id"],0.55)
json.dump({"lines":out,"progress":round(t-0.2,3),"end":round(t+1.6,3),"total":round(t+1.6+2.8,3)},open('timing.json','w'),indent=1)
print(t, [(o['id'],o['start']) for o in out])
