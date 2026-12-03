"""Compare decoded clean scenes with synthetic failures, without publishing anything."""
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from render import inspect, run

clean, injected = map(Path, sys.argv[1:3])
cases = [("clean", clean, []), ("black", injected, ["black", "freeze"])]
with tempfile.TemporaryDirectory() as work:
    work = Path(work)
    frozen = work / "freeze.mp4"
    clipped = work / "clip.mp4"
    corrupt = work / "corrupt.mp4"
    run(["-y", "-i", str(clean), "-vf", "trim=end_frame=1,tpad=stop_mode=clone:stop=89",
         "-c:v", "libx264", "-c:a", "copy", str(frozen)])
    run(["-y", "-i", str(clean), "-af", "volume=30dB", "-c:v", "copy", str(clipped)])
    shutil.copyfile(clean, corrupt)
    with corrupt.open("r+b") as out:
        out.truncate(corrupt.stat().st_size // 2)
    cases += [("frozen", frozen, ["freeze"]), ("clipped", clipped, ["audio-missing-or-clipped"]),
              ("truncated", corrupt, ["decode-error"])]
    results = []
    for name, path, expected in cases:
        try:
            report = inspect(path)
        except subprocess.CalledProcessError:
            report = {"findings": [{"kind": "decode-error"}]}
        kinds = {f["kind"] for f in report["findings"]}
        passed = not kinds if not expected else set(expected) <= kinds
        results.append(dict(case=name, expected=expected, kinds=sorted(kinds), matched=passed, report=report))
    print(json.dumps(results, indent=2))
    sys.exit(any(not result["matched"] for result in results))
