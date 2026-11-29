import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { promisify } from "node:util";
import { join } from "node:path";
import { analyzeReference, visionModel, writeJson } from "./vision.mjs";

const { positionals: [source, directory, extra], values } = parseArgs({
  allowPositionals: true, options: { "measure-only": { type: "boolean" }, threshold: { type: "string" } }
});
if (!source || !directory || extra) {
  throw new Error("Usage: production/creative/run reference AUTHORIZED_MEDIA OUTPUT [--measure-only] [--threshold 12]");
}

await promisify(execFile)(process.env.MEDIA_PYTHON || "python3", [
  fileURLToPath(new URL("./analyze.py", import.meta.url)), source, directory, "--native-samples", ...(values.threshold ? ["--threshold", values.threshold] : [])
], { timeout: 240000 });
if (!values["measure-only"]) {
  const target = join(directory, "creative-specification.json");
  await writeJson(target, { status: "pending", model: visionModel, source });
  try {
    await analyzeReference(directory);
  } catch (error) {
    await writeJson(target, { status: "incomplete", model: visionModel, source, error: error.message });
    throw error;
  }
}
