import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { z } from "zod";
import { run } from "../scene/render.mjs";
import { structured, visionModel, writeJson } from "../vision.mjs";

const categories = ["composition", "movement", "equipmentContact", "identity", "pacing", "hook", "story", "typography"];
const outcome = z.enum(["defect", "clean", "uncertain"]);
const resultSchema = z.strictObject(Object.fromEntries(categories.map(category =>
  [category, z.strictObject({ status: outcome, evidence: z.string().min(1) })])));

const [index, directory] = process.argv.slice(2);
if (!index || !directory) throw Error("Usage: node critic-pilot.mjs CASES_JSON OUTPUT");
const fixtures = JSON.parse(await readFile(index, "utf8"));
const output = resolve(directory);
const groups = new Map();
const ids = new Set();
for (const item of fixtures) {
  if (!["calibration", "held-out"].includes(item.split) ||
      !/^[a-z0-9-]+$/.test(item.id) || ids.has(item.id)) throw Error("Invalid benchmark case");
  ids.add(item.id);
  if (groups.has(item.sourceGroup) && groups.get(item.sourceGroup) !== item.split) {
    throw Error("One source group cannot cross benchmark splits");
  }
  groups.set(item.sourceGroup, item.split);
  for (const [category, expected] of Object.entries(item.labels)) {
    if (!categories.includes(category) || !["clean", "defect"].includes(expected)) throw Error("Invalid benchmark label");
  }
}

await mkdir(output, { recursive: true });
const findings = [];
for (const item of fixtures) {
  const local = await mkdtemp(join(output, item.id + "-"));
  const start = performance.now();
  const sha256 = createHash("sha256").update(await readFile(item.path)).digest("hex");
  try {
    await run(process.env.MEDIA_FFMPEG || "ffmpeg", [
      "-nostdin", "-v", "error", "-protocol_whitelist", "file,pipe", "-i", item.path, "-vf", "fps=1,scale=360:640:force_original_aspect_ratio=decrease",
      "-frames:v", "3", join(local, "frame-%02d.jpg"),
    ]);
    const frames = [];
    for (let number = 1; number <= 3; number++) {
      const file = join(local, "frame-" + String(number).padStart(2, "0") + ".jpg");
      try {
        await readFile(file);
        frames.push(file);
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
      }
    }
    if (frames.length < 2) throw Error("At least two frames are required");
    const result = await structured(visionModel, resultSchema,
      "Judge these ordered frames as a short video excerpt. For each field classify a visible defect, a clean result, " +
      "or uncertainty when ordered samples cannot establish the outcome. Composition concerns framing and visual hierarchy. " +
      "Movement concerns plausible joint motion. EquipmentContact concerns interactions with equipment. Identity concerns " +
      "continuity of subjects. Pacing concerns edit timing. Hook concerns the opening. Story concerns visible cause and effect. " +
      "Typography concerns readability and obstruction. State concrete evidence for each field. There is no audio.", frames);
    findings.push({ ...item, sha256, result, seconds: (performance.now() - start) / 1000 });
  } catch (error) {
    findings.push({ ...item, sha256, inferenceError: error.message, seconds: (performance.now() - start) / 1000 });
  }
  await writeJson(join(output, "findings.json"), findings);
}
const metrics = {};
for (const split of ["calibration", "held-out"]) {
  const confusion = { truePositive: 0, trueNegative: 0, falsePositive: 0, falseNegative: 0, uncertain: 0, noInference: 0 };
  const misses = [];
  for (const item of findings.filter(item => item.split === split)) {
    for (const [category, expected] of Object.entries(item.labels)) {
      const measured = item.result?.[category]?.status;
      if (expected === "defect" && measured !== "defect") misses.push({ id: item.id, category, result: measured ?? "no-inference" });
      if (!measured) confusion.noInference++;
      else if (measured === "uncertain") confusion.uncertain++;
      else if (measured === "defect") confusion[expected === "defect" ? "truePositive" : "falsePositive"]++;
      else confusion[expected === "defect" ? "falseNegative" : "trueNegative"]++;
    }
  }
  const scores = Object.values(confusion).reduce((total, count) => total + count, 0);
  const defects = findings.filter(item => item.split === split)
    .flatMap(item => Object.values(item.labels)).filter(label => label === "defect").length;
  const predictions = confusion.truePositive + confusion.falsePositive;
  metrics[split] = { ...confusion, precision: predictions ? confusion.truePositive / predictions : null,
    recall: defects ? confusion.truePositive / defects : null,
    accuracy: scores ? (confusion.truePositive + confusion.trueNegative) / scores : null, misses };
}
await writeJson(join(output, "results.json"), { model: visionModel, metrics });
