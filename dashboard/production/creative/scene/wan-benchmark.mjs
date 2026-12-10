import { readFile, mkdir, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { run } from "./render.mjs";
import { writeJson } from "../vision.mjs";

const [source, output, variant = "quiet", extra] = process.argv.slice(2);
const prompts = {
  quiet: "Subtle slow camera dolly through a quiet nearly empty gym. The seated athletes breathe, look down and consider their next set. No lifting. Keep face identity, fingers and intact rigid equipment consistent. Natural weight and stable lighting.",
  glance: "In a quiet cinematic gym, the two resting athletes turn their heads slightly to look toward one another as if acknowledging a shared effort. The camera trucks right continuously. The athletes stay seated and keep their hands at rest. No repetitions. Keep the equipment rigid and people recognizably the same."
};
if (!source || !output || extra || !Object.hasOwn(prompts, variant)) {
  throw new Error("Usage: node production/creative/scene/wan-benchmark.mjs INPUT_PNG OUTPUT [quiet|glance]");
}
const base = "http://127.0.0.1:8188";
async function request(endpoint, options) {
  const response = await fetch(base + endpoint, { ...options, signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`ComfyUI ${endpoint}: HTTP ${response.status} ${(await response.text()).slice(0, 1000)}`);
  return response;
}
const upload = new FormData();
upload.append("image", new Blob([await readFile(source)], { type: "image/png" }), basename(source));
upload.append("type", "input");
const { name } = await (await request("/upload/image", { method: "POST", body: upload })).json();
const node = (class_type, inputs) => ({ class_type, inputs });
const ref = id => [String(id), 0];
const workflow = {
  1: node("UNETLoader", { unet_name: "wan2.2_ti2v_5B_fp16.safetensors", weight_dtype: "fp8_e4m3fn" }),
  2: node("CLIPLoader", { clip_name: "umt5_xxl_fp8_e4m3fn_scaled.safetensors", type: "wan", device: "cpu" }),
  3: node("VAELoader", { vae_name: "wan2.2_vae.safetensors" }),
  4: node("LoadImage", { image: name }),
  5: node("Wan22ImageToVideoLatent", { vae: ref(3), start_image: ref(4), width: 352, height: 608, length: 25, batch_size: 1 }),
  6: node("ModelSamplingSD3", { model: ref(1), shift: 8 }),
  7: node("CLIPTextEncode", { clip: ref(2), text: prompts[variant] }),
  8: node("CLIPTextEncode", { clip: ref(2), text: "morphing, warped anatomy, equipment dissolving, camera jerk, face changes, extra people, warped limbs, blur, text" }),
  9: node("KSampler", { model: ref(6), positive: ref(7), negative: ref(8), latent_image: ref(5), seed: 211389,
    steps: 12, cfg: 5, sampler_name: "uni_pc", scheduler: "simple", denoise: 1 }),
  10: node("VAEDecodeTiled", { samples: ref(9), vae: ref(3), tile_size: 256, overlap: 64, temporal_size: 32, temporal_overlap: 8 }),
  11: node("CreateVideo", { images: ref(10), fps: 24 }),
  12: node("SaveVideo", { video: ref(11), filename_prefix: "media-engine-wan-benchmark", format: "mp4", codec: "h264" })
};
await mkdir(output, { recursive: true, mode: 0o700 });
await writeJson(join(output, "workflow-api.json"), workflow);
const started = performance.now();
const samples = [];
let result;
let error;
try {
  const { prompt_id: id } = await (await request("/prompt", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ prompt: workflow })
  })).json();
  while (performance.now() - started < 900000) {
    try {
      const { stdout } = await run("nvidia-smi", ["--query-gpu=memory.used,power.draw", "--format=csv,noheader,nounits"],
        { timeout: 3000 });
      const [mib, watts] = stdout.trim().split(",").map(Number);
      if (Number.isFinite(mib) && Number.isFinite(watts)) samples.push({ seconds: (performance.now() - started) / 1000, mib, watts });
    } catch {
      // GPU health is reported independently of the render result.
    }
    const job = (await (await request("/history/" + id)).json())[id];
    if (job) {
      if (job.status.status_str !== "success") throw new Error(JSON.stringify(job.status));
      const media = Object.values(job.outputs["12"]).flat().find(item => item.filename?.endsWith(".mp4"));
      if (!media) throw new Error("No MP4 in workflow result");
      const query = new URLSearchParams({ filename: media.filename, subfolder: media.subfolder, type: media.type });
      await writeFile(join(output, "video.mp4"), Buffer.from(await (await request("/view?" + query)).arrayBuffer()));
      result = "rendered";
      break;
    }
    await delay(2000);
  }
  if (!result) throw new Error("Benchmark exceeded its 15-minute observation window");
} catch (failure) {
  error = failure.message;
  process.exitCode = 1;
} finally {
  await writeJson(join(output, "benchmark.json"), {
    variant, status: result || "failed", error, wallSeconds: (performance.now() - started) / 1000,
    sampledPeakGpuMib: samples.length ? Math.max(...samples.map(sample => sample.mib)) : null, samples,
    paidApiUsd: 0, creativeReview: "required", scope: "Generated storytelling feasibility, 352 x 608 native, no exercise instruction"
  });
}
