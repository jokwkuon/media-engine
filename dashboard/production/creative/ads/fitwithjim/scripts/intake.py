"""Record and verify the local FitWithJim camera originals before conform."""
import argparse
import datetime
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
import xml.etree.ElementTree as ET

FORMATS = {
    ".mov": ("mov", "video"),
    ".mp4": ("mp4", "video"),
    ".m4a": ("m4a", "audio"),
    ".wav": ("wav", "audio"),
    ".png": ("png_pipe", "video"),
}


def inspect(path):
    if path.is_symlink() or not path.is_file():
        raise ValueError(f"{path.name}: expected a regular file")
    with path.open("rb") as handle:
        digest = hashlib.file_digest(handle, "sha256").hexdigest()
    ext = path.suffix.lower()
    duration = None
    if ext == ".svg":
        if path.stem != "fwj-raw-08-logo" or ET.parse(path).getroot().tag != "{http://www.w3.org/2000/svg}svg":
            raise ValueError(f"{path.name}: expected an SVG logo")
    else:
        probe = subprocess.run(
            [os.getenv("MEDIA_FFPROBE") or "ffprobe", "-v", "error", "-show_format",
             "-show_streams", "-of", "json", str(path)],
            capture_output=True, text=True, check=True,
        )
        info = json.loads(probe.stdout)
        container, kind = FORMATS[ext]
        streams = [stream for stream in info.get("streams", []) if stream["codec_type"] == kind]
        if container not in info["format"]["format_name"].split(",") or not streams:
            raise ValueError(f"{path.name}: expected {container} with {kind}")
        if ext == ".png":
            if streams[0]["codec_name"] != "png" or not streams[0]["width"] or not streams[0]["height"]:
                raise ValueError(f"{path.name}: invalid PNG")
            subprocess.run(
                [os.getenv("MEDIA_FFMPEG") or "ffmpeg", "-v", "error", "-xerror", "-i", str(path),
                 "-frames:v", "1", "-f", "null", "-"],
                capture_output=True, check=True,
            )
        else:
            duration = round(float(info["format"]["duration"]), 3)
            if not 0 < duration < float("inf"):
                raise ValueError(f"{path.name}: expected a positive duration")
            if kind == "video":
                stream = streams[0]
                rotation = sum(side.get("rotation", 0) for side in stream.get("side_data_list", []))
                width, height = stream["width"], stream["height"]
                if rotation % 180:
                    width, height = height, width
                if width >= height and "consent-" not in path.name:
                    raise ValueError(f"{path.name}: expected portrait footage")
                if re.search(r"noisy-cam|speak-cam|squint", path.name) and not any(
                    stream["codec_type"] == "audio" for stream in info["streams"]
                ):
                    raise ValueError(f"{path.name}: missing camera audio")
    return {"filename": path.name, "bytes": path.stat().st_size, "sha256": digest, "duration": duration}


def check_shoot(names, args):
    required = {"fwj-raw-00-gym-permission.png", "fwj-raw-06-screen-finished-log-t1.mp4"}
    for pattern, count in [
        ("01-noisy-cam-t{}.mov", 3), ("01-noisy-screen-t{}.mp4", 3),
        ("02-hesitate-t{}.mov", 3), ("03-speak-cam-t{}.mov", 4),
        ("03-speak-screen-t{}.mp4", 4), ("04-squint-ecu-t{}.mov", 2), ("07-vo-ad{}.m4a", 3),
    ]:
        required.update("fwj-raw-" + pattern.format(take) for take in range(1, count + 1))
    if args.edit:
        required.update(f"fwj-raw-05-screen-edit-t{take}.mp4" for take in (1, 2))
    if args.history:
        required.add("fwj-raw-06-screen-history-t1.mp4")
    for take in (4, 5):
        camera = f"fwj-raw-01-noisy-cam-t{take}.mov"
        screen = f"fwj-raw-01-noisy-screen-t{take}.mp4"
        if camera in names or screen in names:
            required.update((camera, screen))
    missing = required - names
    if missing:
        raise ValueError("Awaiting required assets: " + ", ".join(sorted(missing)))
    if args.edit is None or args.history is None or not args.home_test_passed:
        raise ValueError("Awaiting owner confirmation of home test, edit control and history screen.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=["record", "verify"])
    parser.add_argument("shoot_date")
    parser.add_argument("--edit", action=argparse.BooleanOptionalAction, default=None)
    parser.add_argument("--history", action=argparse.BooleanOptionalAction, default=None)
    parser.add_argument("--home-test-passed", action="store_true")
    args = parser.parse_args()
    if datetime.date.fromisoformat(args.shoot_date).isoformat() != args.shoot_date:
        raise ValueError("Shoot date must use YYYY-MM-DD")
    raw = Path(__file__).resolve().parents[5] / "production-intake" / "fitwithjim" / args.shoot_date
    manifest = raw / "intake-manifest.json"
    if raw.is_symlink() or manifest.is_symlink():
        raise ValueError("Expected a regular shoot directory and manifest")
    files = []
    for path in sorted(raw.iterdir()):
        if path.name == manifest.name or path.name.startswith("."):
            continue
        if not path.name.startswith("fwj-raw-") or path.suffix.lower() not in {*FORMATS, ".svg"}:
            raise ValueError(f"Unexpected intake file: {path.name}")
        files.append(inspect(path))
    if not files:
        raise ValueError("Awaiting original footage and the permission screenshot")
    document = {"shoot_date": args.shoot_date, "files": files}
    if args.mode == "record":
        # Exclusive creation preserves the source checksum baseline.
        with tempfile.NamedTemporaryFile(mode="w", dir=raw, delete=False) as temporary:
            temporary_path = Path(temporary.name)
            try:
                json.dump(document, temporary, indent=2)
                temporary.write("\n")
                temporary.flush()
                os.link(temporary_path, manifest)
            finally:
                temporary_path.unlink()
        print(f"Recorded {len(files)} media files in {manifest}")
    else:
        expected = json.loads(manifest.read_text())
        if expected != document:
            previous = {entry["filename"]: entry for entry in expected["files"]}
            current = {entry["filename"]: entry for entry in files}
            changed = sorted(name for name in previous.keys() | current.keys() if previous.get(name) != current.get(name))
            raise ValueError("Checksum or inventory mismatch: " + (", ".join(changed) or "shoot date"))
        print(f"Verified {len(files)} media files against their recorded checksums", flush=True)
        check_shoot({entry["filename"] for entry in files}, args)
        print("Required files present for all three ads. Review and select keepers before conform.")


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, ET.ParseError, subprocess.CalledProcessError) as error:
        raise SystemExit(f"Intake blocked: {error}")
