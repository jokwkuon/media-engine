"""Sample private source videos and build labeled comparisons for local review."""
import argparse
import json
import subprocess
from io import BytesIO
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

parser = argparse.ArgumentParser()
parser.add_argument("output", type=Path)
parser.add_argument("--root", type=Path, default=Path.cwd())
parser.add_argument("--v2", action="store_true")
parser.add_argument("--previous-v2", type=Path)
args = parser.parse_args()
output = args.output.resolve()
out = output / "comparisons"
out.mkdir(parents=True, exist_ok=True)
dash = args.root / "dashboard"
v1 = dash / "production-output/viral-reference-benchmark/delivery"
ref = dash / "production/references"
A = ref / "fitprotocol-pushups.mp4"
B = ref / "iron-light-vs-heavy.mp4"
C = ref / "iron-mind-muscle.mp4"
D = v1 / "dailygym-five-pushups-master.mp4"
G = v1 / "gymscience-training-load-revised.mp4"
font = ImageFont.truetype("/usr/share/fonts/truetype/lato/Lato-Bold.ttf", 17)
commands = []

def run(command):
    commands.append(command)
    return subprocess.check_output(command)

def capture(path, sec):
    buffer = run(["ffmpeg", "-v", "error", "-ss", str(sec), "-i", str(path), "-frames:v", "1",
                  "-vf", "scale=252:448", "-c:v", "mjpeg", "-f", "image2pipe", "-"])
    return Image.open(BytesIO(buffer)).convert("RGB")

def sheet(name, rows):
    width = max(map(len, rows))
    image = Image.new("RGB",(width*266+14,len(rows)*492+14), "#161815")
    draw = ImageDraw.Draw(image)
    for row_index,row in enumerate(rows):
        for col,(label,path,t) in enumerate(row):
            x,y = 14+266*col,14+492*row_index
            draw.text((x,y),f"{label} · {t:.2f}s",font=font,fill="#eeede2")
            image.paste(capture(path,t),(x,y+29))
    image.save(out/(name+".jpg"),quality=92)

if args.v2:
    dv2 = output/"dailygym-motion-test.mp4"
    gv2 = output/"gymscience-motion-test.mp4"
    if args.previous_v2:
        for lane,video,times in (("dailygym",dv2,(0.10,1.50,2.63)),("gymscience",gv2,(.87,1.47,2.85))):
            previous = args.previous_v2/video.name
            sheet(f"{lane}-v2-before-after",[[("Original V2",previous,t),("Revised V2",video,t)] for t in times])
    sheet("dailygym-v1-v2-reference",[[("Fit Protocol",A,a),("DailyGym V1",D,d),("V2 study",dv2,n)]
           for a,d,n in [(0.8,1.2,.25),(8.9,4.10,1.51),(12.7,13.20,3.40)]])
    sheet("gymscience-v1-v2-references",[[("IRON load",B,b),("IRON focus",C,c),("GymScience V1",G,g),("V2 study",gv2,n)]
           for b,c,g,n in [(1.2,1.1,1.0,.50),(7.0,4.3,6.8,1.49),(11.4,8.0,11.0,3.66)]])
else:
    sheet("references-samples",[
        [("Fit Protocol",A,t) for t in (.45,8.90,13.20,21.85)],
        [("IRON load",B,t) for t in (.4,4.60,10.70,12.5)],
        [("IRON focus",C,t) for t in (.45,4.30,6.50,9.0)]
    ])
    sheet("prior-output-samples",[
        [("DailyGym V1",D,t) for t in (1.2,7.60,13.20,25.7)],
        [("GymScience V1",G,t) for t in (.60,4.0,9.0,13.7)]
    ])
    for source in (A,B,C,D,G):
        run(["ffmpeg","-v","error","-i",str(source),"-map","0:v:0","-map","0:a:0","-f","null","-"])
        report = run(["ffprobe","-v","error","-show_entries","stream=codec_name,width,height,r_frame_rate,duration:format=duration","-of","json",str(source)])
        (out/f"{source.stem}-probe.json").write_bytes(report)
(out/("comparison-commands.json" if args.v2 else "reference-commands.json")).write_text(json.dumps(commands,indent=2)+"\n")
