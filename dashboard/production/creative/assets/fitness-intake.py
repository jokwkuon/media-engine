"""Verify the untouched delivery against both extractions and inspect FBX metadata."""
import hashlib
import json
import sys
from collections import Counter
from itertools import pairwise
from pathlib import Path
from zipfile import ZipFile

from io_scene_fbx.fbx_utils import FBX_FRAMERATES, FBX_KTIME_V7
from io_scene_fbx.parse_fbx import parse


OFFER = "https://andersonrohr.gumroad.com/l/mocap_pack6"
PACK = "Mocap_Pack_06_Fitness_and_Workout"


def sha256(stream):
    return hashlib.file_digest(stream, "sha256").hexdigest()


def inspect(path):
    fbx, version = parse(str(path))
    sections = {item.id: item for item in fbx.elems}
    settings = next(item for item in sections[b"GlobalSettings"].elems if item.id == b"Properties70")
    properties = {item.props[0]: item.props[-1] for item in settings.elems}
    rate = dict((mode, fps) for fps, mode in FBX_FRAMERATES[1:]).get(
        properties[b"TimeMode"], properties.get(b"CustomFrameRate"))
    objects = sections[b"Objects"].elems
    models = {item.props[0]: item for item in objects if item.id == b"Model"}
    names = {key: item.props[1].split(b"\x00\x01")[0].decode() for key, item in models.items()}
    parents = {item.props[1]: item.props[2] for item in sections[b"Connections"].elems
               if item.props[0] == b"OO" and item.props[1] in models and item.props[2] in models}
    bones = {names[key]: names.get(parents.get(key)) for key, item in models.items()
             if item.props[2] == b"LimbNode"}
    timing = [prop.props[0] for item in objects if item.id == b"AnimationCurve"
              for prop in item.elems if prop.id == b"KeyTime" and len(prop.props[0])]
    steps = Counter(step for curve in timing for a, b in pairwise(curve) if (step := b - a) > 0)
    first, last = min(curve[0] for curve in timing), max(curve[-1] for curve in timing)
    return bones, {
        "fbxVersion": version, "exportFps": rate,
        "dominantKeyFps": round(FBX_KTIME_V7 / steps.most_common(1)[0][0], 6),
        "durationSeconds": round((last - first) / FBX_KTIME_V7, 6),
        "firstKeySeconds": round(first / FBX_KTIME_V7, 6),
        "curves": len(timing), "meshModels": sum(item.props[2] == b"Mesh" for item in models.values()),
    }


def main():
    archive, original, intake, output = map(Path, sys.argv[sys.argv.index("--") + 1:])
    report = {"publisher": "Anderson Rohr", "licenseUrl": OFFER,
              "licenseSummary": "Personal and commercial projects permitted. Attribution optional. Standalone pack redistribution, resale and repackaging prohibited.",
              "publisherReportedFps": 60, "archiveSha256": "", "skeletons": {}, "files": {}}
    with archive.open("rb") as stream:
        report["archiveSha256"] = sha256(stream)
    with ZipFile(archive) as delivery:
        members = [entry for entry in delivery.infolist() if not entry.is_dir()]
        if len({entry.filename for entry in members}) != len(members):
            raise ValueError("Duplicate ZIP members")
        for entry in members:
            relative = Path(entry.filename).relative_to(PACK)
            item = intake / relative
            with delivery.open(entry) as packed, (original / relative).open("rb") as windows, item.open("rb") as local:
                checksum = sha256(packed)
                if checksum != sha256(windows) or checksum != sha256(local):
                    raise ValueError(f"Delivery mismatch: {relative}")
            details = {"sha256": checksum, "bytes": entry.file_size, "crc32": f"{entry.CRC:08x}"}
            if item.suffix.lower() == ".fbx":
                hierarchy, metadata = inspect(item)
                variant = relative.parent.name
                families = report["skeletons"].setdefault(variant, [])
                if hierarchy not in families:
                    families.append(hierarchy)
                details.update(metadata, hierarchyIndex=families.index(hierarchy))
            report["files"][relative.as_posix()] = details
    output.write_text(json.dumps(report, indent=2, sort_keys=True) + "\n")


if __name__ == "__main__":
    main()
