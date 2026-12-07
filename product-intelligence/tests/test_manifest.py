import copy
import hashlib
import importlib.util
import json
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("validator", ROOT / "validate.py")
validator = importlib.util.module_from_spec(spec)
spec.loader.exec_module(validator)

class ManifestTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.doc = json.loads((ROOT / "examples/manifest.json").read_text())
        self.path = self.root / "manifest.json"

    def check(self):
        self.path.write_text(json.dumps(self.doc))
        return validator.validate(self.path)

    def asset(self):
        data = b"synthetic evidence fixture"
        (self.root / "evidence.txt").write_bytes(data)
        self.doc["assets"] = [dict(id="a", feature_id="example_feature", persona_id=None,
            path="evidence.txt", sha256=hashlib.sha256(data).hexdigest(), kind="document",
            privacy="reviewed", approval="approved")]
        self.doc["features"][0].update(status="verified", claim="Synthetic test claim", evidence=["a"])

    def test_empty_scaffold(self):
        self.assertEqual(self.check()["assets"], 0)

    def test_evidence(self):
        self.asset()
        self.assertEqual(self.check()["approved_assets"], 1)

    def test_hash_mismatch(self):
        self.asset()
        (self.root / "evidence.txt").write_text("changed")
        with self.assertRaises(ValueError):
            self.check()

    def test_traversal(self):
        self.asset()
        self.doc["assets"][0]["path"] = "../evidence.txt"
        with self.assertRaises(ValueError):
            self.check()

    def test_privacy_gate(self):
        self.asset()
        self.doc["assets"][0]["privacy"] = "private"
        with self.assertRaises(ValueError):
            self.check()

    def test_claim_without_approval(self):
        self.asset()
        self.doc["assets"][0]["approval"] = "review_required"
        with self.assertRaises(ValueError):
            self.check()

    def test_unverified_claim(self):
        self.doc["features"][0]["claim"] = "unsupported"
        with self.assertRaises(ValueError):
            self.check()

    def test_duplicate_id(self):
        self.doc["features"].append(copy.deepcopy(self.doc["features"][0]))
        with self.assertRaises(ValueError):
            self.check()

    def test_reproduced_finding_needs_evidence(self):
        self.doc["findings"][0]["status"] = "reproduced"
        with self.assertRaises(ValueError):
            self.check()

if __name__ == "__main__":
    unittest.main()
