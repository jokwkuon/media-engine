"""Collect the 12 reviewed job revisions as a portable, static media gallery."""
import html
import json
import shutil
import sys
from pathlib import Path

source, log, destination = map(Path, sys.argv[1:])
completed = [entry for line in log.read_text().splitlines()
             if (entry := json.loads(line)).get("status") == "technical-pass"]
if len(completed) != 12 or len({entry["job"] for entry in completed}) != 12:
    raise SystemExit("Expected twelve distinct completed videos")
destination.mkdir(exist_ok=True, parents=True)
cards = []
for entry in completed:
    job = entry["job"]
    original = source / job / entry["revision"]
    target = destination / job
    target.mkdir(exist_ok=True)
    for name in ("video.mp4", "contact.jpg", "manifest.json", "quality.json", "state.json"):
        shutil.copyfile(original / name, target / name)
    manifest = json.loads((target / "manifest.json").read_text())
    brand = html.escape(manifest["brand"])
    title = html.escape(manifest["scenes"][0]["heading"])
    cards.append(f"""<article>
      <p>{brand}</p>
      <h2>{title}</h2>
      <video controls playsinline preload="none" poster="{job}/contact.jpg" src="{job}/video.mp4"></video>
      <nav><a href="{job}/video.mp4" download>Download</a>
      <a href="{job}/contact.jpg">Contact sheet</a>
      <a href="{job}/manifest.json">Manifest</a>
      <a href="{job}/quality.json">Quality</a></nav>
    </article>""")
(destination / "index.html").write_text("""<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Media Engine V2 · Prototype gallery</title>
<style>
  body { background: #171a1b; color: #f0efe8; font: 1rem system-ui; margin: 5vw auto; max-width: 84rem; padding: 0 1rem; }
  h1 { font-size: clamp(2rem, 6vw, 5rem); margin: .35em 0; }
  main { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr)); gap: 1.5rem; }
  article { padding: 1rem; background: #222728; border-radius: 1rem; }
  article p { color: #b7d1bb; margin: .2rem 0; }
  article h2 { font-size: 1.2rem; margin: 0 0 1rem; }
  video { width: 100%; aspect-ratio: 9/16; object-fit: contain; background: #141616; }
  nav { display: flex; flex-wrap: wrap; gap: .5rem 1rem; margin: .8rem 0 0; }
  a { color: #c2f2cf; }
</style>
<h1>Prototype gallery</h1>
<main>
""" + "\n".join(cards) + "\n</main>\n")
