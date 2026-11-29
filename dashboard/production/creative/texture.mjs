import { execFile } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { writeJson } from "./vision.mjs";

const [output, directionId, extra] = process.argv.slice(2);
const directions = JSON.parse(await readFile(new URL("./scene/directions.json", import.meta.url), "utf8"));
if (!output || extra || (directionId && !Object.hasOwn(directions, directionId))) {
  throw new Error("Usage: production/creative/run texture OUTPUT [training-floor|paired-studio|overhead-court]");
}
const direction = directionId && directions[directionId];
const base = "http://127.0.0.1:8188";
const prompt = direction?.prompt || "Macro photograph of a flat blue-black vulcanized rubber gym floor texture, fine tactile grain, subtle diagonal slate highlights, diffuse raking light, edge-to-edge even texture, no objects, no lettering, no logos";
const width = direction ? 1088 : 768;
const height = direction ? 1920 : 1024;
const seed = 211389;
const node = (class_type, inputs) => ({ class_type, inputs });
const ref = id => [String(id), 0];
const workflow = {
  1: node("UNETLoader", { unet_name: "flux-2-klein-4b-fp8.safetensors", weight_dtype: "default" }),
  2: node("CLIPLoader", { clip_name: "qwen_3_4b_fp4_flux2.safetensors", type: "flux2", device: "default" }),
  3: node("VAELoader", { vae_name: "flux2-vae.safetensors" }),
  4: node("CLIPTextEncode", { text: prompt, clip: ref(2) }),
  5: node("EmptyFlux2LatentImage", { width, height, batch_size: 1 }),
  6: node("RandomNoise", { noise_seed: seed }),
  7: node("BasicGuider", { model: ref(1), conditioning: ref(4) }),
  8: node("KSamplerSelect", { sampler_name: "euler" }),
  9: node("Flux2Scheduler", { steps: 4, width, height }),
  10: node("SamplerCustomAdvanced", {
    noise: ref(6), guider: ref(7), sampler: ref(8), sigmas: ref(9), latent_image: ref(5)
  }),
  11: node("VAEDecode", { samples: ref(10), vae: ref(3) }),
  12: node("SaveImage", { images: ref(11), filename_prefix: direction ? "V22_StyleFrame" : "V21_GymFloor" })
};
const exec = promisify(execFile);
const sampleMemory = async () => {
  try {
    const { stdout } = await exec("nvidia-smi", ["-i", "0", "--query-gpu=memory.used", "--format=csv,noheader,nounits"],
      { timeout: 2500 });
    const sample = Number(stdout.trim());
    return Number.isFinite(sample) && sample > 0 ? sample : null;
  } catch {
    return null;
  }
};

async function request(path, options = {}) {
  const response = await fetch(base + path, { ...options, signal: AbortSignal.timeout(60000) });
  if (!response.ok) throw new Error(`ComfyUI ${path} returned ${response.status}: ${await response.text()}`);
  return response;
}

await mkdir(output, { recursive: true, mode: 0o700 });
await writeJson(join(output, "workflow-api.json"), workflow);
const start = performance.now();
const samples = [await sampleMemory()];
let stopped = false;
const sampling = (async () => {
  while (!stopped) {
    await delay(1000);
    if (!stopped) samples.push(await sampleMemory());
  }
})();
let completed;
try {
  const { prompt_id: id } = await (await request("/prompt", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ prompt: workflow })
  })).json();
  while (performance.now() - start < 300000) {
    const history = await (await request("/history/" + id)).json();
    if (history[id]) {
      if (history[id].status.status_str !== "success") throw new Error(JSON.stringify(history[id].status));
      completed = history[id];
      break;
    }
    await delay(1100);
  }
} finally {
  stopped = true;
  await sampling;
}
if (!completed) throw new Error("FLUX.2 benchmark exceeded five minutes");
const result = completed.outputs["12"].images[0];
const query = new URLSearchParams({ filename: result.filename, type: result.type, subfolder: result.subfolder });
const bytes = Buffer.from(await (await request("/view?" + query)).arrayBuffer());
await writeFile(join(output, direction ? "style-frame.png" : "texture.png"), bytes);
const used = samples.filter(value => value != null);
const report = {
  direction: direction?.name, model: "FLUX.2 Klein 4B, FP8 distilled", seed, width, height, steps: 4, bytes: bytes.length,
  wallSeconds: (performance.now() - start) / 1000, baselineGpuMib: samples[0], sampledPeakGpuMib: used.length ? Math.max(...used) : null,
  sampleCount: used.length, paidApiUsd: 0, assetReview: "required"
};
await writeJson(join(output, "benchmark.json"), report);
console.log(JSON.stringify(report));
