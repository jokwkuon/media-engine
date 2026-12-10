"""Narration for the motivation template: whole-sentence Kokoro synthesis (never glued fragments), optional pitch
shift (ffmpeg rubberband, formant-preserving), then forced word timings from faster-whisper.

  <voice venv python> vo.py <spec.json> <out_dir> [--voice am_onyx] [--audition]
Writes out_dir/vo.wav, vo.json ({lines:[{text,start,end,words:[{w,start,end}]}]}), vo.srt.
--audition writes one short clip per candidate voice (first two lines) and stops.
Word timings: run align.py from the analysis venv (faster-whisper) afterwards; vo.json carries line timings already.
"""
import json, os, subprocess, sys
import numpy as np
import soundfile as sf
from kokoro_onnx import Kokoro

MODELS = os.path.expanduser('~/.local/share/media-engine-voice/models')
SR = 24000
CANDIDATES = ['am_onyx', 'am_fenrir', 'bm_george', 'am_michael']


def synth(k, text, voice, speed):
    audio, sr = k.create(text.replace('…', ',').replace('FitWithJim', 'Fit with Jim'), voice=voice, speed=speed, lang='en-us')
    assert sr == SR
    nz = np.where(np.abs(audio) > 0.01)[0]  # trim Kokoro's own lead/tail silence so gaps are ours
    return audio[max(0, nz[0] - 240): nz[-1] + 1200] if len(nz) else audio


def finish(raw, out, semitones):
    """Pitch-shift (keeping formants and tempo), gentle low shelf for weight, light room, -16 LUFS stem."""
    chain = []
    if semitones:
        chain.append(f'rubberband=pitch={2 ** (semitones / 12):.4f}:formant=preserved')
    chain += ['bass=g=3:f=110', 'aecho=0.8:0.5:40:0.12', 'loudnorm=I=-16:TP=-2:LRA=7']
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', raw, '-af', ','.join(chain), '-ar', '48000', out], check=True)


def main():
    spec_path, out = sys.argv[1], sys.argv[2]
    spec = json.load(open(spec_path))
    v = spec['voice']
    voice = sys.argv[sys.argv.index('--voice') + 1] if '--voice' in sys.argv else v['voice']
    os.makedirs(out, exist_ok=True)
    k = Kokoro(f'{MODELS}/kokoro-v1.0.onnx', f'{MODELS}/voices-v1.0.bin')
    if '--audition' in sys.argv:
        for c in CANDIDATES:
            parts = [synth(k, l['text'], c, v['speed']) for l in spec['lines'][:2]]
            gap = np.zeros(int(SR * v['gap']), dtype=np.float32)
            raw = f'{out}/audition-{c}.raw.wav'
            sf.write(raw, np.concatenate([parts[0], gap, parts[1]]), SR)
            for st in (0, v.get('pitch_semitones', 0)):
                finish(raw, f'{out}/audition-{c}{"-deep" if st else ""}.wav', st)
            os.remove(raw)
            print('audition', c)
        return
    t, chunks, lines = 0.0, [], []
    gap = np.zeros(int(SR * v['gap']), dtype=np.float32)
    for l in spec['lines']:
        a = synth(k, l['text'], voice, v['speed'])
        lines.append({'text': l['text'], 'start': round(t, 3), 'end': round(t + len(a) / SR, 3)})
        chunks += [a, gap]
        t += len(a) / SR + v['gap']
    raw = f'{out}/vo.raw.wav'
    sf.write(raw, np.concatenate(chunks), SR)
    finish(raw, f'{out}/vo.wav', v.get('pitch_semitones', 0))
    os.remove(raw)
    json.dump({'voice': voice, 'speed': v['speed'], 'pitch_semitones': v.get('pitch_semitones', 0), 'seconds': round(t, 3), 'lines': lines},
              open(f'{out}/vo.json', 'w'), indent=1)
    print(f'vo {voice} {t:.1f} s')


if __name__ == '__main__':
    main()
