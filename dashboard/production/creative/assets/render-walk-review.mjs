import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { renderScene, run } from "../scene/render.mjs";

const [directory, mode] = process.argv.slice(2);
if (!directory || !["preview", "native-sample"].includes(mode)) {
  throw Error("Usage: node render-walk-review.mjs ASSET_ROOT preview|native-sample");
}
const root = resolve(directory);
const registry = JSON.parse(await readFile(join(root, "registry.json"), "utf8"));
const actor = (suffix, position) => ({
  id: "athlete-" + suffix, asset: "rocketbox-sports-male-" + suffix,
  action: "rocketbox-sports-male-" + suffix + "-walk", position,
  yaw: 0, actionStart: 0, rate: 1, expressions: [],
});
const native = mode === "native-sample";
const manifest = {
  version: "2.2", title: "Walk retarget review", premise: "Inspect two candidate rigs in the same captured camera view",
  editorialIntent: "Inspect the pose transfer and foot placement at 30 FPS",
  width: 1080, height: 1920, fps: 30, evidence: [],
  shots: [{
    id: "walk", renderer: "blender", frames: native ? 12 : 51, intent: "Inspect both rigs at equivalent action timing",
    environment: "walk-review-floor", lighting: "walk-review-lights", materialPreset: "as-authored",
    actors: [actor("01", [-0.7, 0, 0]), actor("02", [0.7, 0.4, 0])], props: [],
    camera: { lens: 38, keys: [{ frame: 0, position: [2.1, -5.2, 2], target: [0, 0, 0.9] }] },
    phases: [], overlays: [], sound: [], transition: "cut",
  }],
};
const result = await renderScene(manifest, {
  registry, assetRoot: root, output: join(root, "walk-review", mode), use: "test",
  scale: native ? 100 : 25, samples: native ? 3 : 2,
});
await run(process.env.MEDIA_FFMPEG || "ffmpeg", ["-nostdin", "-v", "error", "-i", result.video, "-f", "null", "-"]);
console.log(JSON.stringify({ ...result, fullDecode: true }, null, 2));
