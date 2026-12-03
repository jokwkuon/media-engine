import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { assessScene } from "./assess.mjs";
import { visionModel, writeJson } from "./vision.mjs";

const [clean, output] = process.argv.slice(2);
if (!clean || !output) throw new Error("Usage: production/creative/run benchmark CLEAN_SCENE_SHEET OUTPUT");
await promisify(execFile)(process.env.MEDIA_PYTHON || "python3", [
  fileURLToPath(new URL("./fixtures.py", import.meta.url)), clean, output
], { timeout: 30000 });
const fixtures = JSON.parse(await readFile(join(output, "fixtures.json"), "utf8"));
const results = [];
for (const fixture of fixtures) {
  const start = performance.now();
  try {
    const report = await assessScene(join(output, fixture.file), { heading: "Side raise", labels: ["SHOULDER"] },
      { scene: 1, startSeconds: 1, endSeconds: 3 });
    const predicted = [...new Set(report.findings.map(finding => finding.category))];
    results.push({ ...fixture, status: "evaluated", predicted,
      detected: fixture.expected ? predicted.includes(fixture.expected) : predicted.length === 0,
      otherPredictions: predicted.filter(category => category !== fixture.expected),
      wallSeconds: (performance.now() - start) / 1000, report });
  } catch (error) {
    results.push({ ...fixture, status: "inference-failed", detected: false,
      wallSeconds: (performance.now() - start) / 1000, error: error.message });
  }
  console.log(JSON.stringify(results.at(-1)));
  await writeJson(join(output, "results.json"), {
    model: visionModel, total: fixtures.length, evaluated: results.filter(item => item.status === "evaluated").length,
    detected: results.filter(item => item.detected && item.expected).length,
    expectedDefects: fixtures.filter(item => item.expected).length,
    missed: results.filter(item => !item.detected && item.expected).map(item => item.id),
    complete: results.length === fixtures.length, results
  });
}
