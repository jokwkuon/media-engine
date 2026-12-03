"""Author labeled synthetic fault samples and a clean control for vision review."""

import json
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

KINDS = {
    "clean": None,
    "wrong-label": "incorrect-label",
    "tiny-text": "poor-typography",
    "cut-title": "clipping",
    "wide-body": "distorted-character",
    "reverse-motion": "broken-movement",
    "palette-shift": "visual-inconsistency",
    "blank-hook": "weak-hook",
    "same-frame": "repetitive-composition",
}


def make(source, output):
    contact = Image.open(source).convert("RGB")
    width, height = contact.size
    plate_width = width // 3
    clean = [contact.crop((i * plate_width, 0, (i + 1) * plate_width, height - 26)) for i in range(3)]
    color = "#10222a"
    cases = []
    for case, expected in KINDS.items():
        frames = [frame.copy() for frame in clean]
        for index, frame in enumerate(frames):
            draw = ImageDraw.Draw(frame)
            draw.rectangle((0, 0, plate_width, 57), fill=color)
            draw.rectangle((0, frame.height - 36, plate_width, frame.height), fill=color)
            if case != "blank-hook":
                size = 7 if case == "tiny-text" else 18
                x = plate_width - 49 if case == "cut-title" else 10
                draw.text((x, 14), "Side raise", fill="white", font=ImageFont.load_default(size))
            label = "SQUAT" if case == "wrong-label" else "SHOULDER"
            draw.text((10, frame.height - 27), label, fill="white", font=ImageFont.load_default(12))
            if index == 1 and case == "wide-body":
                region = (0, 58, plate_width, frame.height - 36)
                wide = frame.crop(region).resize((plate_width * 2, region[3] - region[1]))
                frame.paste(wide.crop((plate_width // 2, 0, plate_width * 3 // 2, wide.height)), (0, 58))
            if index == 1 and case == "palette-shift":
                frame.paste(Image.blend(frame, Image.new("RGB", frame.size, "#ff6400"), 0.55))
        if case == "reverse-motion":
            frames = [frames[1], frames[2].transpose(Image.Transpose.FLIP_LEFT_RIGHT), frames[1]]
        if case == "same-frame":
            frames = [frames[0]] * 3
        sheet = Image.new("RGB", (plate_width * 3, frames[0].height + 24), color)
        draw = ImageDraw.Draw(sheet)
        for i, frame in enumerate(frames):
            sheet.paste(frame, (i * plate_width, 0))
            draw.text((i * plate_width + 5, frame.height + 4), f"{i + 1}.00s", fill="white")
        sheet.save(output / f"{case}.jpg", quality=94)
        cases.append({"id": case, "file": f"{case}.jpg", "expected": expected})
    (output / "fixtures.json").write_text(json.dumps(cases, indent=2) + "\n")


if __name__ == "__main__":
    source, output = map(Path, sys.argv[1:])
    output.mkdir(parents=True, exist_ok=True)
    make(source, output)
