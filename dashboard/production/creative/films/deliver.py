"""Build original audio and emit production contact sheets and full-resolution previews."""

import argparse
import json
import math
import subprocess
import sys
import wave
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from render import FFMPEG, inspect


def mix_audio(film, key, target):
    sr = 48000
    times = np.arange(sr * film["duration"]) / sr
    mix = np.zeros((len(times), 2))
    rng = np.random.default_rng(40361)

    def voice(at, duration, hz, gain, pan=0, metallic=False):
        start = round(at * sr)
        count = min(round(duration * sr), len(times) - start)
        if count <= 0:
            return
        t = np.arange(count) / sr
        env = (1 - np.exp(-t * 47)) * np.exp(-t * (2.8 / duration))
        env *= np.clip((duration - t) / 0.18, 0, 1)
        tone = np.sin(math.tau * hz * t) + 0.16 * np.sin(math.tau * hz * 2.98 * t)
        if metallic:
            tone += 0.22 * rng.standard_normal(count) * np.exp(-t * 45)
        mix[start:start + count] += gain * (env * tone)[:, None] * [1 - pan, 1 + pan]

    if key == "formlab":
        for at in np.arange(0.12, 4.8, 0.5):
            voice(at, 0.13, 620, 0.13, -0.19, True)
        for at, hz in [(1.55, 780), (4.48, 980), (5, 221), (5.32, 329), (10, 261), (10.29, 392)]:
            voice(at, 1.05, hz, 0.15)
    elif key == "gymmindset":
        for at, hz in [(0.1, 110), (2.3, 130.81), (5, 146.83), (7.6, 164.81), (10.05, 196), (12.7, 261.63)]:
            voice(at, 4.2, hz, 0.14, -0.15)
            voice(at + 0.26, 2.6, hz * 1.5, 0.055, 0.23)
        voice(4.96, 0.20, 195, 0.07, -0.28, True)
        voice(10.10, 0.45, 122, 0.11, 0.24, True)
    elif key == "dailygym":
        for at in np.arange(0.04, film["duration"], 1):
            accent = round(at) % 4 in (0, 2)
            voice(at, 0.4, 196 if accent else 140, 0.115 if accent else 0.06, 0.12, True)
    else:
        for at in np.arange(0, film["duration"], 2):
            voice(at, 3.1, 146.83 if int(at) % 4 == 0 else 174.61, 0.11, -0.12)
            voice(at + 0.34, 2.6, 220, 0.045, 0.23)
    fade = np.clip(np.minimum(times / 0.08, (film["duration"] - times) / 0.26), 0, 1)
    with wave.open(str(target), "wb") as track:
        track.setparams((2, 2, sr, 0, "NONE", "not compressed"))
        track.writeframes(np.rint(np.clip(mix * fade[:, None], -1, 1) * 32767).astype("<i2").tobytes())


def stills(film, video, output):
    capture = cv2.VideoCapture(str(video))
    sheet = Image.new("RGB", (720, len(film["scenes"]) * 446), "#191e24")
    pen = ImageDraw.Draw(sheet)
    try:
        for index, scene in enumerate(film["scenes"]):
            for column, phase in enumerate((0.12, 0.50, 0.88)):
                seconds = scene["start"] + phase * (scene["end"] - scene["start"])
                capture.set(cv2.CAP_PROP_POS_FRAMES, round(seconds * 30))
                ok, frame = capture.read()
                if not ok:
                    raise RuntimeError(f"Cannot extract scene {index + 1} at {seconds:.2f}s")
                frame = Image.fromarray(cv2.cvtColor(frame, cv2.COLOR_BGR2RGB))
                if column == 1:
                    frame.save(output / f"preview-{index + 1}.jpg", quality=96, subsampling=0)
                sheet.paste(frame.resize((234, 416), Image.Resampling.LANCZOS), (column * 240, index * 446))
                pen.text((column * 240 + 7, index * 446 + 423), f"{seconds:.2f}s", fill="white")
    finally:
        capture.release()
    sheet.save(output / "contact.jpg", quality=94)


def composite(film, graphics, target):
    source = graphics.parent / "assets" / film["media"][0]
    mask_path = graphics.parent / "assets" / "window-mask.png"
    mobility = film["brand"] == "Walk It Off"
    x, y, width, height = (150, 508, 780, 867) if mobility else (101, 407, 878, 1000)
    mask = Image.new("L", (width * 2, height * 2))
    draw = ImageDraw.Draw(mask)
    if mobility:
        draw.ellipse((0, 0, width * 2 - 1, width * 2 - 1), fill=255)
        draw.rounded_rectangle((0, width, width * 2 - 1, height * 2 - 1), radius=60, fill=255)
        draw.rectangle((0, width, width * 2 - 1, height * 2 - 66), fill=255)
    else:
        draw.rounded_rectangle((0, 0, width * 2 - 1, height * 2 - 1), radius=46, fill=255)
    mask.resize((width, height), Image.Resampling.LANCZOS).save(mask_path)
    # The largest decoder-friendly crop may be one pixel taller than the mask.
    h = height + height % 2
    fit_width = 1000 if mobility else width
    fit_height = 1114 if mobility else h
    crop_position = ":y=(ih-oh)*0.25" if mobility else ""
    pipeline = (
        f"[1:v]scale={fit_width}:{fit_height}:force_original_aspect_ratio=increase,"
        f"crop={width}:{h}{crop_position},format=rgb24,crop={width}:{height}[plate];"
        f"[2:v]format=gray[mask];[plate][mask]alphamerge[foreground];"
        f"[0:v][foreground]overlay=x={x}:y={y}:shortest=1:format=auto,format=yuv420p[out]"
    )
    subprocess.run([FFMPEG, "-hide_banner", "-loglevel", "error", "-y", "-i", str(graphics),
                    "-stream_loop", "-1", "-i", str(source), "-i", str(mask_path),
                    "-filter_complex_threads", "2", "-filter_complex", pipeline,
                    "-map", "[out]", "-map", "0:a:0", "-frames:v", str(30 * film["duration"]),
                    "-c:v", "libx264", "-preset", "fast", "-crf", "16", "-threads", "4", "-c:a", "copy",
                    "-movflags", "+faststart", str(target)], check=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["audio", "review", "stills", "composite"])
    parser.add_argument("manifest", type=Path)
    parser.add_argument("source", type=Path)
    parser.add_argument("target")
    args = parser.parse_args()
    film = json.loads(args.manifest.read_text())
    if args.action == "audio":
        mix_audio(film, str(args.target), args.source)
    elif args.action == "composite":
        composite(film, args.source, args.target)
    elif args.action == "review":
        print(json.dumps(inspect(args.source, film["duration"] * 30)))
    else:
        stills(film, args.source, Path(args.target))


if __name__ == "__main__":
    main()
