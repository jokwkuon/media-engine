import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { renderScene, run } from "../production/creative/scene/render.mjs";

const root = await mkdtemp(join(tmpdir(), "media-engine-audio-"));
const ffmpeg = process.env.MEDIA_FFMPEG || "ffmpeg";
const path = join(root, "source.mp4");
const cue = join(root, "cue.wav");
await run(ffmpeg, ["-v", "error", "-f", "lavfi", "-i", "color=c=blue:s=1080x1920:r=30:d=1",
  "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000:duration=1",
  "-af", "volume=enable='lt(t,0.5)':volume=0", "-c:v", "libx264", "-threads", "2",
  "-pix_fmt", "yuv420p", "-c:a", "aac", path]);
await run(ffmpeg, ["-v", "error", "-f", "lavfi", "-i", "sine=frequency=880:sample_rate=48000:duration=0.1", cue]);
const provenance = {
  description: "Synthetic audio fixture", author: "Media Engine contributors",
  origin: "https://example.test/fixture", license: "CC0-1.0",
  licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/", attribution: "",
  version: "1", permittedUses: ["test"], redistribution: "CC0 fixture assets",
};
const checksum = async file => createHash("sha256").update(await readFile(file)).digest("hex");
const registry = { version: 1, assets: {
  clip: { ...provenance, location: "source.mp4", sha256: await checksum(path), kind: "licensed-footage", availableFrames: 30 },
  cue: { ...provenance, location: "cue.wav", sha256: await checksum(cue), kind: "sound" },
} };
const shot = {
  id: "opening", renderer: "licensed-footage", asset: "clip", inFrame: 16,
  frames: 12, intent: "Test source audio after trimming", phases: [], overlays: [], sound: [],
  transition: "cut",
};
const scene = {
  version: "2.2", title: "Audio fixture", premise: "Clip trimming", editorialIntent: "Measure audio",
  width: 1080, height: 1920, fps: 30, evidence: [],
};
const render = attributes => renderScene({ ...scene, shots: [{ ...shot, ...attributes }] }, {
  registry, use: "test", assetRoot: root, output: root,
});
const preserved = await render({});
assert.equal(preserved.shots[0].audioPolicy, "preserve-source");
assert.ok(preserved.shots[0].audioPeakDbfs > -30);
assert.equal((await render({})).shots[0].reused, true);
await assert.rejects(render({ inFrame: 0 }), /exported audio is silent/i);
const silence = await render({ audioPolicy: "intentional-silence" });
assert.equal(silence.shots[0].audioPeakDbfs, null);
const mixed = await render({ inFrame: 0, audioPolicy: "preserve-source-and-mix-cues", sound: [{ frame: 2, asset: "cue" }] });
assert.ok(mixed.shots[0].audioPeakDbfs > -30);
console.log("FFmpeg clip audio preservation, trim selection, cue mixing, silence and checkpoint reuse passed.");
