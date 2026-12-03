import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { renderScene, run } from "../scene/render.mjs";

const [directory, mode, suffix = "01"] = process.argv.slice(2);
if (!directory || !["still", "native"].includes(mode) || !["01", "02"].includes(suffix)) {
  throw Error("Usage: node render-bench-review.mjs ASSET_ROOT still|native [01|02]");
}
const root = resolve(directory);
const read = async name => JSON.parse(await readFile(join(root, name), "utf8"));
const [base, bench, prep] = await Promise.all(["registry.json", "bench-registry.json", "bench-preparation.json"].map(read));
const registry = { version: 1, assets: { ...base.assets, ...bench.assets } };
const asset = `rocketbox-sports-male-${suffix}-bench`;
const frames = mode === "native" ? prep.frames : 12;
const motion = prep.wrists[asset].flatMap(({ left, right }, frame) => {
  if (frame >= frames || (frame % 2 && frame !== frames - 1)) return [];
  const position = left.map((value, axis) => (value + right[axis]) / 2);
  position[2] += 0.035;
  const yaw = Math.atan2(left[1] - right[1], left[0] - right[0]) * 180 / Math.PI;
  return [{ frame, position, rotationDegrees: [0, 0, yaw] }];
});
const manifest = {
  version: "2.2", title: "Captured bench press review",
  premise: "Inspect one loaded interval of the recorded press",
  editorialIntent: "Review bilateral grip, pad support and foot placement from the foot end",
  width: 1080, height: 1920, fps: 30, evidence: [],
  shots: [{
    id: "bench-review", renderer: "blender", frames, intent: "Review the repeating loaded portion of the take",
    environment: "walk-review-floor", lighting: "walk-review-lights", materialPreset: "as-authored",
    actors: [{ id: "athlete", asset, action: asset + "-action",
      position: [0, 0, 0], yaw: 0, actionStart: 0, rate: 1, expressions: [] }],
    props: [
      { id: "bench", asset: "bench-review-flat-bench", position: [0, 0, 0], yaw: 0 },
      { id: "rack", asset: "bench-review-power-rack", position: [0, 1.19, 0], yaw: 0 },
      { id: "bar", asset: "bench-review-loaded-barbell", position: motion[0].position, yaw: 0, motion,
        contacts: [["left", 0.369], ["right", -0.369]].map(([side, x]) => ({
          actor: "athlete", control: side + "-grip", offset: [x, 0, -0.035], start: 0, end: frames, tolerance: 0.012,
        })) },
    ],
    camera: { lens: 33, keys: [{ frame: 0, position: [1.80, -3.35, 1.64], target: [0, 0.02, 0.71] }] },
    phases: [], overlays: [], sound: [], transition: "cut",
  }],
};
const result = await renderScene(manifest, {
  registry, assetRoot: root, output: join(root, "bench-review", suffix, mode), use: "test",
  scale: mode === "native" ? 100 : 25, samples: mode === "native" ? 8 : 4,
});
await run(process.env.MEDIA_FFMPEG || "ffmpeg", ["-nostdin", "-v", "error", "-i", result.video, "-f", "null", "-"]);
console.log(JSON.stringify({ ...result, fullDecode: true }, null, 2));
