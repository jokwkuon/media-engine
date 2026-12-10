import json,sys,numpy as np,soundfile as sf,os
from kokoro_onnx import Kokoro
m=os.path.expanduser("~/.local/share/media-engine-voice/models")
k=Kokoro(m+"/kokoro-v1.0.onnx",m+"/voices-v1.0.bin")
spec=json.load(open(sys.argv[1]));out=sys.argv[2]
for v in []:
    s,sr=k.create("Isn't it strange how you can't see yourself getting stronger.",voice=v,speed=0.88,lang="en-us")
    sf.write(f"{out}/try_{v}.wav",s,sr)
for l in spec["lines"]:
    s,sr=k.create(l["text"],voice=spec["voice"],speed=spec["speed"],lang="en-us")
    s=np.asarray(s,dtype=np.float32); idx=np.where(np.abs(s)>10**(-50/20))[0]
    s=s[max(0,idx[0]-int(.03*sr)):idx[-1]+int(.03*sr)]
    sf.write(f"{out}/{l['id']}.wav",s,sr); print(l['id'],round(len(s)/sr,2))
