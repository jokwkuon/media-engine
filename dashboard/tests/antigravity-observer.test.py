import hashlib
import importlib.util
import tempfile
import unittest
from pathlib import Path

path = Path(__file__).resolve().parents[1] / "production" / "creative" / "antigravity-observer.py"
spec = importlib.util.spec_from_file_location("observer", path)
observer = importlib.util.module_from_spec(spec)
spec.loader.exec_module(observer)

class ObserverTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        data = b"fixture bytes, not an actual image"
        (self.root / "sample.jpg").write_bytes(data)
        self.request = {"referenceHash": "a" * 64, "durationSeconds": 2, "model": "qwen3-vl:8b", "samples": [{"id": "s1", "path": "sample.jpg", "seconds": 1, "sha256": hashlib.sha256(data).hexdigest()}]}
    def test_preflight_no_sdk(self):
        plan = observer.prepare(self.root, self.request)
        self.assertEqual(plan["samples"][0]["id"], "s1")
    def test_reject_hash_and_path(self):
        self.request["samples"][0]["sha256"] = "b" * 64
        with self.assertRaises(ValueError):
            observer.prepare(self.root, self.request)
        self.request["samples"][0]["path"] = "../sample.jpg"
        with self.assertRaises(ValueError):
            observer.prepare(self.root, self.request)
    def test_output_remains_unverified(self):
        plan = observer.prepare(self.root, self.request)
        result = observer.normalize(plan, {"observations": [{"sampleId": "s1", "kind": "composition", "description": "test"}], "unknowns": []})
        self.assertFalse(result["approved"])
        self.assertEqual(result["observations"][0]["evidence"], "inferred")
        with self.assertRaises(ValueError):
            observer.normalize(plan, {"observations": [{"sampleId": "unknown", "kind": "composition", "description": "test"}], "unknowns": []})

if __name__ == "__main__":
    unittest.main()
