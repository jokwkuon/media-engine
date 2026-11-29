"""Measure reference footage and export scene samples for local vision review."""

import argparse
import hashlib
import json
import os
import re
import subprocess
from pathlib import Path

import cv2
import imageio_ffmpeg
import numpy as np
from PIL import Image, ImageDraw
from scenedetect import ContentDetector, detect


def audio_events(path):
    binary = os.environ.get("MEDIA_FFMPEG") or imageio_ffmpeg.get_ffmpeg_exe()
    result = subprocess.run(
        [binary, "-hide_banner", "-nostats", "-i", str(path), "-map", "0:a:0?",
         "-map", "0:v:0", "-c:v", "copy", "-af", "silencedetect=noise=-38dB:d=0.16", "-f", "null", "-"],
        capture_output=True, text=True, check=True, timeout=180,
    )
    has_audio = bool(re.search(r"Stream #.*: Audio:", result.stderr))
    onsets = []
    if has_audio:
        pcm = subprocess.run(
            [binary, "-v", "error", "-i", str(path), "-map", "0:a:0", "-ac", "1", "-ar", "8000",
             "-f", "s16le", "-"], capture_output=True, check=True, timeout=180,
        ).stdout
        samples = np.frombuffer(pcm, dtype="<i2").astype(np.float32) / 32768
        windows = samples[:len(samples) // 200 * 200].reshape(-1, 200)
        rms_db = 20 * np.log10(np.maximum(np.sqrt(np.mean(windows ** 2, axis=1)), 1e-5))
        last = -10
        for index, level in enumerate(rms_db):
            previous = rms_db[index - 1] if index else -100
            if level > -34 and level - previous > 9 and index - last >= 6:
                onsets.append({"seconds": index / 40, "rmsDbfs": round(float(level), 1)})
                last = index
    return {
        "hasAudio": has_audio, "energyOnsetCandidates": onsets,
        "onsetBasis": "25 ms RMS windows, 9 dB rise above the preceding window, -34 dBFS floor.",
        "silenceThresholdDb": -38,
        "silenceMarkers": [
            {"kind": kind, "seconds": float(seconds)}
            for kind, seconds in re.findall(r"silence_(start|end): ([\d.]+)", result.stderr)
        ],
    }


def sample_frame(capture, frame, native=False):
    capture.set(cv2.CAP_PROP_POS_FRAMES, frame)
    ok, pixels = capture.read()
    if not ok:
        raise RuntimeError(f"Could not decode frame {frame}")
    if native:
        return pixels
    height, width = pixels.shape[:2]
    return cv2.resize(pixels, (max(1, round(width * 336 / height)), 336), interpolation=cv2.INTER_AREA)


def flow_summary(previous, current):
    before, after = [cv2.cvtColor(image, cv2.COLOR_BGR2GRAY) for image in (previous, current)]
    flow = cv2.calcOpticalFlowFarneback(before, after, None, 0.5, 3, 15, 3, 5, 1.2, 0)
    return {
        "medianDx": round(float(np.median(flow[..., 0])), 3),
        "medianDy": round(float(np.median(flow[..., 1])), 3),
        "p90Magnitude": round(float(np.percentile(np.linalg.norm(flow, axis=2), 90)), 3),
    }


def analyze(source, output, threshold, native_samples=False):
    output.mkdir(parents=True, exist_ok=True)
    capture = cv2.VideoCapture(str(source))
    width, height, fps, count = [capture.get(key) for key in (
        cv2.CAP_PROP_FRAME_WIDTH, cv2.CAP_PROP_FRAME_HEIGHT, cv2.CAP_PROP_FPS, cv2.CAP_PROP_FRAME_COUNT
    )]
    if not capture.isOpened() or fps <= 0 or count < 1:
        raise RuntimeError(f"No decodable video stream in {source}")
    boundaries = detect(str(source), ContentDetector(threshold=threshold), start_in_scene=True)
    if not boundaries:
        raise RuntimeError("Scene detection returned no frames")
    scenes = []
    try:
        for index, (first, last) in enumerate(boundaries, 1):
            start, end = first.frame_num, last.frame_num
            positions = sorted({start, (start + end - 1) // 2, end - 1})
            pixels = [sample_frame(capture, frame) for frame in positions]
            sheet = Image.new("RGB", (len(pixels) * pixels[0].shape[1], 362), "#17202b")
            draw = ImageDraw.Draw(sheet)
            for column, (frame, image) in enumerate(zip(positions, pixels)):
                x = column * image.shape[1]
                sheet.paste(Image.fromarray(cv2.cvtColor(image, cv2.COLOR_BGR2RGB)), (x, 0))
                draw.text((x + 5, 341), f"{frame / fps:.3f}s", fill="white")
            filename = f"scene-{index:03d}.jpg"
            sheet.save(output / filename, quality=92)
            native_frames = []
            if native_samples:
                for frame in positions:
                    path = f"frame-{frame:07d}.jpg"
                    if not cv2.imwrite(str(output / path), sample_frame(capture, frame, native=True)):
                        raise RuntimeError(f"Could not write {path}")
                    native_frames.append(path)
            scenes.append({
                "scene": index, "startFrame": start, "endFrameExclusive": end,
                "startSeconds": start / fps, "endSeconds": end / fps, "framesSampled": positions,
                "contactSheet": filename, "nativeSamples": native_frames,
                "lumaP10P50P90": [
                    np.percentile(cv2.cvtColor(image, cv2.COLOR_BGR2GRAY), [10, 50, 90]).round(1).tolist()
                    for image in pixels
                ],
                "sampledOpticalFlow": [flow_summary(a, b) for a, b in zip(pixels, pixels[1:])],
            })
    finally:
        capture.release()
    with source.open("rb") as input_file:
        digest = hashlib.file_digest(input_file, "sha256").hexdigest()
    return {
        "source": source.name, "sha256": digest, "width": int(width), "height": int(height), "fps": fps,
        "frameCount": int(count), "durationSeconds": count / fps,
        "scenes": scenes, "audio": audio_events(source),
        "sceneDetection": {"method": "PySceneDetect ContentDetector", "threshold": threshold},
        "timingBasis": "Frame indices divided by nominal FPS. Variable-rate recordings require timestamp verification.",
        "motionBasis": "Optical flow measures apparent movement between samples. Camera movement needs interpretation.",
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--threshold", type=float, default=12.0)
    parser.add_argument("--native-samples", action="store_true")
    args = parser.parse_args()
    if not 0 < args.threshold <= 100:
        parser.error("--threshold must be between 0 and 100")
    if not args.source.is_file():
        parser.error(f"Footage unavailable: {args.source}")
    measurement = analyze(args.source, args.output, args.threshold, args.native_samples)
    pending = args.output / "measurements.json.tmp"
    pending.write_text(json.dumps(measurement, indent=2, allow_nan=False) + "\n")
    pending.replace(args.output / "measurements.json")
