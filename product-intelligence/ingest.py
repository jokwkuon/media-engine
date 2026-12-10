"""Idempotent ingestion of a validated capture bundle into a private, content-addressed product library.

The capture bundle (CONTRACT.md v1) is the input. The output is a private vault that Media Engine reads
through dashboard/production/creative/assets/product-library.mjs:

  <vault>/blobs/sha256/<aa>/<sha256><ext>          immutable file bytes, one copy per digest
  <vault>/products/<product_id>/library.json       records keyed by stable IDs, never by filename

Commands:
  ingest  --vault V --manifest M --brand B --owner O [--dry-run]   import a capture bundle
  sources --vault V --spec S --brand B --owner O [--dry-run]       import extra originals (raw owner recordings, marks)
  derive  --vault V --product P --source ASSET --id ID --file F --class C [--range A-B] [--note N] [--feature F]
          register a derived file (clip, frame, crop, reconstruction) that keeps a link to its source

Nothing here grants approval. Bundle approval is copied as-is; owner footage and extra sources start
review_required, test-only. Hosted databases are never contacted.
"""
import argparse
import datetime
import hashlib
import json
import os
import re
import shutil
import sys
import tempfile
from pathlib import Path, PurePosixPath

sys.path.insert(0, str(Path(__file__).resolve().parent))
from validate import ID, SHA, file_digest, validate  # noqa: E402

LIBRARY_VERSION = 1
# Production methods each kind of material can feed. Renderers still check authorization themselves.
METHODS = {
    "video": ["product-panel", "screen-demo", "scene-footage"],
    "screenshot": ["product-panel", "carousel", "storyboard"],
    "image": ["brand-mark", "carousel", "end-card"],
    "document": ["planner-evidence"],
    "trace": ["callout-geometry"],
}
CLASSES = {
    "recorded_footage", "screenshot", "derived_clip", "derived_frame", "derived_crop",
    "reconstructed_component", "advertising_graphic", "concept_mockup", "brand_mark", "document", "trace",
}


def now():
    return datetime.datetime.now(datetime.timezone.utc).replace(microsecond=0).isoformat()


def uses_for(approval):
    # Same rule as asset-approval.mjs: anything short of "approved" is test-only. Distribution is never
    # granted at ingest; it needs a separate owner decision bound to the file hash.
    return ["test", "production"] if approval == "approved" else ["test"]


class Library:
    def __init__(self, vault, product_id):
        require_id(product_id, "product_id")
        self.vault = Path(vault).resolve()
        self.path = self.vault / "products" / product_id / "library.json"
        self.product_id = product_id
        if self.path.exists():
            self.doc = json.loads(self.path.read_text(encoding="utf-8"))
            if self.doc.get("version") != LIBRARY_VERSION:
                raise ValueError("unsupported library version")
        else:
            self.doc = {"version": LIBRARY_VERSION, "product_id": product_id, "brand": None, "owner": None,
                        "captures": {}, "personas": {}, "features": {}, "findings": {}, "assets": {}, "sources": {}}
        self.stats = {"copied": 0, "deduplicated": 0, "records_added": 0, "records_unchanged": 0}

    def scope(self, brand, owner):
        require_id(brand, "brand")
        if not isinstance(owner, str) or not owner.strip():
            raise ValueError("owner scope required")
        for key, value in (("brand", brand), ("owner", owner)):
            if self.doc[key] not in (None, value):
                raise PermissionError(f"library belongs to another {key}")
            self.doc[key] = value

    def store(self, source, sha, dry_run):
        """Copy source into the blob store, hashing while copying. Returns the vault-relative blob path."""
        ext = source.suffix.lower()
        if not re.fullmatch(r"\.[a-z0-9]{1,8}", ext):
            ext = ""
        rel = PurePosixPath("blobs", "sha256", sha[:2], sha + ext).as_posix()
        target = self.vault / rel
        if target.exists():
            if file_digest(target) != sha:
                raise ValueError(f"stored blob {rel} is corrupt")
            self.stats["deduplicated"] += 1
            return rel
        if dry_run:
            self.stats["copied"] += 1
            return rel
        target.parent.mkdir(parents=True, exist_ok=True)
        digest = hashlib.sha256()
        fd, tmp = tempfile.mkstemp(dir=target.parent, prefix=".partial-")
        try:
            with source.open("rb") as stream, os.fdopen(fd, "wb") as out:
                for block in iter(lambda: stream.read(4 * 1024 * 1024), b""):
                    digest.update(block)
                    out.write(block)
                out.flush()
                os.fsync(out.fileno())
            if digest.hexdigest() != sha:
                raise ValueError(f"{source.name}: bytes changed during copy (expected {sha[:12]}, read {digest.hexdigest()[:12]})")
            os.chmod(tmp, 0o440)
            os.replace(tmp, target)
        except BaseException:
            if os.path.exists(tmp):
                os.unlink(tmp)
            raise
        if file_digest(target) != sha:  # verify the copy that will actually be read
            raise ValueError(f"verification failed for {rel}")
        self.stats["copied"] += 1
        return rel

    def provenance(self, sha, locator, size, mtime):
        entries = self.doc["sources"].setdefault(sha, [])
        item = {"locator": locator, "size": size, "mtime": mtime}
        if item not in entries:
            entries.append(item)

    def put_asset(self, record):
        existing = self.doc["assets"].get(record["asset_id"])
        if existing:
            if existing["sha256"] != record["sha256"] or existing["capture_id"] != record["capture_id"]:
                raise ValueError(f"asset {record['asset_id']} already exists with different bytes or capture; "
                                 "issue a new capture_id or asset_id instead of replacing evidence")
            # Keep review decisions recorded after the first import; only refresh descriptive fields.
            preserved = {k: existing[k] for k in ("approval", "allowed_uses", "privacy", "imported_at") if k in existing}
            merged = {**record, **preserved}
            if merged == existing:
                self.stats["records_unchanged"] += 1
                return
            self.doc["assets"][record["asset_id"]] = merged
            self.stats["records_unchanged"] += 1
            return
        self.doc["assets"][record["asset_id"]] = record
        self.stats["records_added"] += 1

    def save(self, dry_run):
        if dry_run:
            return
        self.path.parent.mkdir(parents=True, exist_ok=True)
        fd, tmp = tempfile.mkstemp(dir=self.path.parent, prefix=".library-")
        with os.fdopen(fd, "w", encoding="utf-8") as out:
            json.dump(self.doc, out, indent=1, sort_keys=True)
            out.write("\n")
        os.replace(tmp, self.path)


def require_id(value, name):
    if not isinstance(value, str) or not ID.fullmatch(value):
        raise ValueError(f"{name}: invalid ID")


def stat_of(path):
    info = path.stat()
    return info.st_size, datetime.datetime.fromtimestamp(info.st_mtime, datetime.timezone.utc).replace(microsecond=0).isoformat()


def claims_by_feature(bundle_root):
    """docs/claims.json (capture station) uses feature codes like F10; map them with docs/feature_id_mapping.json."""
    claims, mapping = bundle_root / "docs" / "claims.json", bundle_root / "docs" / "feature_id_mapping.json"
    if not claims.is_file() or not mapping.is_file():
        return {}
    codes = json.loads(mapping.read_text(encoding="utf-8"))
    if not isinstance(codes, dict):
        return {}
    result = {}
    for claim in json.loads(claims.read_text(encoding="utf-8")):
        code = claim.get("feature")
        feature_id = codes.get(code)
        if isinstance(feature_id, str):
            result.setdefault(feature_id, []).append({"text": claim.get("claim"), "status": "reported_by_capture_station",
                                                      "verified_on": claim.get("verified_on", [])})
    return result


def ingest(args):
    manifest = Path(args.manifest)
    summary = validate(manifest)  # raises on traversal, symlinks, missing files, hash mismatch, bad approvals
    doc = json.loads(manifest.read_text(encoding="utf-8"))
    root = manifest.parent.resolve()
    lib = Library(args.vault, doc["product_id"])
    lib.scope(args.brand, args.owner)
    capture_id, stamp = doc["capture_id"], now()
    manifest_sha = file_digest(manifest)
    previous = lib.doc["captures"].get(capture_id)
    if previous and previous["manifest_sha256"] != manifest_sha:
        raise ValueError(f"capture {capture_id} was already imported from a different manifest; use a new capture_id")
    claim_texts = claims_by_feature(root)
    for persona in doc["personas"]:
        lib.doc["personas"][persona["id"]] = {**persona, "capture_id": capture_id}
    for feature in doc["features"]:
        lib.doc["features"][feature["id"]] = {
            "feature_id": feature["id"], "name": feature["name"], "status": feature["status"],
            "claim": feature["claim"], "evidence": feature["evidence"], "capture_id": capture_id,
            "app_version": doc["app_version"], "capture_station_claims": claim_texts.get(feature["id"], []),
            # Feature verification is not marketing approval. Only an owner decision sets this.
            "marketing_approval": lib.doc["features"].get(feature["id"], {}).get("marketing_approval", "pending"),
        }
    for finding in doc["findings"]:
        lib.doc["findings"][finding["id"]] = {**finding, "capture_id": capture_id}
    for asset in doc["assets"]:
        source = root / asset["path"]
        sha = asset["sha256"]
        blob = lib.store(source, sha, args.dry_run)
        size, mtime = stat_of(source)
        lib.provenance(sha, f"capture:{capture_id}/{asset['path']}", size, mtime)
        kind = asset["kind"]
        lib.put_asset({
            "asset_id": asset["id"], "product_id": doc["product_id"], "brand": args.brand, "owner": args.owner,
            "capture_id": capture_id, "app_version": doc["app_version"], "feature_id": asset["feature_id"],
            "persona_id": asset["persona_id"], "synthetic_data": asset["persona_id"] is not None,
            "kind": kind, "class": {"video": "recorded_footage", "screenshot": "screenshot"}.get(kind, kind),
            "origin": "original", "source_asset_id": None, "source_range": None,
            "sha256": sha, "source_sha256": sha, "size": size, "blob": blob, "original_path": asset["path"],
            "source_timestamp": mtime, "privacy": asset["privacy"], "approval": asset["approval"],
            "allowed_uses": uses_for(asset["approval"]),
            "supported_claims": [f["claim"] for f in doc["features"] if f["id"] == asset["feature_id"] and f["claim"]],
            "methods": METHODS.get(kind, []), "preview": blob if kind == "screenshot" else None, "imported_at": stamp,
        })
    for name in sorted(p.name for p in (root / "docs").glob("*") if p.is_file()) if (root / "docs").is_dir() else []:
        path = root / "docs" / name
        if path.is_symlink() or name.startswith("."):
            continue
        sha = file_digest(path)
        lib.store(path, sha, args.dry_run)
        lib.provenance(sha, f"capture:{capture_id}/docs/{name}", *stat_of(path))
    lib.doc["captures"][capture_id] = previous or {
        "capture_id": capture_id, "app_version": doc["app_version"], "manifest_sha256": manifest_sha,
        "manifest_blob": lib.store(manifest, manifest_sha, args.dry_run), "imported_at": stamp, "summary": summary,
    }
    lib.provenance(manifest_sha, f"capture:{capture_id}/manifest.json", *stat_of(manifest))
    lib.save(args.dry_run)
    return {"product_id": doc["product_id"], "capture_id": capture_id, "validated": summary, **lib.stats,
            "library": str(lib.path), "dry_run": args.dry_run}


def sources(args):
    """Import extra originals listed in a spec file (paths outside Git, never committed).

    spec: {"product_id": ..., "capture_id": ..., "app_version": ..., "items": [
             {"id": ..., "path": "/abs/file", "kind": "video|image", "class": "recorded_footage|brand_mark",
              "feature_id": null, "note": "..."}]}
    """
    spec = json.loads(Path(args.spec).read_text(encoding="utf-8"))
    lib = Library(args.vault, spec["product_id"])
    lib.scope(args.brand, args.owner)
    require_id(spec["capture_id"], "capture_id")
    stamp = now()
    for item in spec["items"]:
        require_id(item["id"], "asset id")
        if item["class"] not in CLASSES:
            raise ValueError(f"{item['id']}: unknown class")
        if item.get("feature_id") and item["feature_id"] not in lib.doc["features"]:
            raise ValueError(f"{item['id']}: unknown feature {item['feature_id']}")
        path = Path(item["path"])
        if path.is_symlink() or not path.is_file():
            raise ValueError(f"{item['id']}: missing file or symlink")
        sha = file_digest(path)
        if item.get("sha256") and item["sha256"] != sha:
            raise ValueError(f"{item['id']}: sha256 mismatch")
        blob = lib.store(path, sha, args.dry_run)
        size, mtime = stat_of(path)
        lib.provenance(sha, f"{spec['capture_id']}:{path.name}", size, mtime)
        lib.put_asset({
            "asset_id": item["id"], "product_id": spec["product_id"], "brand": args.brand, "owner": args.owner,
            "capture_id": spec["capture_id"], "app_version": spec.get("app_version"), "feature_id": item.get("feature_id"),
            "persona_id": None, "synthetic_data": False, "kind": item["kind"], "class": item["class"],
            "origin": "original", "source_asset_id": None, "source_range": None, "sha256": sha, "source_sha256": sha,
            "size": size, "blob": blob, "original_path": path.name, "source_timestamp": mtime,
            # Owner recordings come from a real account: privacy has not been reviewed frame by frame.
            "privacy": item.get("privacy", "pending_review"), "approval": "review_required", "allowed_uses": ["test"],
            "supported_claims": [], "methods": METHODS.get(item["kind"], []), "preview": blob if item["kind"] == "image" else None,
            "note": item.get("note"), "imported_at": stamp,
        })
    lib.save(args.dry_run)
    return {"product_id": spec["product_id"], "capture_id": spec["capture_id"], **lib.stats, "dry_run": args.dry_run}


def derive(args):
    lib = Library(args.vault, args.product)
    source = lib.doc["assets"].get(args.source)
    if not source:
        raise ValueError(f"unknown source asset {args.source}")
    require_id(args.id, "asset id")
    if args.cls not in CLASSES or not args.cls.startswith(("derived_", "reconstructed_")):
        raise ValueError("derived assets must use a derived_* or reconstructed_* class")
    path = Path(args.file)
    if path.is_symlink() or not path.is_file():
        raise ValueError("missing derived file")
    sha = file_digest(path)
    blob = lib.store(path, sha, False)
    size, mtime = stat_of(path)
    kind = "video" if path.suffix.lower() in (".mp4", ".mov", ".webm") else "image" if path.suffix.lower() in (".png", ".jpg", ".jpeg", ".webp") else "document"
    lib.put_asset({
        **{k: source[k] for k in ("product_id", "brand", "owner", "capture_id", "app_version", "persona_id", "synthetic_data", "privacy")},
        "asset_id": args.id, "feature_id": args.feature or source["feature_id"], "kind": kind, "class": args.cls,
        "origin": "derived", "source_asset_id": source["asset_id"], "source_sha256": source["sha256"],
        "source_range": args.range, "sha256": sha, "size": size, "blob": blob, "original_path": None,
        "source_timestamp": source["source_timestamp"],
        # A derivative can never be more permitted than its source.
        "approval": source["approval"], "allowed_uses": list(source["allowed_uses"]),
        "supported_claims": source["supported_claims"], "methods": METHODS.get(kind, []),
        "preview": blob if kind == "image" else None, "note": args.note, "imported_at": now(),
    })
    lib.save(False)
    return {"asset_id": args.id, "sha256": sha, "blob": blob, **lib.stats}


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest="command", required=True)
    a = sub.add_parser("ingest")
    a.add_argument("--manifest", required=True)
    b = sub.add_parser("sources")
    b.add_argument("--spec", required=True)
    for p in (a, b):
        p.add_argument("--vault", required=True)
        p.add_argument("--brand", required=True)
        p.add_argument("--owner", required=True)
        p.add_argument("--dry-run", action="store_true")
    c = sub.add_parser("derive")
    for name in ("--vault", "--product", "--source", "--id", "--file"):
        c.add_argument(name, required=True)
    c.add_argument("--class", dest="cls", required=True)
    c.add_argument("--range")
    c.add_argument("--note")
    c.add_argument("--feature")
    args = parser.parse_args(argv)
    result = {"ingest": ingest, "sources": sources, "derive": derive}[args.command](args)
    print(json.dumps(result, sort_keys=True))


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, TypeError, PermissionError) as exc:
        print(f"REJECTED: {exc}", file=sys.stderr)
        sys.exit(1)
