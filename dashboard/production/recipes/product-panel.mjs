// Adapter: the product-panel template (creative/templates/product-panel) as a durable-worker recipe.
// It writes a template spec from the job's structured inputs and runs the existing animate.mjs / render.mjs.
// Product media is resolved inside those scripts through assets/product-library.mjs for the job's owner, brand
// and use, so authorization happens at execution, not from a label.
import { execFile } from "node:child_process";
import { readdir, readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { z } from "zod";
import { contactSheet, poster, sha256File, verifyVideo } from "./verify.mjs";

const exec = promisify(execFile);
const here = dirname(fileURLToPath(import.meta.url));
const template = resolve(here, "../creative/templates/product-panel");
const dashboard = resolve(here, "../..");

const screen = z.strictObject({ asset_id: z.string(), at: z.number().min(0).optional(), note: z.string().max(200).optional(),
  clip: z.tuple([z.number().min(0), z.number().min(0)]).optional() });
const videoInputs = z.strictObject({
  layout: z.enum(["panel", "hero-number", "single-word", "story"]),
  copy: z.record(z.string(), z.unknown()),
  screens: z.array(screen).max(8).default([]),
  beats: z.array(z.record(z.string(), z.unknown())).max(12).optional(),
  duration: z.number().min(3).max(30),
  sound: z.record(z.string(), z.unknown()).optional(),
  // Synthetic voice (local Kokoro). role "assistant" marks a recreation of on-screen assistant text: its text must be
  // recorded product text, and the picture must label the voice as recreated.
  voice: z.strictObject({ voice: z.string(), speed: z.number().min(0.7).max(1.4).optional(),
    lines: z.array(z.strictObject({ id: z.string().regex(/^[a-z0-9_]+$/), text: z.string().min(1).max(300), say: z.string().max(300).optional(),
      voice: z.string().optional(), speed: z.number().min(0.7).max(1.4).optional(), at: z.number().min(0), role: z.enum(["narrator", "assistant"]).optional() })).min(1).max(12) }).optional(),
  mark_asset: z.string().optional(),
});
const carouselInputs = z.strictObject({
  copy: z.object({ panels: z.array(z.object({ verb: z.string().min(1).max(14) }).passthrough()).min(2).max(6) }).passthrough(),
  screens: z.array(screen).min(2).max(6),
  panel_w: z.number().int().default(1080),
  mark_asset: z.string().optional(),
});

function pin(spec, id) {
  const asset = spec.assets.find(a => a.asset_id === id);
  if (!asset) throw Object.assign(new Error(`Input asset ${id} is not pinned in the specification`), { code: "UNPINNED_ASSET" });
  return asset;
}

function templateSpec(spec, brandSlug, job, inputs) {
  return {
    brand: brandSlug, product: spec.product.productId,
    mark_asset: inputs.mark_asset ? pin(spec, inputs.mark_asset) : undefined,
    jobs: [{ ...job, screens: inputs.screens.map(s => ({ ...pin(spec, s.asset_id), at: s.at, note: s.note ?? "", clip: s.clip })) }],
  };
}

const env = (owner, extra = {}) => ({ ...process.env, MEDIA_ENGINE_PRODUCT_OWNER: owner, HYPERFRAMES_NO_TELEMETRY: "1", DO_NOT_TRACK: "1", ...extra });

export async function productPanelVideo({ spec, owner, brandSlug, dir, signal, onProgress }) {
  const inputs = videoInputs.parse(spec.inputs);
  const fonts = process.env.FWJ_FONTS || process.env.MEDIA_BRAND_FONTS;
  if (!fonts) throw Object.assign(new Error("Brand fonts are not configured (FWJ_FONTS)"), { code: "FONTS_MISSING" });
  const job = { name: "main", layout: inputs.layout, size: [spec.export.width, spec.export.height], copy: inputs.copy,
    ...(inputs.beats ? { beats: inputs.beats } : {}), ...(inputs.sound || inputs.voice ? { sound: inputs.sound ?? {} } : {}),
    ...(inputs.voice ? { voice: inputs.voice } : {}) };
  const specPath = join(dir, "template-spec.json");
  await writeFile(specPath, JSON.stringify(templateSpec(spec, brandSlug, job, inputs), null, 2));
  await onProgress?.("rendering", 20);
  const out = join(dir, "render");
  const run = await exec("nice", ["-n", "10", "node", join(template, "animate.mjs"), specPath, "--fonts", fonts, "--use", spec.use,
    "--duration", String(inputs.duration), "--out", out, "--jobs", "main", ...(inputs.sound || inputs.voice ? [] : ["--silent"])],
    { cwd: dashboard, env: env(owner), signal, maxBuffer: 64 << 20, timeout: 20 * 60000 });
  const record = JSON.parse(await readFile(join(out, "animate.json"), "utf8"));
  const result = record.jobs.find(j => j.job === "main");
  if (!result?.file) throw Object.assign(new Error("Renderer produced no video"), { code: "NO_OUTPUT", log: run.stderr.slice(-2000) });
  const video = resolve(dashboard, result.file);
  await onProgress?.("verifying", 80);
  const technical = await verifyVideo(video, { width: spec.export.width, height: spec.export.height, fps: spec.export.fps ?? 30,
    minSeconds: inputs.duration - 0.2, maxSeconds: inputs.duration + 0.5, loudness: Boolean(inputs.voice || inputs.sound && inputs.sound.palette!=="contact") });
  if(inputs.sound?.palette==="contact"&&(result.sound?.audit?.status!=="energy-check-passed"||!technical.probe.audio||technical.loudness?.truePeakDbtp==null||technical.loudness.truePeakDbtp>-1))throw Object.assign(new Error("Sparse contact mix failed encoded audio checks"),{code:"TECHNICAL_FAIL"});
  if (!technical.technicalPass) throw Object.assign(new Error("Export failed technical checks: " + technical.findings.join("; ")), { code: "TECHNICAL_FAIL" });
  const posterFile = await poster(video, join(dir, "poster.jpg"), Math.min(1.0, inputs.duration / 2));
  const sheet = await contactSheet(video, join(dir, "contact.jpg"));
  return {
    export: { path: video, mime: "video/mp4" },
    previews: [{ path: posterFile, mime: "image/jpeg", role: "poster" }, { path: sheet, mime: "image/jpeg", role: "contact-sheet" }],
    report: { technical, renderer: { template: record.template_sha256, brand: record.brand_sha256, hyperframes: record.hyperframes },
      inputs: record.screens, mark: record.mark, check: result.check, sound: result.sound, use: spec.use },
  };
}

export async function productPanelCarousel({ spec, owner, brandSlug, dir, signal, onProgress }) {
  const inputs = carouselInputs.parse(spec.inputs);
  const fonts = process.env.FWJ_FONTS || process.env.MEDIA_BRAND_FONTS;
  if (!fonts) throw Object.assign(new Error("Brand fonts are not configured (FWJ_FONTS)"), { code: "FONTS_MISSING" });
  const n = inputs.copy.panels.length;
  const job = { name: "carousel", layout: "carousel", size: [inputs.panel_w * n, spec.export.height], panel_w: inputs.panel_w, copy: inputs.copy };
  const specPath = join(dir, "template-spec.json");
  await writeFile(specPath, JSON.stringify(templateSpec(spec, brandSlug, job, inputs), null, 2));
  await onProgress?.("rendering", 20);
  const out = join(dir, "render");
  await mkdir(out, { recursive: true });
  await exec("nice", ["-n", "10", "node", join(template, "render.mjs"), specPath, "--fonts", fonts, "--use", spec.use, "--out", out],
    { cwd: dashboard, env: env(owner), signal, maxBuffer: 64 << 20, timeout: 10 * 60000 });
  const stills = JSON.parse(await readFile(join(out, "stills.json"), "utf8"));
  const files = (await readdir(out)).filter(f => /^carousel-(\d+|strip)\.png$/.test(f)).sort();
  if (files.length !== n + 1) throw Object.assign(new Error(`Expected ${n} panels and a strip, got ${files.length}`), { code: "NO_OUTPUT" });
  const { stdout } = await exec("ffprobe", ["-v", "error", "-show_entries", "stream=width,height", "-of", "csv=p=0", join(out, "carousel-1.png")]);
  const [w, h] = stdout.trim().split(",").map(Number);
  if (w !== inputs.panel_w || h !== spec.export.height) throw Object.assign(new Error(`Panel is ${w}x${h}`), { code: "TECHNICAL_FAIL" });
  const panels = files.filter(f => f !== "carousel-strip.png");
  return {
    export: { path: join(out, "carousel-strip.png"), mime: "image/png" },
    previews: await Promise.all(panels.map(async f => ({ path: join(out, f), mime: "image/png", role: "panel", sha256: await sha256File(join(out, f)) }))),
    report: { technical: { technicalPass: true, panels: n, size: [w, h] }, renderer: { template: stills.template_sha256, brand: stills.brand_sha256 },
      inputs: stills.screens, use: spec.use, creativeReview: "required" },
  };
}
