"""Verify every decoded review frame and make ordered grids with frame numbers."""
import csv
from pathlib import Path
import sys

import cv2
import numpy as np
from PIL import Image, ImageDraw

folder = Path(sys.argv[1])
files = sorted(folder.glob('*.jpg'))
if not files:
    raise SystemExit(f'No frame images at {folder}')
output = folder.parent / f'{folder.name}-grids'
output.mkdir(exist_ok=True)
previous = None
columns, rows = 12, 6
width, height = 82, 164
with (output/'metrics.csv').open('w') as table:
    writer = csv.writer(table)
    writer.writerow(['frame','time_s','luma_min','luma_max','mean_abs_diff','changed_pct'])
    for index, filename in enumerate(files):
        frame = cv2.imread(str(filename))
        if frame is None:
            raise SystemExit(f'Failed to decode {filename}')
        luma = cv2.cvtColor(frame,cv2.COLOR_BGR2GRAY)
        delta = cv2.absdiff(luma,previous) if previous is not None else np.zeros_like(luma)
        writer.writerow([index,f'{index/30:.6f}',int(luma.min()),int(luma.max()),
                         f'{delta.mean():.5f}',f'{100*np.mean(delta>5):.5f}'])
        previous=luma
        offset=index%(columns*rows)
        if not offset:
            sheet = Image.new('RGB',(columns*width,rows*height),(9,15,19))
            draw = ImageDraw.Draw(sheet)
        x=(offset%columns)*width
        y=(offset//columns)*height
        still=Image.fromarray(cv2.cvtColor(frame,cv2.COLOR_BGR2RGB))
        still.thumbnail((width,height-16),Image.Resampling.LANCZOS)
        sheet.paste(still,(x,y+16))
        draw.text((x+3,y+1),f'{index:04} {index/30:.2f}',fill=(238,241,245))
        if offset==columns*rows-1 or index==len(files)-1:
            sheet.save(output / f'grid-{index//(columns*rows)+1:02}.jpg',quality=91)
