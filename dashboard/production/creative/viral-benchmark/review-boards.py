"""Create mobile proof boards from actual Blender frames and the edit overlays."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
from edit import BLACK, WHITE, MANIFEST, SIZE, science_overlay, daily_overlay

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT/'qa'
DEST.mkdir(exist_ok=True)
font = ImageFont.truetype('/usr/share/fonts/truetype/lato/Lato-Bold.ttf',22)

def frame(shot):
    path = ROOT/'final-scenes'/shot/'style.png'
    return Image.open(path).convert('RGBA').resize(SIZE,Image.Resampling.LANCZOS)

def board(items, name, width):
    gap = 12
    height = round(width * 16/9)
    canvas = Image.new('RGB',(gap+(gap+width)*len(items),height+60),BLACK[:3])
    labels = ImageDraw.Draw(canvas)
    for i,(img,label) in enumerate(items):
        x=gap+i*(gap+width)
        canvas.paste(img.resize((width,height),Image.Resampling.LANCZOS),(x,42))
        labels.text((x,10),label,font=font,fill=WHITE[:3])
    canvas.save(DEST/f'{name}.jpg',quality=94)

items=[]
for i,entry in enumerate(MANIFEST['dailygym']):
    img=frame(entry['scene'])
    img.alpha_composite(daily_overlay(entry,i,i==0))
    items.append((img,f'{i*5.8:04.1f} s'))
board(items,'dailygym-storyboard',216)

items=[]
left,right=(frame(shot) for shot in MANIFEST['gymscience']['scenes'])
split=Image.new('RGBA',SIZE,BLACK)
for x,plate in [(0,left),(540,right)]:
    split.paste(plate.crop((100,278,880,1402)).resize((540,778),Image.Resampling.LANCZOS),(x,576))
start=0
for phase in MANIFEST['gymscience']['phases']:
    snapshot=split.copy()
    snapshot.alpha_composite(science_overlay(phase))
    items.append((snapshot,f'{start/30:04.1f} s'))
    start+=phase['frames']
board(items,'gymscience-storyboard',245)

for name,shot in [('dailygym','standard-0'),('gymscience','light-0')]:
    before=Image.open(ROOT/'render/motion'/shot/'0040.png')
    after=frame(shot)
    board([(before,'Initial motion test'),(after,'Revised shot')],f'{name}-before-after',360)
