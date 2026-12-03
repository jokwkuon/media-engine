"""Deterministic portrait compositions and synthesized sound, without external assets."""
import json
import math
import os
import re
import subprocess
import sys
from functools import lru_cache
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont
import imageio_ffmpeg

FFMPEG = os.getenv("MEDIA_FFMPEG") or imageio_ffmpeg.get_ffmpeg_exe()
FONTS = Path(os.getenv("MEDIA_FONT_DIR", "/usr/share/fonts/truetype/dejavu"))
W, H, FPS = 540, 960, 30


@lru_cache
def font(size, kind="Sans"):
    return ImageFont.truetype(str(FONTS / f"DejaVu{kind}.ttf"), size)


def lines(draw, value, size, width, kind):
    result = [""]
    for word in value.split():
        candidate = (result[-1] + " " + word).strip()
        if result[-1] and draw.textlength(candidate, font=font(size, kind)) > width:
            result.append(word)
        else:
            result[-1] = candidate
    return result


def text(draw, x, y, value, size, color, kind="Sans", width=395):
    for line in lines(draw, value, size, width, kind):
        bounds = draw.textbbox((x, y), line, font=font(size, kind), anchor="lt")
        if bounds[2] > 457 or bounds[3] > 815:
            raise ValueError(f"Text outside editorial safe area: {line}")
        draw.text((x, y), line, font=font(size, kind), anchor="lt", fill=color)
        y += int(size * 1.24)
    return y


def polyline(draw, points, color, thickness):
    draw.line(points, fill=color, width=thickness, joint="curve")
    radius = thickness // 2
    for x, y in points:
        draw.ellipse((x-radius, y-radius, x+radius, y+radius), fill=color)


def experiment(draw, scene, beat, t, ink, accent, muted):
    draw.rounded_rectangle((45, 351, 455, 641), 24, outline=muted, width=2)
    for i in range(1, 6):
        y = 352 + 40 * i
        draw.line((63, y, 437, y), fill=muted, width=1)
    for i, label in enumerate(scene["labels"]):
        x = 151 + i * 193
        color = accent if i == 0 else ink
        theta = math.tau * t / 3 + i
        radius = 53 + 3 * math.sin(theta)
        draw.ellipse((x-radius, 473-radius, x+radius, 473+radius), outline=color, width=3)
        draw.arc((x-43, 430, x+43, 516), int(t*95), int(t*95)+120, fill=color, width=8)
        marker = "AB"[i] if beat == 0 else ("01", "02")[i]
        if beat == 2:
            marker = "A" if i == 0 else "B"
            if scene["labels"] != ["1 SET", "5 SETS"]:
                winner = 0 if scene["labels"][0] == "FULL RANGE" else 1
                if i == winner:
                    draw.ellipse((x-32, 441, x+32, 505), outline=color, width=2)
        draw.text((x, 473), marker, font=font(29, "Sans-Bold"), anchor="mm", fill=color)
        draw.text((x, 568), label, font=font(15, "SansMono"), anchor="mm", fill=ink)
    text(draw, 65, 606, "STUDY DESIGN  /  ILLUSTRATION", 11, ink, "SansMono")


def parable(draw, scene, beat, t, ink, accent, muted):
    center = (275, 216, 249)[beat] + 14 * math.sin(t * math.tau / 3)
    scale = (0.79, 0.96, 1.25)[beat]
    for i in range(14):
        spread = 22 + i * 10
        y = 642 - i * 6
        draw.polygon([(center-spread, y), (center+spread, y), (center+18, 354), (center-18, 354)],
                     fill=(33+i*5, 25+i*3, 35+i*3))
    for i in range(7):
        y = 650 - i * i * 5
        draw.line((48, y, 453, y), fill=muted)
    y = 470 - 8 * math.sin(t*math.tau/3)
    if scene["visual"] == "plate":
        size = 59 * scale
        draw.ellipse((center-size, y-size, center+size, y+size), fill=accent, outline=ink, width=3)
        draw.ellipse((center-19, y-19, center+19, y+19), fill=muted, outline=ink, width=2)
        for i in range(6):
            angle = i * math.tau/6 + t/8
            x, py = center + 40*math.cos(angle), y + 40*math.sin(angle)
            draw.ellipse((x-4, py-4, x+4, py+4), fill=muted)
    elif scene["visual"] == "bench":
        tilt = (22, 7, 0)[beat]
        polyline(draw, [(center-75*scale,y+tilt),(center+70*scale,y-tilt)], accent, 18)
        polyline(draw, [(center-47*scale,y+tilt*0.65),(center-47*scale,y+85)], ink, 8)
        polyline(draw, [(center+48*scale,y-tilt*0.65),(center+48*scale,y+85)], ink, 8)
    else:
        draw.rounded_rectangle((center-47,y-51,center+47,y+65), 8, fill=ink)
        for i in range(4):
            yy = y - 25 + i*20
            draw.line((center-16,yy,center+32,yy), fill=muted, width=2)
            if i < beat:
                draw.ellipse((center-31,yy-4,center-23,yy+4), fill=accent)
        polyline(draw, [(center+46,y+47),(center+67,y-41)], accent, 8)


def movement(draw, scene, t, ink, accent, muted, mobility):
    p = (1 - math.cos(math.tau*t/3))/2
    hip = (235, 521)
    head = (240, 393)
    shoulder = (235, 433)
    elbow, wrist = (257, 476), (270, 512)
    knee, ankle = (254, 580), (250, 635)
    action = scene["visual"]
    if action == "curl":
        elbow = (251, 481)
        wrist = (251 + 42*math.sin(p*2.6), 481 + 42*math.cos(p*2.6))
    elif action in ("raise", "reach"):
        angle = p * (2.65 if action == "reach" else 1.53)
        elbow = (235 + 47*math.sin(angle), 433 + 47*math.cos(angle))
        wrist = (235 + 94*math.sin(angle), 433 + 94*math.cos(angle))
    elif action == "heel":
        dy = -24*p
        hip, head, shoulder = (235,521+dy), (240,393+dy), (235,433+dy)
        elbow, wrist, knee, ankle = (257,476+dy), (270,512+dy), (254,580+dy), (250-8*p,635+dy)
    elif action == "march":
        knee = (254 + 42*p, 580 - 57*p)
        ankle = (250 + 32*p, 635 - 57*p)
    elif action == "tilt":
        head = (240+16*p, 393+4*p)
    if mobility:
        draw.ellipse((83, 375, 420, 665), outline=muted, width=2)
        draw.arc((99, 390, 405, 651), 25, 25+int(310*p), fill=accent, width=4)
    else:
        for x in range(62, 447, 24):
            draw.line((x, 360, x, 650), fill=muted)
        for y in range(362, 655, 24):
            draw.line((61, y, 448, y), fill=muted)
    draw.line((100, 651, 404, 651), fill=ink, width=2)
    polyline(draw, [shoulder, (212,477), (201,516)], muted, 14)
    polyline(draw, [hip, (212,585), (209,635), (227,644)], ink, 13)
    polyline(draw, [head, shoulder, hip, knee, ankle], ink, 16)
    polyline(draw, [ankle, (270,644 if action == "heel" else ankle[1]+9)], ink, 12)
    polyline(draw, [shoulder, elbow, wrist], accent, 15)
    draw.ellipse((head[0]-19,head[1]-20,head[0]+19,head[1]+20), fill=ink)
    for x, y in (shoulder, elbow, knee, hip):
        draw.ellipse((x-5,y-5,x+5,y+5), fill=muted, outline=accent, width=2)


def frame(job, scene, i, n, defect):
    style = job["style"]
    bg, ink, accent, muted = (style[key] for key in ("bg", "ink", "accent", "muted"))
    img = Image.new("RGB", (W,H), "black" if defect else bg)
    if defect:
        return img
    d = ImageDraw.Draw(img)
    t = n / FPS
    text(d, 47, 132, job["brand"].upper(), 16, accent, "SansMono-Bold")
    d.line((46, 167, 455, 167), fill=muted, width=2)
    text(d, 45, 197, scene["heading"], 47, ink, style["font"])
    if job["format"] == "experiment":
        experiment(d, scene, i, t, ink, accent, muted)
    elif job["format"] == "parable":
        parable(d, scene, i, t, ink, accent, muted)
    else:
        movement(d, scene, t, ink, accent, muted, job["format"] == "mobility")
    text(d, 48, 686, scene["caption"], 22, ink)
    if job["format"] == "experiment":
        endnote = job["evidence"]["doi"]
    else:
        endnote = job["subtitle"]
    text(d, 48, 779, endnote, 13, accent, "SansMono")
    d.line((48,815,452,815), fill=muted, width=3)
    d.line((48,815,48 + 404*(i+t/3)/len(job["scenes"]),815), fill=accent, width=3)
    return img


def run(args):
    return subprocess.run([FFMPEG, "-hide_banner", "-nostdin", *args], check=True,
                          capture_output=True, text=True).stderr


def render(job, i, target, defect):
    tone = 165 + 27*i + 11*job["sound"]
    args = [FFMPEG, "-hide_banner", "-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24",
            "-s", f"{W}x{H}", "-r", str(FPS), "-i", "pipe:0", "-f", "lavfi", "-i",
            rf"aevalsrc=0.13*sin(2*PI*{tone}*t)*exp(-11*mod(t\,0.75)):s=48000:d=3",
            "-vf", "scale=1080:1920:flags=lanczos", "-c:v", "libx264", "-threads", "3",
            "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p", "-c:a", "aac",
            "-shortest", str(target)]
    with subprocess.Popen(args, stdin=subprocess.PIPE) as proc:
        try:
            for n in range(3*FPS):
                proc.stdin.write(frame(job, job["scenes"][i], i, n, defect).tobytes())
        except BaseException:
            proc.kill()
            raise
        finally:
            proc.stdin.close()
        if proc.wait():
            raise RuntimeError("FFmpeg encoder failed")


def inspect(path, frames=90):
    report = run(["-v", "info", "-xerror", "-i", str(path), "-vf",
                  "blackdetect=d=0.10:pix_th=0.10,freezedetect=n=-72dB:d=0.65",
                  "-af", "volumedetect", "-f", "null", "-"])
    findings = []
    for pattern, kind in [(r"black_start:([\d.]+) black_end:([\d.]+)", "black"),
                          (r"freeze_start: ([\d.]+)", "freeze")]:
        for match in re.finditer(pattern, report):
            start = float(match[1])
            end = float(match[2]) if kind == "black" else frames/FPS
            if kind == "freeze":
                stop = re.search(r"freeze_end: ([\d.]+)", report[match.end():])
                if stop:
                    end = float(stop[1])
            findings.append(dict(kind=kind, start_seconds=start, end_seconds=end,
                                 start_frame=round(start*FPS), end_frame_exclusive=round(end*FPS)))
    if not re.search(r"Video: .*?1080x1920.*?30 fps", report):
        findings.append(dict(kind="video-format"))
    decoded = re.findall(r"frame=\s*(\d+)", report)
    if not decoded or int(decoded[-1]) != frames:
        findings.append(dict(kind="frame-count", expected=frames, actual=int(decoded[-1]) if decoded else None))
    peak = re.search(r"max_volume: (-?[\d.]+) dB", report)
    if not peak or float(peak[1]) > -1:
        findings.append(dict(kind="audio-missing-or-clipped"))
    return dict(findings=findings, frames=int(decoded[-1]) if decoded else None,
                audio_peak_dbfs=float(peak[1]) if peak else None)


if __name__ == "__main__":
    action, *args = sys.argv[1:]
    if action == "render":
        manifest, i, name, defect = args
        render(json.loads(Path(manifest).read_text()), int(i), Path(name), defect == "black")
    elif action == "inspect":
        print(json.dumps(inspect(Path(args[0]), int(args[1]))))
    elif action == "join":
        directory, filename = map(Path, args)
        run(["-y", "-f", "concat", "-safe", "1", "-i", str(directory / "concat.txt"),
             "-c", "copy", "-movflags", "+faststart", str(filename)])
    elif action == "sheet":
        filename, sheet = args
        run(["-y", "-i", filename, "-vf", "fps=1,scale=162:288,tile=3x3:padding=6:margin=6:color=0x13151a",
             "-frames:v", "1", sheet])
    else:
        raise ValueError(f"Unknown operation: {action}")
