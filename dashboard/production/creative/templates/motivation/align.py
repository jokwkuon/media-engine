"""Forced word timings for vo.wav: faster-whisper word timestamps mapped onto the exact script words (difflib), so
captions always show the script, never a mis-hearing. Also reports intelligibility (word match rate) and writes vo.srt.

  <analysis venv python> align.py <out_dir>        (reads out_dir/vo.wav + vo.json, rewrites vo.json, writes vo.srt)
"""
import difflib, json, re, subprocess, sys
import numpy as np
from faster_whisper import WhisperModel

out = sys.argv[1]
meta = json.load(open(f'{out}/vo.json'))
model = WhisperModel('small.en', device='cpu', compute_type='int8')
# decode with ffmpeg (16 kHz mono float): the installed PyAV is incompatible with faster-whisper's own decoder
pcm = np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', f'{out}/vo.wav', '-f', 'f32le', '-ac', '1', '-ar', '16000', '-'],
                                   capture_output=True, check=True).stdout, np.float32)
segs, _ = model.transcribe(pcm, word_timestamps=True, language='en', beam_size=5, vad_filter=False)
heard = [w for s in segs for w in s.words]
norm = lambda s: re.sub(r"[^a-z0-9']", '', s.lower().replace('’', "'"))
script = [(li, w) for li, l in enumerate(meta['lines']) for w in l['text'].replace('…', ' ').split()]
sm = difflib.SequenceMatcher(a=[norm(w) for _, w in script], b=[norm(h.word) for h in heard], autojunk=False)
times = [None] * len(script)
exact = sum(a1 - a0 for tag, a0, a1, b0, b1 in sm.get_opcodes() if tag == 'equal')
for tag, a0, a1, b0, b1 in sm.get_opcodes():
    if tag in ('equal', 'replace') and a1 - a0 == b1 - b0:
        for i in range(a1 - a0):
            times[a0 + i] = (heard[b0 + i].start, heard[b0 + i].end)
matched = exact  # exact word matches only; same-length swaps get timings but don't count as heard
# fill gaps by spreading unmatched words evenly between known neighbours (within the line's own span)
for li, l in enumerate(meta['lines']):
    idx = [i for i, (x, _) in enumerate(script) if x == li]
    for j, i in enumerate(idx):
        if times[i] is None:
            prev = next((times[k][1] for k in reversed(idx[:j]) if times[k]), l['start'])
            nxt = next((times[k][0] for k in idx[j + 1:] if times[k]), l['end'])
            run = [k for k in idx[j:] if times[k] is None]
            n = next((c for c, k in enumerate(run) if k != idx[j] + c), len(run)) or 1
            step = max(0.05, (nxt - prev) / n)
            times[i] = (prev, prev + step)
    l['words'] = [{'w': script[i][1], 'start': round(times[i][0], 3), 'end': round(times[i][1], 3)} for i in idx]
    l['start'], l['end'] = l['words'][0]['start'], l['words'][-1]['end']
meta['alignment'] = {'model': 'faster-whisper small.en', 'matched_words': matched, 'script_words': len(script),
                     'match_rate': round(matched / len(script), 3), 'heard': ' '.join(h.word.strip() for h in heard)}
json.dump(meta, open(f'{out}/vo.json', 'w'), indent=1)
ts = lambda s: f'{int(s // 3600):02d}:{int(s % 3600 // 60):02d}:{int(s % 60):02d},{int(round(s % 1 * 1000)) % 1000:03d}'
with open(f'{out}/vo.srt', 'w') as f:
    for n, l in enumerate(meta['lines'], 1):
        f.write(f"{n}\n{ts(l['start'])} --> {ts(l['end'])}\n{l['text']}\n\n")
print(f"{out}: match {matched}/{len(script)} = {meta['alignment']['match_rate']}")
