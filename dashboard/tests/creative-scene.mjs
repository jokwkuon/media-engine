import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { jobs } from "../production/catalog.mjs";
import { validateScene } from "../production/creative/scene/manifest.mjs";
import { categories, improves, repairScene, reviewGate, validateReview } from "../production/creative/scene/quality.mjs";
import { renderScene, run } from "../production/creative/scene/render.mjs";

const visual = process.argv.includes("--render");
const full = process.argv.includes("--native");
const root = resolve(process.argv.find(arg => arg.startsWith("--output="))?.slice(9) || "production-output/v22-tests");
const output = visual ? await mkdir(root, { recursive: true, mode: 0o700 })
  .then(() => mkdtemp(join(root, "integration-"))) : null;
const location = "fixture.blend";
const sha256 = buffer => createHash("sha256").update(buffer).digest("hex");
if (visual) {
  await run(process.env.MEDIA_BLENDER || "blender", ["-b", "--factory-startup", "--python-exit-code", "1",
    "--python", resolve("tests/fixtures/scene-rig.py"), "--", join(output, location)], { timeout: 120000 });
}
const provenance = { location, description: "Mechanical fixture", sha256: visual ? sha256(await readFile(join(output, location))) : "a".repeat(64),
  author: "Media Engine contributors", origin: "https://github.com/jokwkuon/media-engine", license: "CC0-1.0",
  licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/", attribution: "",
  version: "1", permittedUses: ["test"], redistribution: "CC0 fixture assets" };
const samples = 960;
const wave = Buffer.alloc(44 + samples * 2);
wave.write("RIFF", 0);
wave.writeUInt32LE(wave.length - 8, 4);
wave.write("WAVEfmt ", 8);
wave.writeUInt32LE(16, 16);
wave.writeUInt16LE(1, 20);
wave.writeUInt16LE(1, 22);
wave.writeUInt32LE(48000, 24);
wave.writeUInt32LE(96000, 28);
wave.writeUInt16LE(2, 32);
wave.writeUInt16LE(16, 34);
wave.write("data", 36);
wave.writeUInt32LE(samples * 2, 40);
for (let i = 0; i < samples; i++) wave.writeInt16LE(Math.round((i % 2 ? -1 : 1) * 6000 * (1 - i / samples)), 44 + 2 * i);
const registry = { version: 1, assets: {
  room: { ...provenance, kind: "environment", collection: "Environment" },
  softbox: { ...provenance, kind: "lighting", collection: "Lighting" },
  lever: { ...provenance, kind: "character", collection: "Fixture", armature: "FixtureRig", rig: "lever-rig" },
  swing: { ...provenance, kind: "action", action: "Swing", rig: "lever-rig", verifiedPhases: { peak: 6 } },
  hold: { ...provenance, kind: "action", action: "Hold", rig: "lever-rig", verifiedPhases: {} },
  weight: { ...provenance, kind: "prop", collection: "Counterweight" },
  click: { ...provenance, kind: "sound", description: "Synthetic test impulse", location: "click.wav", sha256: sha256(wave) }
} };
const position = [0, 0, 0];
const actor = { id: "left", asset: "lever", position: [-0.45, 0, 0], yaw: 0, action: "swing", actionStart: 0, rate: 1, expressions: [] };
const shot = { id: "opening", renderer: "blender", frames: 12, intent: "Show synchronized levers",
  phases: [{ id: "peak", frame: 6 }], overlays: [{ start: 6, end: 12, text: "Peak", anchor: "top", phase: "peak" }],
  sound: [{ frame: 6, asset: "click", phase: "peak" }], transition: "cut", environment: "room", lighting: "softbox", materialPreset: "as-authored",
  actors: [actor, { ...actor, id: "right", position: [0.45, 0, 0], action: "hold" }],
  props: [{ id: "attached-weight", asset: "weight", position, yaw: 0,
    attachment: { actor: "left", bone: "Lever", offset: [0, 0, 0] } },
    { id: "moving-weight", asset: "weight", position: [0, 0.4, 0], yaw: 0, motion: [
      { frame: 0, position: [0, 0.4, 0], rotationDegrees: [0, 0, 0] },
      { frame: 6, position: [0, 0.4, 0.25], rotationDegrees: [0, 0, 15] }
    ] }],
  camera: { lens: 42, keys: [{ frame: 0, position: [2, -3, 2], target: [0, 0, 0.55] }] } };
const scene = { version: "2.2", title: "Counterweight", premise: "Two mechanical levers", editorialIntent: "Show one lever turning",
  width: 1080, height: 1920, fps: 30, evidence: [], shots: [shot, { ...shot, id: "detail", frames: 15, overlays: [] }] };
assert.deepEqual(validateScene(scene, registry, "test"), scene);
const moving = shot.props[1];
const withProp = prop => ({ ...scene, shots: [{ ...shot, props: [prop] }] });
assert.throws(() => validateScene(withProp({ ...moving, attachment: shot.props[0].attachment }), registry, "test"), /bone-attached/);
assert.throws(() => validateScene(withProp({ ...moving, motion: moving.motion.map(key => ({ ...key, frame: 0 })) }), registry, "test"), /keys must increase/);
assert.throws(() => validateScene(withProp({ ...moving, motion: [moving.motion[0], { ...moving.motion[1], frame: 12 }] }), registry, "test"), /outside shot/);

assert.throws(() => validateScene(scene, registry), /unavailable/);
assert.throws(() => validateScene({ ...scene, command: "blender" }, registry, "test"));
assert.throws(() => validateScene({ ...scene, shots: [{ ...shot, lighting: "absent" }] }, registry, "test"), /unavailable/);
assert.throws(() => validateScene({ ...scene, shots: [{ ...shot, overlays: [{ ...shot.overlays[0], start: 5 }] }] },
  registry, "test"), /phase/);
const study = jobs.find(job => job.id === "rest-clock").evidence;
const studyScene = { ...scene, evidence: [study.url], shots: [{ ...shot, overlays: [{
  start: 0, end: 12, anchor: "bottom", text: study.finding, study: { source: study.url, field: "finding" }
}] }] };
assert.deepEqual(validateScene(studyScene, registry, "test", new Set([study.url])), studyScene);
assert.throws(() => validateScene(studyScene, registry, "test"), /Unapproved evidence/);
assert.throws(() => validateScene({ ...studyScene, shots: [{ ...studyScene.shots[0],
  overlays: [{ ...studyScene.shots[0].overlays[0], text: "The effect was 25 percent." }]
}] }, registry, "test", new Set([study.url])), /approved wording/);
const clean = validateReview({ findings: categories.map(category => ({
  category, severity: "major", status: "pass", expected: "Visible", observed: "Visible",
  firstFrame: 0, lastFrame: 11, asset: "left", repairTarget: "camera"
})) }, 12);
const defect = (category, status, severity) => ({ findings: clean.findings.map(item =>
  item.category === category ? { ...item, status, severity } : item) });
assert(reviewGate([clean]));
assert(!reviewGate([defect("contact", "uncertain", "critical")]));
assert(!reviewGate([defect("contact", "fail", "critical")]));
assert(improves(defect("contact", "fail", "critical"), clean));
assert(!improves(defect("contact", "fail", "critical"), defect("lighting", "fail", "minor")));
assert(!improves(defect("contact", "fail", "critical"), defect("contact", "not-applicable", "major")));
const revised = repairScene(scene, [{ operation: "camera", shotId: "opening", value: {
  lens: 55, keys: [{ frame: 0, position: [-2, -3, 2], target: [0, 0, 0.55] }]
} }], registry, "test");
assert.deepEqual(scene.shots[1], revised.shots[1]);
if (visual) {
  await writeFile(join(output, "click.wav"), wave);
  await writeFile(join(output, "registry.json"), JSON.stringify(registry, null, 2) + "\n");
  await writeFile(join(output, "source.json"), JSON.stringify(scene, null, 2) + "\n");
  const settings = { registry, use: "test", assetRoot: output, output, scale: full ? 100 : 25, samples: 2 };
  const first = await renderScene(scene, settings);
  const second = await renderScene(revised, settings);
  const geometry = async result => JSON.parse(await readFile(join(dirname(result.shots[0].path), "geometry.json"), "utf8"));
  const originalGeometry = await geometry(first);
  const repairedGeometry = await geometry(second);
  assert.deepEqual(Object.keys(originalGeometry[0].bones), ["left", "right"]);
  const [start, peak] = originalGeometry;
  assert.equal(peak.frame, 6);
  assert.deepEqual(start.bones.right.Lever, peak.bones.right.Lever);
  assert.notDeepEqual(start.bones.left.Lever.tail, peak.bones.left.Lever.tail);
  assert.notDeepEqual(start.equipment["attached-weight"], peak.equipment["attached-weight"]);
  assert.notDeepEqual(start.equipment["moving-weight"], peak.equipment["moving-weight"]);
  assert.notDeepEqual(originalGeometry[0].camera, repairedGeometry[0].camera);
  const { stdout: pcm } = await run(process.env.MEDIA_FFMPEG || "ffmpeg", ["-nostdin", "-v", "error", "-i",
    join(dirname(first.shots[0].path), "mix.wav"), "-ac", "1", "-ar", "48000", "-f", "s16le", "-"],
  { encoding: "buffer" });
  let onset = 0;
  while (onset * 2 < pcm.length && Math.abs(pcm.readInt16LE(onset * 2)) < 100) onset++;
  assert.equal(onset, 6 * 1600);
  assert(second.shots[1].reused);
  assert.equal(second.shots[1].sha256, first.shots[1].sha256);
  assert(!second.shots[0].reused);
  assert.notEqual(second.shots[0].sha256, first.shots[0].sha256);
  await assert.rejects(renderScene(scene, { ...settings, assetRoot: root }), /ENOENT/);
  await writeFile(join(output, "result.json"), JSON.stringify({ first, second }, null, 2) + "\n");
}
console.log(JSON.stringify({ output, visual, full, status: "passed" }));
