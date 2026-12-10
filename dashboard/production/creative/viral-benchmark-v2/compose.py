"""Compose full-size style images and four-second local approval edits."""
import argparse
import json
import math
import subprocess
import wave
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

parser = argparse.ArgumentParser()
parser.add_argument("output", type=Path)
parser.add_argument("mode", choices=["style","motion"])
parser.add_argument("--plates", type=Path, required=True)
parser.add_argument("--lane", choices=["both","daily","science"], default="both")
parser.add_argument("--heavy-plates", type=Path)
args = parser.parse_args()
out = args.output.resolve()
plates = args.plates.resolve()
size = (1080,1920)
font_dir = Path("/usr/share/fonts/truetype/lato")
cream, amber, ink = "#fff1d9", "#ffd38a", "#283e32"
calls = []

def run(command):
    calls.append(command)
    subprocess.run(command, check=True)

def note(draw, xy, text, pt, color=cream, face="Bold", anchor="la"):
    font = ImageFont.truetype(str(font_dir/f"Lato-{face}.ttf"),pt)
    draw.text(xy,text,font=font,fill=color,anchor=anchor)

def leader(draw, points, fill, width=3):
    draw.line(points,fill=fill,width=width,joint="curve")
    x,y=points[-1]
    draw.ellipse((x-5,y-5,x+5,y+5),fill=fill)

def arrow(draw, a, b, color):
    draw.line((a,b),fill=color,width=5)
    angle=math.atan2(a[1]-b[1],a[0]-b[0])
    p=[(b[0]+23*math.cos(angle+d),b[1]+23*math.sin(angle+d)) for d in (-.5,.5)]
    draw.polygon([b,*p],fill=color)

def print_plate(src):
    src = src.convert("RGBA").crop((212,375,867,1539)).resize(size,Image.Resampling.LANCZOS)
    rgba=np.array(src)
    gray=cv2.cvtColor(rgba[:,:,:3],cv2.COLOR_RGB2GRAY)
    gray=cv2.GaussianBlur(gray,(5,5),0)
    alpha=rgba[:,:,3].astype(float)/255
    shades=np.array([[39,61,48],[77,105,85],[122,151,120],[184,198,158],[218,220,177]],dtype=float)
    step=np.digitize(gray,[85,128,165,193])
    paper=np.zeros_like(rgba[:,:,:3],dtype=float)+[239,231,199]
    subject=shades[step]
    y,x=np.indices(gray.shape)
    hatch=((x+y*1.35)%10 < 1.1)&(step<3)
    subject[hatch]*=.72
    edge=cv2.Canny((alpha*255).astype("uint8"),100,160)
    outline=cv2.dilate(edge,np.ones((3,3),np.uint8)).astype(float)/255
    photo=(paper*(1-alpha[:,:,None])+subject*alpha[:,:,None])
    photo=photo*(1-outline[:,:,None])+np.array([45,59,43])*outline[:,:,None]
    photo+=np.random.default_rng(72).normal(0,.95,gray.shape)[:,:,None]
    return Image.fromarray(np.clip(photo,0,255).astype("uint8"))

def style():
    results={}
    for shot in ("daily","sculpture","ink","science","load"):
        image=Image.open(plates/shot/"plate.png")
        image=print_plate(image) if shot=="ink" else image.convert("RGB")
        draw=ImageDraw.Draw(image)
        if shot=="daily":
            note(draw,(90,572),"Chest and hips travel together",51)
            arrow(draw,(421,1010),(454,1117),cream)
        elif shot=="sculpture":
            note(draw,(86,317),"Chest",58)
            leader(draw,[(88,406),(252,406),(414,926)],cream)
        elif shot=="ink":
            note(draw,(72,155),"Standard push-up",71,ink,"Heavy")
            arrow(draw,(265,610),(577,513),ink)
            arrow(draw,(577,513),(265,610),ink)
            note(draw,(419,316),"Around shoulder-width",40,ink,anchor="mt")
        elif shot=="science":
            note(draw,(91,211),"Heavier load",66)
        else:
            note(draw,(91,211),"Lighter load",66)
        image.save(out/f"{shot}-style.png")
        results[shot]=image
    width,height=324,576
    board=Image.new("RGB",(width*3+64,height+86),"#171a17")
    labels=[("Clay movement study","daily"),("Printed coaching plate","ink"),("Cast-metal training study","science")]
    for i,(label,shot) in enumerate(labels):
        x=16+i*(width+16)
        note(ImageDraw.Draw(board),(x,20),label,23)
        board.paste(results[shot].resize((width,height),Image.Resampling.LANCZOS),(x,56))
    board.save(out/"three-directions.jpg",quality=94)

def music(path, lane):
    sr=48000
    t=np.arange(4*sr)/sr
    serial=np.random.default_rng(3407)
    stereo=np.zeros((t.size,2))
    endfade=np.minimum(1,t/.1)*np.minimum(1,(4-t)/.22)
    bed=.022*(np.sin(2*np.pi*65.406*t)+.30*np.sin(2*np.pi*98.0*t))
    stereo+=bed[:,None]*np.array([.78,.90])[None,:]
    for i,stamp in enumerate((.07,.69,1.46,2.17,2.62,3.37) if lane=="science" else (.12,1.49,2.61,3.49)):
        sample=t-stamp
        pos=np.maximum(0,sample)
        drift=np.where(sample>=0,np.exp(-pos*13)*np.minimum(1,pos/.009),0)
        impulse=(.13*np.sin(2*np.pi*(52*pos+2.3*np.log1p(pos*33)))+.035*serial.normal(size=len(t)))*drift
        stereo+=impulse[:,None]*np.array([.68+.10*(i%2),.80-.10*(i%2)])[None,:]
    stereo*=endfade[:,None]
    with wave.open(str(path),"wb") as handle:
        handle.setparams((2,2,sr,0,"NONE","not compressed"))
        handle.writeframes(np.int16(np.clip(stereo,-1,1)*32767).tobytes())

def load_comparison(frame):
    top, bottom = (255, 1510) if frame < 75 else (270, 1750)
    panel_height = size[1]//2
    panel_width = round(size[0]*panel_height/(bottom-top))
    crop = (0, top, size[0], bottom)
    canvas = Image.new("RGB",size,"#1c2623")
    sources = ((plates/"load", "Lighter load"), (args.heavy_plates, "Heavier load"))
    for index,(folder,label) in enumerate(sources):
        with Image.open(folder/f"frame-{frame:04d}.png") as source:
            panel = source.convert("RGB").resize(size,Image.Resampling.LANCZOS).crop(crop)
        panel = panel.resize((panel_width,panel_height),Image.Resampling.LANCZOS)
        y = index*panel_height
        canvas.paste(panel,((size[0]-panel_width)//2,y))
        note(ImageDraw.Draw(canvas),(62,y+73),label,54,cream if index==0 else amber)
    return canvas

def motion(lane, name):
    paired = lane == "science" and args.heavy_plates is not None
    frames = args.heavy_plates if paired else plates/lane
    anim=out/"edit"/lane
    anim.mkdir(parents=True,exist_ok=True)
    geometry=json.loads((frames/"geometry.json").read_text())
    critical={r["frame"]:r for r in geometry["critical_samples"]}
    for frame in range(1,121):
        if paired:
            img = load_comparison(frame)
        else:
            with Image.open(frames/f"frame-{frame:04d}.png") as source:
                img = source.convert("RGB").resize(size,Image.Resampling.LANCZOS)
        draw=ImageDraw.Draw(img)
        if lane=="daily":
            if frame<79:
                note(draw,(86,535),"Lower as one unit",66)
                if 24<frame<47:
                    arrow(draw,(493,972),(521,1132),cream)
            else:
                note(draw,(78,395),"Bend at the elbows",62)
                note(draw,(79,489),"Keep the palms planted",38)
        elif not paired:
            if frame<75:
                note(draw,(81,260),"A heavier curl",70)
            else:
                note(draw,(1000,216),"Bend the elbow",57,anchor="ra")
                note(draw,(1000,290),"Keep the upper arm steady",36,anchor="ra")
                if 95<=frame<=102:
                    target=critical[104]["upperarm_l_screen"]
                    x=int(target[0]*1080)
                    y=int(target[1]*1920)+50
                    leader(draw,[(923,364),(842,364),(x,y)],amber)
        img.save(anim/f"frame-{frame:04d}.jpg",quality=94,subsampling=0)
    audio=anim/"original-guide.wav"
    music(audio,lane)
    video=out/(name+"-motion-test.mp4")
    run(["ffmpeg","-v","error","-y","-framerate","30","-i",str(anim/"frame-%04d.jpg"),"-i",str(audio),
         "-c:v","libx264","-preset","fast","-crf","17","-pix_fmt","yuv420p","-c:a","aac","-b:a","192k",
         "-af","loudnorm=I=-19:TP=-2:LRA=7","-ar","48000","-movflags","+faststart","-frames:v","120","-shortest",str(video)])
    run(["ffmpeg","-v","error","-xerror","-i",str(video),"-map","0:v:0","-map","0:a:0","-f","null","-"])
    probe=["ffprobe","-v","error","-count_frames","-show_streams","-show_format","-of","json",str(video)]
    calls.append(probe)
    data=json.loads(subprocess.check_output(probe))
    assert data["streams"][0]["nb_read_frames"]=="120"
    assert data["streams"][0]["width"]==1080 and data["streams"][0]["height"]==1920
    assert float(data["format"]["duration"])==4.0
    (out/(name+"-probe.json")).write_text(json.dumps(data,indent=2)+"\n")
    cut = 79 if lane == "daily" else 75
    second_turn = 106 if lane == "daily" else 85
    for label, selected in (("turnaround",range(43,51)),("camera-cut",range(cut-4,cut+4)),
                            ("second-turnaround",range(second_turn-4,second_turn+4))):
        grid=Image.new("RGB",(4*213+10,2*392+12),"#1b211e")
        for i,frame in enumerate(selected):
            x,y=10+(i%4)*213,8+(i//4)*392
            note(ImageDraw.Draw(grid),(x,y),f"{(frame-1)/30:.3f} s",17)
            with Image.open(anim/f"frame-{frame:04d}.jpg") as image:
                grid.paste(image.resize((203,361),Image.Resampling.LANCZOS),(x,y+24))
        grid.save(out/(name+"-"+label+".jpg"),quality=94)

if args.mode=="style":
    style()
else:
    if args.lane in {"both","daily"}:
        motion("daily","dailygym")
    if args.lane in {"both","science"}:
        motion("science","gymscience")
log_name = args.mode + ("-"+args.lane if args.lane!="both" else "") + "-commands.json"
(out/log_name).write_text(json.dumps(calls,indent=2)+"\n")
