import { copyFile, mkdir, readdir, readFile, rename, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { artifactDigest, recordWorkspaceEvent } from "./workspace-events.mjs";
import { jobs } from "./catalog.mjs";
import { renderScene, run } from "./creative/scene/render.mjs";

const { MEDIA_WORKSPACE_ROOT, MEDIA_ASSET_ROOT, MEDIA_ASSET_REGISTRY } = process.env;
if (!MEDIA_WORKSPACE_ROOT || !MEDIA_ASSET_ROOT || !MEDIA_ASSET_REGISTRY) {
  throw new Error("Configure the workspace directory and reviewed asset registry.");
}
const root = resolve(MEDIA_WORKSPACE_ROOT);
const read = async path => JSON.parse(await readFile(path, "utf8"));
const registry = await read(MEDIA_ASSET_REGISTRY);
const evidence = new Set(jobs.flatMap(job => job.evidence ? [job.evidence.url] : []));
const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const directories = async path => (await readdir(path, { withFileTypes: true }))
  .filter(entry => entry.isDirectory() && uuid.test(entry.name)).map(entry => join(path, entry.name));

async function processJob(directory) {
  const input = await read(join(directory, "request.json")).catch(error => {
    if (error.code !== "ENOENT") throw error;
  });
  if (!input) return;
  const state = join(directory, "state.json");
  const previous = await read(state).catch(error => {
    if (error.code !== "ENOENT") throw error;
  });
  if (["ready", "failed"].includes(previous?.stage)) return;
  const update = async data => {
    await writeFile(state + ".tmp", JSON.stringify({ ...data, updatedAt: new Date().toISOString() }), { mode: 0o600 });
    await rename(state + ".tmp", state);
  };
  const runId = input.runId || previous?.runId || randomUUID();
  const attemptId = randomUUID();
  let stage = "validating";
  const started = performance.now();
  const event = (type, details, severity) =>
    recordWorkspaceEvent(directory, runId, stage, type, { attemptId, ...details }, severity);
  const progress = async data => {
    const previousStage = stage;
    stage = data.stage;
    await update({ ...data, runId });
    if (stage !== previousStage) await event("stage_started");
  };
  try {
    await progress({ stage: "validating" });
    await event("worker_claimed", { requestSha256: await artifactDigest(join(directory, "request.json")) });
    const result = await renderScene(input.manifest, {
      registry, assetRoot: MEDIA_ASSET_ROOT, output: directory, evidence, onProgress: progress,
      onShot: (type, details) => event(type, details, type === "shot_failed" ? "error" : "info")
    });
    await copyFile(result.video, join(directory, "video.mp4"));
    await run(process.env.MEDIA_FFMPEG || "ffmpeg", [
      "-nostdin", "-v", "error", "-y", "-i", result.video, "-frames:v", "1",
      "-vf", "scale=360:640", join(directory, "poster.jpg")
    ], { timeout: 30000 });
    await event("export_validated", {
      checks: ["dimensions", "frame_count", "frame_rate", "video_codec", "audio_encoding", "audio_timeline", "audio_sample_peak"],
      videoSha256: await artifactDigest(join(directory, "video.mp4")),
      posterSha256: await artifactDigest(join(directory, "poster.jpg")),
      wallSeconds: (performance.now() - started) / 1000
    });
    await update({ stage: "ready", runId });
  } catch {
    const code = { validating: "INPUT_OR_ASSET_VALIDATION_FAILED", rendering: "SHOT_EXECUTION_FAILED",
      assembling: "EXPORT_FAILED" }[stage] || "WORKSPACE_EXECUTION_FAILED";
    console.error(JSON.stringify({ runId, attemptId, code }));
    await update({ stage: "failed", runId });
    await event("render_failed", { code }, "error");
  }
}

await mkdir(root, { recursive: true, mode: 0o700 });
do {
  for (const owner of await directories(root)) {
    for (const directory of await directories(owner)) await processJob(directory);
  }
  if (process.argv.includes("--once")) break;
  await new Promise(resolve => setTimeout(resolve, 2000));
} while (true);
