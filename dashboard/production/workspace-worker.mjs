import { copyFile, mkdir, readdir, readFile, rename, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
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
  try {
    await update({ stage: "validating" });
    const result = await renderScene(input.manifest, {
      registry, assetRoot: MEDIA_ASSET_ROOT, output: directory, evidence, onProgress: update
    });
    await copyFile(result.video, join(directory, "video.mp4"));
    await run(process.env.MEDIA_FFMPEG || "ffmpeg", [
      "-nostdin", "-v", "error", "-y", "-i", result.video, "-frames:v", "1",
      "-vf", "scale=360:640", join(directory, "poster.jpg")
    ], { timeout: 30000 });
    await update({ stage: "ready", updatedAt: new Date().toISOString() });
  } catch (error) {
    console.error(directory, error.message);
    await update({ stage: "failed" });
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
