"""Adversarial tests for the ingestion adapter. Synthetic fixtures only; no real capture data."""
import hashlib
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import ingest  # noqa: E402

OWNER = "00000000-0000-4000-8000-000000000001"


def sha(data):
    return hashlib.sha256(data).hexdigest()


class IngestTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.base = Path(tmp.name)
        self.bundle = self.base / "bundle"
        self.vault = self.base / "vault"
        (self.bundle / "assets").mkdir(parents=True)
        self.files = {"clip": b"synthetic video bytes", "shot": b"synthetic png bytes"}
        for name, data in self.files.items():
            (self.bundle / "assets" / f"{name}.bin").write_bytes(data)
        self.doc = {
            "schema_version": 1, "product_id": "demo_product", "app_version": "1.0 (1)", "capture_id": "cap_one",
            "personas": [{"id": "persona_a", "description": "Synthetic persona", "synthetic": True}],
            "features": [{"id": "feat_a", "name": "Feature A", "status": "verified", "claim": None, "evidence": ["clip", "shot"]}],
            "assets": [
                {"id": "clip", "feature_id": "feat_a", "persona_id": "persona_a", "path": "assets/clip.bin",
                 "sha256": sha(self.files["clip"]), "kind": "video", "privacy": "reviewed", "approval": "review_required"},
                {"id": "shot", "feature_id": "feat_a", "persona_id": None, "path": "assets/shot.bin",
                 "sha256": sha(self.files["shot"]), "kind": "screenshot", "privacy": "reviewed", "approval": "review_required"},
            ],
            "findings": [],
        }

    def run_ingest(self, owner=OWNER, brand="demo_brand", dry_run=False):
        manifest = self.bundle / "manifest.json"
        manifest.write_text(json.dumps(self.doc))

        return ingest.ingest(ingest.argparse.Namespace(vault=str(self.vault), manifest=str(manifest), brand=brand,
                                                       owner=owner, dry_run=dry_run))

    def library(self):
        return json.loads((self.vault / "products" / "demo_product" / "library.json").read_text())

    def test_import_and_reimport_without_duplicates(self):
        first = self.run_ingest()
        self.assertEqual((first["records_added"], first["copied"]), (2, 3))  # 2 assets + manifest blob
        second = self.run_ingest()
        self.assertEqual((second["records_added"], second["copied"]), (0, 0))
        self.assertEqual(second["records_unchanged"], 2)
        blobs = [p for p in (self.vault / "blobs").rglob("*") if p.is_file()]
        self.assertEqual(len(blobs), 3)
        lib = self.library()
        self.assertEqual(set(lib["assets"]), {"clip", "shot"})

    def test_review_required_is_preserved_and_test_only(self):
        self.run_ingest()
        clip = self.library()["assets"]["clip"]
        self.assertEqual(clip["approval"], "review_required")
        self.assertEqual(clip["allowed_uses"], ["test"])
        self.assertEqual(self.library()["features"]["feat_a"]["marketing_approval"], "pending")

    def test_corrupted_file_rejected(self):
        (self.bundle / "assets" / "clip.bin").write_bytes(b"tampered")
        with self.assertRaisesRegex(ValueError, "hash mismatch"):
            self.run_ingest()
        self.assertFalse((self.vault / "products").exists())

    def test_missing_asset_rejected(self):
        (self.bundle / "assets" / "shot.bin").unlink()
        with self.assertRaisesRegex(ValueError, "missing"):
            self.run_ingest()

    def test_path_traversal_rejected(self):
        outside = self.base / "outside.bin"
        outside.write_bytes(self.files["clip"])
        self.doc["assets"][0]["path"] = "../outside.bin"
        with self.assertRaisesRegex(ValueError, "unsafe asset path"):
            self.run_ingest()

    def test_symlink_rejected(self):
        os.unlink(self.bundle / "assets" / "clip.bin")
        target = self.base / "real.bin"
        target.write_bytes(self.files["clip"])
        os.symlink(target, self.bundle / "assets" / "clip.bin")
        with self.assertRaisesRegex(ValueError, "symlink"):
            self.run_ingest()

    def test_cross_owner_and_cross_brand_rejected(self):
        self.run_ingest()
        with self.assertRaises(PermissionError):
            self.run_ingest(owner="someone-else")
        with self.assertRaises(PermissionError):
            self.run_ingest(brand="other_brand")

    def test_changed_evidence_needs_new_capture(self):
        self.run_ingest()
        self.files["clip"] = b"different take"
        (self.bundle / "assets" / "clip.bin").write_bytes(self.files["clip"])
        self.doc["assets"][0]["sha256"] = sha(self.files["clip"])
        with self.assertRaisesRegex(ValueError, "different manifest"):
            self.run_ingest()

    def test_dry_run_writes_nothing(self):
        self.run_ingest(dry_run=True)
        self.assertFalse(self.vault.exists())

    def test_derived_asset_keeps_source_and_cannot_widen_uses(self):
        self.run_ingest()
        frame = self.base / "frame.png"
        frame.write_bytes(b"derived frame")
        ingest.derive(ingest.argparse.Namespace(vault=str(self.vault), product="demo_product", source="clip", id="clip_frame",
                                                file=str(frame), cls="derived_frame", range="1.0-1.0", note=None, feature=None))
        record = self.library()["assets"]["clip_frame"]
        self.assertEqual(record["source_asset_id"], "clip")
        self.assertEqual(record["source_sha256"], sha(b"synthetic video bytes"))
        self.assertEqual(record["allowed_uses"], ["test"])
        self.assertEqual(record["origin"], "derived")
        with self.assertRaisesRegex(ValueError, "derived"):
            ingest.derive(ingest.argparse.Namespace(vault=str(self.vault), product="demo_product", source="clip", id="x",
                                                    file=str(frame), cls="screenshot", range=None, note=None, feature=None))


if __name__ == "__main__":
    unittest.main()
