"""Offline validation of the portable product intelligence manifest."""
import hashlib
import json
import re
import sys
from pathlib import Path, PurePosixPath

ID = re.compile(r"[a-z0-9][a-z0-9_-]*")
SHA = re.compile(r"[0-9a-f]{64}")

def require(condition, message):
    if not condition:
        raise ValueError(message)

def identifier(value):
    return isinstance(value, str) and ID.fullmatch(value) is not None

def string(value):
    return isinstance(value, str) and bool(value.strip())

def index(doc, key):
    items = doc[key]
    require(isinstance(items, list), f"{key}: expected list")
    result = {}
    for item in items:
        require(isinstance(item, dict) and identifier(item.get("id")), f"{key}: invalid ID")
        require(item["id"] not in result, f"{key}: duplicate ID {item['id']}")
        result[item["id"]] = item
    return result

def file_digest(path):
    h = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            h.update(block)
    return h.hexdigest()

def validate(manifest):
    manifest = Path(manifest)
    require(not manifest.is_symlink(), "manifest must not be a symlink")
    doc = json.loads(manifest.read_text(encoding="utf-8"))
    root = manifest.parent.resolve()
    require(isinstance(doc, dict) and type(doc.get("schema_version")) is int and doc["schema_version"] == 1, "unsupported schema version")
    for key in ("product_id", "capture_id"):
        require(identifier(doc[key]), f"{key}: invalid ID")
    require(string(doc["app_version"]), "app_version required")
    personas, features, assets, findings = (index(doc, k) for k in ("personas", "features", "assets", "findings"))
    for p in personas.values():
        require(p["synthetic"] is True and string(p["description"]), "only described synthetic personas permitted")
    paths = set()
    for a in assets.values():
        require(a["feature_id"] in features, "unknown asset feature")
        require(a["persona_id"] is None or a["persona_id"] in personas, "unknown asset persona")
        require(a["privacy"] == "reviewed" and a["approval"] in ("approved", "review_required"), "asset privacy/approval gate")
        require(a["kind"] in ("screenshot", "video", "document", "trace"), "unknown asset kind")
        raw = a["path"]
        require(string(raw) and "\\" not in raw and ":" not in raw, "invalid asset path")
        rel = PurePosixPath(raw)
        require(not rel.is_absolute() and ".." not in rel.parts and raw == rel.as_posix() and bool(rel.parts), "unsafe asset path")
        require(raw not in paths, "duplicate asset path")
        paths.add(raw)
        target = root
        for part in rel.parts:
            require(not part.startswith(".") and part.lower() not in ("backups", "credentials", "secrets"), "private path excluded")
            target = target / part
            require(not target.is_symlink(), "symlinks excluded")
        require(target.is_file() and target.resolve().is_relative_to(root), "missing or external asset")
        require(isinstance(a["sha256"], str) and SHA.fullmatch(a["sha256"]) and file_digest(target) == a["sha256"], "asset hash mismatch")
    def evidence(record, feature_id, persona_id=None, scoped=False):
        refs = record["evidence"]
        require(isinstance(refs, list) and all(isinstance(x, str) for x in refs), "invalid evidence list")
        require(len(refs) == len(set(refs)), "duplicate evidence references")
        for ref in refs:
            require(ref in assets and assets[ref]["feature_id"] == feature_id, "missing or mismatched evidence")
            if scoped:
                require(assets[ref]["persona_id"] in (None, persona_id), "mismatched persona evidence")
        return refs
    for f in features.values():
        require(string(f["name"]) and f["status"] in ("reported", "observed", "verified", "blocked", "pending"), "invalid feature")
        refs = evidence(f, f["id"])
        require(f["status"] != "verified" or bool(refs), "verified feature missing evidence")
        if f["claim"] is not None:
            require(string(f["claim"]) and f["status"] == "verified" and any(assets[x]["approval"] == "approved" for x in refs), "claim missing verified approved evidence")
    for f in findings.values():
        require(f["feature_id"] in features and (f["persona_id"] is None or f["persona_id"] in personas), "invalid finding scope")
        require(f["classification"] in ("bug", "ux", "feature", "opportunity") and f["status"] in ("hypothesis", "reproduced") and f["severity"] in ("low", "medium", "high", "critical"), "invalid finding")
        require(all(string(f[k]) for k in ("problem", "recommendation", "acceptance")), "incomplete finding")
        refs = evidence(f, f["feature_id"], f["persona_id"], True)
        require(f["status"] != "reproduced" or bool(refs), "reproduced finding missing evidence")
    return {"valid": True, "personas": len(personas), "features": len(features), "assets": len(assets), "findings": len(findings), "approved_assets": sum(a["approval"] == "approved" for a in assets.values())}

if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("usage: python3 validate.py /path/to/manifest.json")
    try:
        print(json.dumps(validate(sys.argv[1]), sort_keys=True))
    except (OSError, ValueError, KeyError, TypeError) as exc:
        print(f"INVALID: {exc}", file=sys.stderr)
        sys.exit(1)
