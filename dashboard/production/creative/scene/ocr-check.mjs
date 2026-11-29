import { mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { run } from "./render.mjs";
import { writeJson } from "../vision.mjs";

const [input, target, text, rawStart, rawEnd] = process.argv.slice(2);
const start = Number(rawStart);
const end = Number(rawEnd);
if (!input || !target || !text || !Number.isInteger(start) || !Number.isInteger(end) || start < 1 || end <= start ||
    !process.env.MEDIA_TESSERACT || !process.env.MEDIA_TESSDATA) {
  throw new Error("Usage with MEDIA_TESSERACT and MEDIA_TESSDATA: node ocr-check.mjs SHOT OUTPUT TEXT START END_EXCLUSIVE");
}
const output = resolve(target);
await mkdir(output, { recursive: true, mode: 0o700 });
const { default: Tesseract } = await import(pathToFileURL(resolve(process.env.MEDIA_TESSERACT)).href);
const worker = await Tesseract.createWorker("eng", 1, {
  langPath: resolve(process.env.MEDIA_TESSDATA),
  cachePath: output
});
const checks = [];
const begun = performance.now();
try {
  await worker.setParameters({ tessedit_pageseg_mode: "7" });
  for (const { frame, present } of [
    { frame: start - 1, present: false }, { frame: start, present: true }, { frame: end - 1, present: true }
  ]) {
    const path = join(output, `cue-${frame}.png`);
    await run(process.env.MEDIA_FFMPEG || "ffmpeg", ["-nostdin", "-v", "error", "-y", "-i", resolve(input),
      "-vf", `select='eq(n,${frame})',crop=iw*0.35:ih*0.055:iw*0.325:ih*0.105,scale=560:-2`,
      "-fps_mode", "passthrough", "-frames:v", "1", path], { timeout: 30000 });
    const { data } = await worker.recognize(path);
    const found = data.text.toLowerCase().includes(text.toLowerCase());
    checks.push({ frame, expected: present ? text : null, observed: data.text.trim(), confidence: data.confidence,
      status: present === found ? "pass" : "fail" });
  }
} finally {
  await worker.terminate();
}
await writeJson(join(output, "ocr.json"), { engine: "Tesseract 7 WASM", wallSeconds: (performance.now() - begun) / 1000, checks });
if (checks.some(check => check.status === "fail")) process.exitCode = 1;
