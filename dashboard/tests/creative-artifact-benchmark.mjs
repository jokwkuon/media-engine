import { mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { run } from "../production/creative/scene/render.mjs";
import { checkArtifact } from "../production/creative/scene/artifact-checks.mjs";
import { writeJson } from "../production/creative/vision.mjs";

const [source, target, ...additional] = process.argv.slice(2);
if (!source || !target) throw new Error("Usage: node tests/creative-artifact-benchmark.mjs MOTION_FIXTURE OUTPUT [OTHER_FIXTURE ...]");
const inputs = [source, ...additional].map(path => resolve(path));
if (inputs.length > 10) throw new Error("Use up to ten visual sources");
const output = resolve(target);
await mkdir(output, { recursive: true, mode: 0o700 });
const modes = {
  clean: { fault: null, filter: "" },
  "black-hook": { fault: "black-segment", filter: ",drawbox=c=black:t=fill:enable='lt(n,4)'" },
  "black-tail": { fault: "black-segment", filter: ",drawbox=c=black:t=fill:enable='gte(n,8)'" },
  frozen: { fault: "frozen-motion", filter: ",loop=loop=11:size=1:start=0,trim=end_frame=12,setpts=N/(30*TB)" },
  resized: { fault: "dimensions", filter: ",scale=240:360" },
  "wrong-rate": { fault: "frame-timing", filter: ",setpts=1.25*PTS,fps=24" }
};
const categories = [...new Set(Object.values(modes).map(mode => mode.fault).filter(Boolean))];
const examples = [];
for (let context = 0; context < 10; context++) {
  const sourceGroup = Math.floor(context * inputs.length / 10);
  const input = inputs[sourceGroup];
  const still = /\.(png|jpe?g)$/i.test(input);
  const motion = still ? "scale=540:960,zoompan=z=1.1:x=20+on*3:y=44:d=12:s=270x480:fps=30" :
    "fps=30,scale=270:480";
  const base = `${motion},trim=end_frame=12,setpts=PTS-STARTPTS,eq=brightness=${(context - 4) * 0.015}${context % 2 ? ",hflip" : ""}`;
  for (const [name, mode] of Object.entries(modes)) {
    const id = `fixture-${context}-${name}`;
    const path = join(output, id + ".mp4");
    await run(process.env.MEDIA_FFMPEG || "ffmpeg", ["-nostdin", "-v", "error", "-y", "-i", input,
      "-an", "-vf", base + mode.filter, "-r", name === "wrong-rate" ? "24" : "30", "-c:v", "libx264", "-pix_fmt", "yuv420p", path], { timeout: 60000 });
    const expected = Object.fromEntries(categories.map(category => [category, category === mode.fault ? "fail" : "pass"]));
    let observed;
    let error;
    try {
      observed = await checkArtifact(path, { width: 270, height: 480, frames: 12, motionExpected: true });
    } catch (failure) {
      error = failure.message;
    }
    const calibration = inputs.length === 1 ? context < 4 : sourceGroup < Math.floor(inputs.length * 0.4);
    examples.push({ id, sourceGroup, split: calibration ? "calibration" : "held-out", fault: mode.fault,
      severity: mode.fault ? "critical" : null, expected, observed, error });
  }
}
const held = examples.filter(example => example.split === "held-out");
const metrics = Object.fromEntries(categories.map(category => {
  const count = (expected, observed) => held.filter(item => item.expected[category] === expected && item.observed?.[category] === observed).length;
  const tp = count("fail", "fail");
  const fp = count("pass", "fail");
  const misses = held.filter(item => item.expected[category] === "fail" && item.observed?.[category] !== "fail").length;
  return [category, { tp, fp, criticalMisses: misses, precision: tp + fp ? tp / (tp + fp) : null, recall: tp / (tp + misses) }];
}));
const clean = held.filter(example => !example.fault);
const defects = held.filter(example => example.fault);
const cleanAcceptance = clean.filter(example => example.observed && Object.values(example.observed).every(status => status === "pass")).length / clean.length;
const criticalDetection = defects.filter(example => example.observed?.[example.fault] === "fail").length / defects.length;
await writeJson(join(output, "results.json"), {
  scope: "Deterministic encoding and pixel defects. Static sources receive a synthetic pan. No vision inference or professional creative claims.",
  sourceCount: inputs.length,
  sources: [source, ...additional],
  split: inputs.length > 1 ? "Disjoint source groups" : "Variant color and orientation grouped by context; shared motion.",
  metrics, cleanAcceptance, criticalDetection, uncertainty: 0,
  executionFailures: held.filter(example => example.error).length, examples
});
console.log(JSON.stringify({ examples: examples.length, cleanAcceptance, criticalDetection, metrics }));
