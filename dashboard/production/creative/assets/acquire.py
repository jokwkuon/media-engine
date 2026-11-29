"""Verify pinned local source bytes or recover missing files by explicit request."""
import argparse
import hashlib
import json
from os import link
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.request import urlopen
from shutil import copyfileobj


def verify(path, expected):
    with path.open("rb") as file:
        actual = hashlib.file_digest(file, "sha256").hexdigest()
    if actual != expected:
        raise ValueError(f"SHA-256 mismatch: {path}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("asset_root", type=Path)
    parser.add_argument("--download", action="store_true")
    args = parser.parse_args()
    root = args.asset_root.resolve()
    lock = Path(__file__).resolve().parent.parent / "evidence/v24/source-lock.json"
    records = json.loads(lock.read_text())
    for item in records:
        path = (root / item["path"]).resolve()
        if not path.is_relative_to(root):
            raise ValueError(f"Source path outside the vault: {path}")
        if not path.exists() and args.download:
            path.parent.mkdir(parents=True, exist_ok=True)
            with NamedTemporaryFile(dir=path.parent) as temporary:
                with urlopen(item["url"], timeout=90) as response:
                    copyfileobj(response, temporary)
                temporary.flush()
                verify(Path(temporary.name), item["sha256"])
                link(temporary.name, path)
        verify(path, item["sha256"])
    print(f"Verified {len(records)} pinned source files")


if __name__ == "__main__":
    main()
