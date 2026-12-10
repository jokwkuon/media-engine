import { Annotation, StateGraph, START, END } from "@langchain/langgraph";
import { runProductionTool as execute } from "./subprocess.mjs";
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile, copyFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { brands, jobs } from "./catalog.mjs";
import { jobCost } from "./openrouter.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));
const python = process.env.MEDIA_PYTHON || "python3";

const controller = new AbortController();
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => controller.abort(new Error(signal)));
}

const color = z.string().regex(/^#[a-f0-9]{6}$/i);
const manifest = z.strictObject({
  id: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  brand: z.enum(Object.keys(brands)),
  format: z.enum(["experiment", "parable", "chart", "mobility"]),
  sound: z.number().int().min(1).max(12),
  subtitle: z.string().max(60),
  style: z.strictObject({
    bg: color, ink: color, accent: color, muted: color, font: z.enum(["Sans-Bold", "Serif-Bold"])
  }),
  scenes: z.array(z.strictObject({
    heading: z.string().min(1).max(34),
    caption: z.string().min(1).max(105),
    visual: z.enum(["study", "plate", "bench", "log", "curl", "raise", "heel", "march", "reach", "tilt"]),
    labels: z.array(z.string().max(17)).length(2).optional()
  })).length(3),
  evidence: z.strictObject({
    doi: z.string().regex(/^10\.\d+\/[a-z\d./]+$/i),
    url: z.url({ protocol: /^https$/, hostname: /^(pubmed|pmc)\.ncbi\.nlm\.nih\.gov$/ }),
    year: z.number().int(),
    population: z.string().min(1), conditions: z.string().min(1),
    measurements: z.string().min(1), limitation: z.string().min(1), finding: z.string().min(1)
  }).optional()
});

const tools = await execute(python, ["-c", [
  "import imageio_ffmpeg, PIL, json, sys",
  "print(json.dumps(dict(python=sys.version.split()[0], pillow=PIL.__version__, ffmpeg=imageio_ffmpeg.get_ffmpeg_version())))"
].join("; ")]);
const runtime = JSON.parse(tools.stdout);
const implementation = await Promise.all(["worker.mjs", "render.py", "assets.json"].map(name => readFile(join(here, name))));
const hash = value => createHash("sha256").update(value).digest("hex");

async function json(path, data) {
  await writeFile(path + ".tmp", JSON.stringify(data, null, 2) + "\n");
  await rename(path + ".tmp", path);
}

async function invoke(...args) {
  controller.signal.throwIfAborted();
  const { stdout } = await execute(python, [join(here, "render.py"), ...args.map(String)], {
    timeout: 60000, signal: controller.signal
  });
  return stdout;
}

const State = Annotation.Root({
  job: Annotation(),
  dir: Annotation(),
  defect: Annotation(),
  scenes: Annotation(),
  report: Annotation()
});

const graph = new StateGraph(State)
  .addNode("verify_evidence", async ({ job }) => {
    if (job.format === "experiment" && (!job.evidence ||
        job.scenes[2].caption !== job.evidence.finding || job.scenes.some(s => !s.labels))) {
      throw new Error("Study storyboard must use its curated evidence and comparison labels");
    }
    return {};
  })
  .addNode("prepare_storyboard", async ({ job, dir }) => {
    await json(join(dir, "manifest.json"), {
      ...job, runtime, model: null, secondsPerScene: 3, fps: 30,
      canvas: [540, 960], output: [1080, 1920],
      assets: ["procedural-illustrations", "procedural-audio", "dejavu"]
    });
    return {};
  })
  .addNode("render_review_repair", async ({ job, dir, defect }) => {
    const scenes = [];
    for (let i = 0; i < job.scenes.length; i++) {
      const target = join(dir, `scene-${i + 1}.mp4`);
      const checkpoint = target + ".json";
      try {
        const saved = JSON.parse(await readFile(checkpoint, "utf8"));
        if (saved.sha256 === hash(await readFile(target))) {
          scenes.push(saved);
          continue;
        }
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
      }
      const attempts = [];
      for (let attempt = 0; attempt < 2; attempt++) {
        const start = performance.now();
        const pending = target + ".tmp.mp4";
        const inject = defect && i === 1 && attempt === 0;
        await invoke("render", join(dir, "manifest.json"), i, pending, inject ? "black" : "none");
        const review = JSON.parse(await invoke("inspect", pending, 90));
        attempts.push({ attempt: attempt + 1, injected: inject, wallSeconds: (performance.now()-start)/1000, ...review });
        if (review.findings.length === 0) {
          await rename(pending, target);
          const result = { scene: i + 1, offsetFrames: i * 90, attempts, sha256: hash(await readFile(target)) };
          await json(checkpoint, result);
          scenes.push(result);
          break;
        }
        if (inject) await copyFile(pending, join(dir, "fixture-black.mp4"));
        await json(target + ".attempts.json", attempts);
        if (attempt === 1) throw new Error(`Scene ${i + 1} exceeded its repair budget`);
      }
    }
    return { scenes };
  })
  .addNode("prepare_export", async ({ job, dir, scenes }) => {
    const clip = join(dir, "video.pending.mp4");
    await writeFile(join(dir, "concat.txt"), job.scenes.map((_, i) => `file 'scene-${i + 1}.mp4'`).join("\n"));
    await invoke("join", dir, clip);
    const review = JSON.parse(await invoke("inspect", clip, 270));
    const report = { technicalPass: review.findings.length === 0, editorialReview: "required", publishing: "disabled",
      mediaBytes: (await readFile(clip)).byteLength, paidCostUsd: jobCost(job.id), review, scenes };
    await json(join(dir, "quality.json"), report);
    if (!report.technicalPass) throw new Error("Assembled video failed quality review");
    await invoke("sheet", clip, join(dir, "contact.jpg"));
    await rename(clip, join(dir, "video.mp4"));
    return { report };
  })
  .addEdge(START, "verify_evidence")
  .addEdge("verify_evidence", "prepare_storyboard")
  .addEdge("prepare_storyboard", "render_review_repair")
  .addEdge("render_review_repair", "prepare_export")
  .addEdge("prepare_export", END)
  .compile();

const [root, selection = "all", option, manifestPath] = process.argv.slice(2);
if (!root || (option && option !== "--inject-black" && option !== "--manifest") ||
    (option === "--manifest") !== Boolean(manifestPath)) {
  throw new Error("Usage: production/run OUTPUT [all|job-id] [--inject-black | --manifest FILE]");
}
const input = manifestPath ? [JSON.parse(await readFile(manifestPath, "utf8"))] : jobs;
const selected = input.filter(job => selection === "all" || job.id === selection).map(job => manifest.parse(job));
if (manifestPath) {
  for (const job of selected) {
    if (job.format !== brands[job.brand].format) throw new Error("Manifest format does not match its brand");
    if (job.format === "experiment" && !jobs.some(approved => approved.evidence &&
        isDeepStrictEqual(approved.evidence, job.evidence) &&
        job.scenes.every(scene => isDeepStrictEqual(scene.labels, approved.scenes[0].labels)))) {
      throw new Error("Study manifest must use an approved study and its comparison labels");
    }
  }
}
if (selected.length === 0) throw new Error("Unknown job");
for (const job of selected) {
  controller.signal.throwIfAborted();
  const defect = option === "--inject-black" && job.id === selected[0].id;
  const revision = hash(JSON.stringify({ job, runtime, defect, implementation: implementation.map(hash) })).slice(0, 16);
  const dir = resolve(root, job.id, revision);
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const state = join(dir, "state.json");
  try {
    const start = new Date().toISOString();
    await json(state, { status: "running", start, pid: process.pid });
    console.log(JSON.stringify({ event: "started", job: job.id, revision, start }));
    const timer = setInterval(() => {
      writeFile(join(dir, "heartbeat.json"), JSON.stringify({ at: new Date().toISOString(), pid: process.pid }))
        .catch(error => controller.abort(error));
    }, 5000);
    let report;
    try {
      ({ report } = await graph.invoke({ job, dir, defect }, { signal: controller.signal }));
    } finally {
      clearInterval(timer);
    }
    const summary = { status: "technical-pass", job: job.id, revision, start,
      end: new Date().toISOString(), mediaBytes: report.mediaBytes,
      repairCount: report.scenes.reduce((total, scene) => total + scene.attempts.length - 1, 0) };
    await json(state, summary);
    console.log(JSON.stringify(summary));
  } catch (error) {
    const status = controller.signal.aborted ? "cancelled" : "quarantined";
    await json(state, { status, message: error.message });
    console.error(JSON.stringify({ status, job: job.id, revision, message: error.message }));
    process.exitCode = 1;
  }
}
