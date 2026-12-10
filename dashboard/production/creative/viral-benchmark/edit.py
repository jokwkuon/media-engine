"""Build portrait typography, original music and the two FFmpeg edits."""
import json
from pathlib import Path
import subprocess
import sys
import wave

import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
MANIFEST = json.loads((ROOT/'source/manifest.json').read_text())
OUT = ROOT/'delivery'
WORK = ROOT/'edit'
OUT.mkdir(exist_ok=True)
WORK.mkdir(exist_ok=True)
SIZE = tuple(MANIFEST['size'])
WHITE = (242,247,248,255)
MUTED = (188,205,211,255)
MINT = (145,241,194,255)
AMBER = (255,187,111,255)
BLACK = (12,22,28,255)
FONTS = Path('/usr/share/fonts/truetype/lato')

def typography(draw, at, label, size, color=WHITE, face='Heavy', anchor='la'):
    font = ImageFont.truetype(str(FONTS/f'Lato-{face}.ttf'), size)
    draw.text(at, label, font=font, fill=color, anchor=anchor, spacing=-7)

def daily_overlay(item, index, hook=False, direction=0):
    overlay = Image.new('RGBA', SIZE)
    d = ImageDraw.Draw(overlay)
    accent = (MINT, (160,212,255,255), AMBER)[direction]
    d.rectangle((86,233,994,237), fill=accent)
    typography(d,(89,169),'DailyGym',43)
    typography(d,(991,180),f'{index+1} / 5',31,accent,anchor='ra')
    title = '5 WAYS TO\nPUSH UP' if hook else item['name'].upper()
    typography(d,(82,281),title,104 if hook else 87)
    d.rounded_rectangle((86,1398,994,1600), radius=22, fill=(12,23,27,239))
    d.rectangle((111,1430,118,1556),fill=accent)
    typography(d,(146,1471),item['cue'],44,WHITE,face='Bold')
    return overlay

def science_overlay(phase, direction=0):
    overlay = Image.new('RGBA',SIZE,BLACK)
    overlay.paste((0,0,0,0),(0,576,1080,1354))
    d = ImageDraw.Draw(overlay)
    accent = (MINT, (160,212,255,255), WHITE)[direction]
    d.rectangle((85,230,995,234),fill=(77,101,111,255))
    typography(d,(86,168),'GymScience',41)
    typography(d,(83,278),phase['heading'],88)
    typography(d,(92,493),'LIGHTER LOAD',43,accent)
    typography(d,(620,493),'HEAVIER LOAD',43,AMBER)
    d.rectangle((538,576,541,1353),fill=(92,109,117,255))
    d.rectangle((86,1388,994,1392),fill=(77,101,111,255))
    caption = phase['caption'].replace('improve 1-rep max more.', 'improve 1-rep max more.\n').strip()
    if caption.startswith('Especially'):
        caption = 'Especially when sets finish\nclose to failure.'
    if caption.startswith('Heavier'):
        caption = 'Heavier loads tend to improve\n1-rep max more.'
    typography(d,(88,1451),caption,53,MUTED,face='Bold')
    return overlay

def build_previews():
    for i in range(3):
        practice = ROOT/'candidate-stage'
        a = Image.open(practice/f'standard-{i}'/'style.png').convert('RGBA').resize(SIZE,Image.Resampling.LANCZOS)
        b, heavy = [Image.open(ROOT/'final-scenes'/f'{load}-{i}'/'style.png').convert('RGBA')
                    .resize(SIZE,Image.Resampling.LANCZOS) for load in ('light','heavy')]
        a.alpha_composite(daily_overlay(MANIFEST['dailygym'][0],0,True,i))
        a.resize((360,640),Image.Resampling.LANCZOS).convert('RGB').save(WORK/f'dailygym-direction-{i+1}.jpg',quality=94)
        split = Image.new('RGBA',SIZE,BLACK)
        crop = b.crop((100,278,880,1402)).resize((540,778),Image.Resampling.LANCZOS)
        split.paste(crop,(0,576))
        split.paste(heavy.crop((100,278,880,1402)).resize((540,778),Image.Resampling.LANCZOS),(540,576))
        split.alpha_composite(science_overlay(MANIFEST['gymscience']['phases'][0],i))
        split.resize((360,640),Image.Resampling.LANCZOS).convert('RGB').save(WORK/f'gymscience-direction-{i+1}.jpg',quality=94)

def run(args):
    subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-n','-filter_complex_threads','3',*map(str,args)],check=True)

def source_video(shot, mode):
    src = WORK/f'{mode}-{shot}.mp4'
    if not src.exists():
        input_folder = ROOT/f'render/{mode}/{shot}'
        files = sorted(input_folder.glob('[0-9][0-9][0-9][0-9].png'))
        expected = 26 if mode == 'motion' else 78
        if len(files) != expected:
            raise RuntimeError(f'{shot}: expected {expected} frames, found {len(files)}')
        run(['-framerate',10 if mode=='motion' else 30,'-pattern_type','glob','-i',input_folder/'*.png',
             '-vf','fps=30,scale=1080:1920:flags=lanczos','-an','-c:v','libx264','-crf','15',
             '-threads','4','-preset','fast','-pix_fmt','yuv420p',src])
    return src

def music(path, length, changes, bpm):
    rate = 48000
    tracks = np.zeros((int(rate*length),2),dtype=np.float32)
    random = np.random.default_rng(371)
    beat = 60/bpm
    def lay(when, mono, pan=0):
        start = round(when*rate)
        cue = mono[:len(tracks)-start]
        tracks[start:start+len(cue),0] += cue*np.sqrt(0.5-pan/2)
        tracks[start:start+len(cue),1] += cue*np.sqrt(0.5+pan/2)
    for i, when in enumerate(np.arange(0,length,beat/2)):
        t = np.arange(int(rate*.24))/rate
        if i%4==0:
            kick = np.sin(2*np.pi*(47*t+52*.035*(1-np.exp(-t/.035))))*np.exp(-17*t)
            lay(when,kick*.23)
        if i%4==2:
            noise = random.normal(0,1,len(t))
            lay(when,np.diff(noise,prepend=0)*np.exp(-27*t)*.023,.13)
        if i%2:
            noise = random.normal(0,1,len(t))
            lay(when,np.diff(noise,prepend=0)*np.exp(-59*t)*.012,-.3)
        t = np.arange(int(rate*.53))/rate
        midi = [45,52,57,55,48,55,60,57,43,50,55,52,40,47,52,55][i%16]
        freq = 440*2**((midi-69)/12)
        note = (np.sin(2*np.pi*freq*t)+.24*np.sin(4*np.pi*freq*t))*np.exp(-6*t)*np.minimum(1,t*140)
        lay(when,note*(.15 if i%2==0 else .07),(-1)**i*.2)
    for when in changes:
        t = np.arange(int(rate*.3))/rate
        lay(when,.056*np.sin(2*np.pi*987.8*t)*np.exp(-17*t)*np.minimum(1,t*250))
    tracks *= np.minimum(1,np.arange(len(tracks))[::-1]/(rate*.18))[:,None]
    samples = (np.clip(tracks,-.98,.98)*32767).astype('<i2')
    with wave.open(str(path),'wb') as file:
        file.setparams((2,2,rate,0,'NONE',''))
        file.writeframes(samples.tobytes())

def mux(parts, name, duration, changes, bpm):
    playlist = WORK/f'{name}.ffconcat'
    playlist.write_text('ffconcat version 1.0\n'+''.join(f"file '{p.name}'\n" for p in parts))
    bed = WORK/f'{name}.wav'
    music(bed,duration,changes,bpm)
    run(['-safe',0,'-f','concat','-i',playlist,'-i',bed,'-map','0:v:0','-map','1:a:0',
         '-c:v','copy','-af','loudnorm=I=-16:TP=-1.5:LRA=9','-ar','48000','-c:a','aac',
         '-b:a','192k','-movflags','+faststart','-t',duration,OUT/f'{name}.mp4'])

def daily(mode):
    parts = []
    for index,item in enumerate(MANIFEST['dailygym']):
        src = source_video(item['scene'],mode)
        overlays = [daily_overlay(item,index,index==0),daily_overlay(item,index)]
        for j, overlay in enumerate(overlays):
            overlay.save(WORK/f'daily-{index}-{j}.png')
        graph = (
            "[0:v]setpts=PTS*1.1154[v];[v][1:v]overlay=enable='lt(t,1.8)'[base];"
            "[base][2:v]overlay=enable='gte(t,1.8)'"
            if index == 0 else "[0:v]setpts=PTS*1.1154[v];[v][2:v]overlay"
        )
        part = WORK/f'{mode}-daily-edit-{index}.mp4'
        if not part.exists():
            run(['-stream_loop','-1','-i',src,'-i',WORK/f'daily-{index}-0.png',
                 '-i',WORK/f'daily-{index}-1.png','-filter_complex',graph,'-an','-c:v','libx264',
                 '-threads','4','-preset','fast','-crf','17','-r','30','-frames:v',item['frames'],
                 '-pix_fmt','yuv420p',part])
        parts.append(part)
    mux(parts,f'dailygym-five-pushups-{mode}',29,[0,5.8,11.6,17.4,23.2],103)

def science(mode):
    items = MANIFEST['gymscience']
    clean = [source_video(x,mode) for x in items['scenes']]
    inputs = ['-stream_loop','-1','-i',clean[0],'-stream_loop','-1','-i',clean[1]]
    graph = (
        '[0:v]setpts=0.73*PTS,fps=30,crop=780:1124:100:278,scale=540:778[left];'
        '[1:v]setpts=1.23*PTS,fps=30,crop=780:1124:100:278,scale=540:778[right];'
        '[left][right]hstack,pad=1080:1920:0:576[stage];'
    )
    current = 0
    for index, item in enumerate(items['phases']):
        path = WORK/f'science-{index}.png'
        science_overlay(item).save(path)
        inputs.extend(['-i',path])
        a = 'stage' if index==0 else f'phase{index-1}'
        end = current+item['frames']
        label = f'[phase{index}]' if index < len(items['phases'])-1 else ''
        graph += f"[{a}][{index+2}:v]overlay=enable='gte(n,{current})*lt(n,{end})'{label}"
        graph += ';' if label else ''
        current = end
    dest = WORK/f'{mode}-science-edit.mp4'
    if not dest.exists():
        run([*inputs,'-filter_complex',graph,'-an','-c:v','libx264','-threads','4','-preset',
             'fast','-crf','17','-r','30','-frames:v','480','-pix_fmt','yuv420p', dest])
    mux([dest],f'gymscience-training-load-{mode}',16,[0,2.8,7,12],112)

if __name__ == '__main__':
    arg = sys.argv[1]
    if arg == 'previews':
        build_previews()
    else:
        lane = sys.argv[2] if len(sys.argv) > 2 else 'both'
        if lane in ('daily', 'both'):
            daily(arg)
        if lane in ('science', 'both'):
            science(arg)
