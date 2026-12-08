#!/usr/bin/env bash
# Render one episode from a script, no Claude needed.
# Usage: ./make-episode.sh <hud|unseen|quiet|episode> <script.json> <out.mp4>
# Needs: ffmpeg, node + playwright (chromium), the Kokoro venv (see README "Setup").
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; KIND="$1"; SCRIPT="$(realpath "$2")"; OUT="$(realpath -m "$3")"
PY="${VOICE_PY:-$HOME/.local/share/media-engine-voice/bin/python}"
WORK="$(mktemp -d)"; cd "$WORK"
cp "$HERE/kettle.js" "$HERE/$KIND.html" "$HERE/scripts/timing.py" "$HERE/scripts/voice.py" "$HERE/scripts/piano.py" .
cp "$SCRIPT" script.json; mkdir -p voice
sed -i 's#f"voice2/{l#f"voice/{l#' timing.py
"$PY" -I voice.py script.json voice                       # 1. narration, one wav per line
"$PY" -I timing.py                                        # 2. word onsets -> timing.json
"$PY" -I - <<'PYEOF'                                      # 3. keyword flags, final title time, total length
import json
t=json.load(open('timing.json')); s=json.load(open('script.json'))
for L,S in zip(t['lines'],s['lines']):
    keys=[k.lower() for k in S.get('keys',[S.get('slam','')])]
    for w in L['words']: w['key']=w['w'].lower().strip('.,!?') in keys
t['progress']=round(t['lines'][-1]['end']+0.6,3); t['total']=round(t['progress']+3.2,3)
json.dump(t,open('timing.json','w'),indent=1)
PYEOF
"$PY" -I piano.py                                         # 4. piano bed
"$PY" -I - <<'PYEOF'                                      # 5. mix voice over piano, ~-14 LUFS
import json,subprocess
t=json.load(open('timing.json')); tot=t['total']; ins=['-i','piano.wav']; fl=[]
for i,l in enumerate(t['lines']):
    ins+=['-i',f"voice/{l['id']}.wav"]; ms=int(l['start']*1000); fl.append(f"[{i+1}:a]aresample=48000,adelay={ms}|{ms},apad[v{i}]")
n=len(t['lines'])
fc=';'.join(fl)+';'+''.join(f"[v{i}]" for i in range(n))+f"amix=inputs={n}:normalize=0:duration=longest,atrim=0:{tot},highpass=f=80,acompressor=threshold=0.1:ratio=3,asplit[va][vb];[0:a]aresample=48000,volume=0.55[pn];[pn][vb]sidechaincompress=threshold=0.04:ratio=3:release=400[pd];[va][pd]amix=inputs=2:normalize=0:duration=first,atrim=0:{tot},volume=12.6dB,alimiter=limit=0.79:level=0:attack=3:release=80[m]"
subprocess.run(['ffmpeg','-v','error','-y',*ins,'-filter_complex',fc,'-map','[m]','-ar','48000','mix.wav'],check=True)
PYEOF
# 6. frames (1080x1920, 30 fps)
cat > render.mjs <<'JS'
import { createRequire } from 'module'; import fs from 'fs';
const req = createRequire(import.meta.url); let pw; try { pw = req('playwright'); } catch { pw = req(process.env.NODE_PATH + '/playwright'); }
const [,, html] = process.argv; const timing = JSON.parse(fs.readFileSync('timing.json'));
const b = await pw.chromium.launch(); const p = await b.newPage({viewport:{width:1080,height:1920}});
await p.addInitScript(([t,s])=>{window.TIMING=t;window.STYLE=s}, [timing, process.env.STYLE||'colour']);
await p.goto('file://'+process.cwd()+'/'+html); await p.evaluate(()=>document.fonts.ready); fs.mkdirSync('frames',{recursive:true});
const N=Math.ceil(timing.total*30);
for(let i=0;i<N;i++){ await p.evaluate(t=>window.render(t), i/30); await p.screenshot({path:`frames/f${String(i).padStart(5,'0')}.jpg`, type:'jpeg', quality:92}); }
await b.close();
JS
NODE_PATH="${NODE_PATH:-$(npm root -g)}" node render.mjs "$KIND.html"
# 7. encode
ffmpeg -v error -y -framerate 30 -i frames/f%05d.jpg -i mix.wav -c:v libx264 -pix_fmt yuv420p -crf 18 -preset slow -c:a aac -b:a 192k -shortest -movflags +faststart "$OUT"
echo "done: $OUT  (work dir $WORK)"
