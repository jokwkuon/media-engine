import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { createHash } from "node:crypto";
import { renderScene } from "../production/creative/scene/render.mjs";

const parent = resolve("production-output/v22-hyperframes");
await mkdir(parent, { recursive: true, mode: 0o700 });
const root = await mkdtemp(join(parent, "integration-"));
const html = `<!doctype html><html><head><style>
body{margin:0;background:#223344}
main{width:1080px;height:1920px;display:grid;place-items:center;color:#fff;font-size:80px}
</style></head><body>
<main id="root" data-composition-id="root" data-width="1080" data-height="1920" data-start="0" data-duration="0.6" data-fps="30">
<span>HyperFrames adapter fixture</span>
</main></body></html>`;
await writeFile(join(root, "fixture.html"), html);
const asset = { kind: "hyperframes", format: "html", description: "Test graphic", location: "fixture.html",
  sha256: createHash("sha256").update(html).digest("hex"), origin: "https://github.com/jokwkuon/media-engine",
  author: "Media Engine contributors", license: "CC0-1.0", licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
  attribution: "", version: "1", permittedUses: ["test"], redistribution: "Fixture" };
const shot = { id: "graphic", renderer: "hyperframes", asset: "fixture", inFrame: 0, frames: 12,
  intent: "Verify approved local HTML rendering", phases: [], overlays: [], sound: [], transition: "cut" };
const scene = { version: "2.2", title: "HTML fixture", premise: "Test graphic", editorialIntent: "Render approved local HTML",
  width: 1080, height: 1920, fps: 30, evidence: [], shots: [shot] };
const result = await renderScene(scene, { registry: { version: 1, assets: { fixture: asset } }, assetRoot: root, output: root, use: "test" });
assert.equal(result.shots[0].renderer, "hyperframes");
assert.equal(result.shots[0].frames, 12);
console.log(JSON.stringify(result));
