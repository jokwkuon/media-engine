"""Lays out storyboard boards and comparison sheets from snapshot frames, with captions. Standard library + ffmpeg only.

  python3 board.py storyboards.json RAW_DIR OUT_DIR FONT_TTF
    RAW_DIR/<concept letter>-raw/frame-*.png  ->  OUT_DIR/<concept>-storyboard.jpg (4x2 board, captioned)
                                       ->  OUT_DIR/directions-side-by-side.jpg (one row per direction)
Every frame is captioned with its time, its purpose and whether it shows authentic app footage (REAL),
advertising graphics (AD), or both side by side (MIX), so concept art is never mistaken for product UI.
"""
import json
import os
import subprocess
import sys

spec_path, raw, out, font = sys.argv[1:5]
spec = json.load(open(spec_path))
os.makedirs(out, exist_ok=True)
TW, TH = 405, 720  # one frame at phone-review scale (1080x1920 / 2.67)
CAP = 104
BG = "0x141414"


def esc(t):
    return t.replace("\\", "\\\\").replace(":", "\\:").replace("'", "’").replace("%", "\\%")


def tile(src, dst, t, kind, purpose):
    colour = {"REAL": "0xFFFFFF", "AD": "0x9A9A9A", "MIX": "0xD0D0D0"}[kind]
    vf = (f"scale={TW}:{TH},pad={TW}:{TH + CAP}:0:0:color={BG},"
          f"drawtext=fontfile={font}:text='{esc(t)} s':x=14:y={TH + 14}:fontsize=26:fontcolor=white,"
          f"drawtext=fontfile={font}:text='{kind}':x=w-tw-14:y={TH + 14}:fontsize=22:fontcolor={colour}:box=1:boxcolor=0x2A2A2A:boxborderw=6,"
          f"drawtext=fontfile={font}:text='{esc(purpose)}':x=14:y={TH + 58}:fontsize=21:fontcolor=0xBDBDBD")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", src, "-vf", vf, dst], check=True)


rows = []
for cid, c in spec["concepts"].items():
    tiles = []
    for i, (f, t, kind, purpose) in enumerate(c["frames"]):
        dst = os.path.join(out, f".tile-{cid}-{i}.png")
        tile(os.path.join(raw, f"{cid.split('-')[0]}-raw", f), dst, t, kind, purpose)
        tiles.append(dst)
    inputs = sum((["-i", p] for p in tiles), [])
    n = len(tiles)
    grid = "".join(f"[{i}]" for i in range(n)) + f"xstack=inputs={n}:layout=" + "|".join(
        f"{(i % 4) * (TW + 12)}_{(i // 4) * (TH + CAP + 12)}" for i in range(n)) + f":fill={BG}[g];"
    title = (f"[g]pad=iw+24:ih+110:12:98:color={BG},drawtext=fontfile={font}:text='{esc(c['title'])}':"
             f"x=14:y=30:fontsize=38:fontcolor=white")
    board = os.path.join(out, f"{cid}-storyboard.jpg")
    subprocess.run(["ffmpeg", "-v", "error", "-y", *inputs, "-filter_complex", grid + title, "-q:v", "3", board], check=True)
    # one row of all eight frames for the side-by-side sheet
    row = os.path.join(out, f".row-{cid}.png")
    subprocess.run(["ffmpeg", "-v", "error", "-y", *inputs, "-filter_complex",
                    "".join(f"[{i}]" for i in range(n)) + f"hstack=inputs={n},pad=iw+24:ih+70:12:62:color={BG},"
                    f"drawtext=fontfile={font}:text='{esc(c['title'])}':x=14:y=18:fontsize=34:fontcolor=white", row], check=True)
    rows.append(row)
    print(board)

side = os.path.join(out, "directions-side-by-side.jpg")
stack = ("".join(f"[{i}]" for i in range(len(rows))) + f"vstack=inputs={len(rows)},") if len(rows) > 1 else "[0]"
subprocess.run(["ffmpeg", "-v", "error", "-y", *sum((["-i", r] for r in rows), []), "-filter_complex",
                stack + "scale=iw/1.5:-2", "-q:v", "3", side], check=True)   # one concept: no vstack
for f in os.listdir(out):
    if f.startswith(".tile-") or f.startswith(".row-"):
        os.remove(os.path.join(out, f))
print(side)
