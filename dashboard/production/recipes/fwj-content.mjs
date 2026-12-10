// Adapters: the showcase-carousel, data-carousel and motivational-motion templates as durable-worker recipes.
// Inputs carry the template spec inline; every screen it names must be pinned in spec.assets with the sha256 of its
// cleaned file in the screen library (FWJ_SCREEN_LIBRARY), so a job renders exactly the screens it was planned with.
// Environment: FWJ_SCREEN_LIBRARY (dir with index.json), FWJ_FONTS, FWJ_MARK (J png), FWJ_PLATES (hand plates, showcase).
import { execFile } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { z } from "zod";
import { contactSheet, poster, sha256File, verifyVideo } from "./verify.mjs";

const exec = promisify(execFile);
const here = dirname(fileURLToPath(import.meta.url));
const templates = resolve(here, "../creative/templates");
const id = z.string().regex(/^[a-z0-9][a-z0-9_-]*$/);
const fail = (code, message) => Object.assign(new Error(message), { code });

const dataSlide = z.object({ layout: z.enum(["cover", "screen", "stat", "stages", "end"]), screen: id.optional() }).passthrough();
const dataInputs = z.strictObject({ template: z.object({ id, theme: z.enum(["dark", "light"]).optional(), slides: z.array(dataSlide).min(2).max(20) }).passthrough() });
const showSlide = z.object({ layout: z.enum(["twoUp", "hero", "angled"]), screen: id.optional(), screens: z.array(id).max(2).optional(),
  plate: z.string().regex(/^[\w.-]+\.png$/).optional() }).passthrough();
const showInputs = z.strictObject({ template: z.object({ id, slides: z.array(showSlide).min(2).max(10) }).passthrough() });
const motionInputs = z.strictObject({ template: z.object({ id, voice: z.object({ voice: z.string() }).passthrough(),
  lines: z.array(z.object({ text: z.string().min(1).max(200), word: z.string().max(14), figure: z.string() }).passthrough()).min(3).max(14),
  finale: z.object({ months: z.array(z.string()).min(2).max(12) }).passthrough() }).passthrough() });

function env() {
  const need = { lib: "FWJ_SCREEN_LIBRARY", fonts: "FWJ_FONTS", mark: "FWJ_MARK" };
  const out = {};
  for (const [k, v] of Object.entries(need)) { if (!process.env[v]) throw fail("CONFIG_MISSING", `${v} is not set`); out[k] = process.env[v]; }
  return out;
}

/** Every screen the template uses must trace to a pinned product-vault asset (screenshot, or the video a frame came
 *  from) at the pinned sha256, and the library's cleaned file must still be the one the library recorded. */
async function pinScreens(spec, ids, lib) {
  const index = JSON.parse(await readFile(join(lib, "index.json"), "utf8"));
  for (const sid of ids) {
    const entry = index.find(x => x.screen_id === sid);
    if (!entry) throw fail("UNKNOWN_SCREEN", `Screen ${sid} is not in the screen library`);
    const pinned = spec.assets.find(a => a.asset_id === entry.asset_id);
    if (!entry.asset_id || !pinned) throw fail("UNPINNED_ASSET", `Screen ${sid} (asset ${entry.asset_id}) is not pinned in the specification`);
    if (entry.asset_sha256 !== pinned.sha256) throw fail("ASSET_CHANGED", `Screen ${sid} comes from a different version of ${entry.asset_id}`);
    if (await sha256File(entry.clean_path) !== entry.clean_checksum) throw fail("ASSET_CHANGED", `Cleaned screen ${sid} changed since the library was built`);
  }
}
const screensOf = t => [...new Set(t.slides.flatMap(s => [s.screen, ...(s.screens ?? []), ...(s.stages ?? []).map(x => x.screen)]).filter(Boolean))];
const node = (script, args, dir, signal, minutes = 15) => exec("nice", ["-n", "10", "node", script, ...args],
  { cwd: dir, signal, maxBuffer: 64 << 20, timeout: minutes * 60000, env: { ...process.env } });

async function stills(kind, spec, dir, signal, onProgress, inputs, extra = []) {
  const e = env(), t = inputs.template;
  await pinScreens(spec, screensOf(t), e.lib);
  const specPath = join(dir, "template-spec.json");
  await writeFile(specPath, JSON.stringify(t, null, 1));
  await onProgress?.("rendering", 20);
  const out = join(dir, "render");
  await node(join(templates, kind, "render.mjs"), [specPath, "--screens", e.lib, "--fonts", e.fonts, "--mark", e.mark, "--out", out, ...extra], dir, signal);
  const record = JSON.parse(await readFile(join(out, `${t.id}-render.json`), "utf8"));
  for (const s of record.slides) if (await sha256File(s.file) !== s.sha256) throw fail("TECHNICAL_FAIL", `Slide ${s.file} changed after render`);
  return {
    export: { path: join(out, `${t.id}-strip.jpg`), mime: "image/jpeg" },
    previews: record.slides.map(s => ({ path: s.file, mime: "image/png", role: s.size?.[1] === 1920 ? "story" : "panel", sha256: s.sha256 })),
    report: { technical: { technicalPass: true, slides: record.slides.length }, renderer: { template: record.template_sha256, spec: record.spec_sha256 },
      inputs: record.screens, heroes: record.heroes, ai_realistic_people: Boolean(record.ai_realistic_people), use: spec.use, creativeReview: "required" },
  };
}

export const dataCarousel = ({ spec, dir, signal, onProgress }) =>
  stills("data-carousel", spec, dir, signal, onProgress, dataInputs.parse(spec.inputs));

export function showcaseCarousel({ spec, dir, signal, onProgress }) {
  const inputs = showInputs.parse(spec.inputs);
  if (!process.env.FWJ_PLATES) throw fail("CONFIG_MISSING", "FWJ_PLATES is not set");
  return stills("showcase-carousel", spec, dir, signal, onProgress, inputs, ["--plates", process.env.FWJ_PLATES]);
}

export async function motivationalMotion({ spec, dir, signal, onProgress }) {
  const inputs = motionInputs.parse(spec.inputs), t = inputs.template, e = env();
  const prefix = t.finale.screen_prefix ?? "";
  await pinScreens(spec, t.finale.months.map(m => prefix + m), e.lib);
  const specPath = join(dir, "template-spec.json"), vo = join(dir, "vo"), out = join(dir, "render"), tpl = join(templates, "motivation");
  await writeFile(specPath, JSON.stringify(t, null, 1));
  const voice = process.env.VOICE_PYTHON || join(process.env.HOME, ".local/share/media-engine-voice/bin/python");
  const analysis = process.env.ANALYSIS_PYTHON || join(process.env.HOME, ".local/share/media-engine-analysis/bin/python");
  await onProgress?.("voice", 10);
  await exec("nice", ["-n", "10", voice, join(tpl, "vo.py"), specPath, vo], { signal, timeout: 10 * 60000 });
  await exec("nice", ["-n", "10", analysis, join(tpl, "align.py"), vo], { signal, timeout: 15 * 60000 });
  const aligned = JSON.parse(await readFile(join(vo, "vo.json"), "utf8"));
  if (aligned.alignment.match_rate < 0.9) throw fail("VO_UNINTELLIGIBLE", `Only ${aligned.alignment.match_rate} of script words were heard`);
  await onProgress?.("rendering", 25);
  await node(join(tpl, "render.mjs"), [specPath, "--vo", vo, "--screens", e.lib, "--fonts", e.fonts, "--mark", e.mark, "--out", out,
    "--only", `${spec.export.width}x${spec.export.height}`], dir, signal, 60);
  const record = JSON.parse(await readFile(join(out, "render.json"), "utf8"));
  const o = record.outputs[0];
  await onProgress?.("verifying", 85);
  const technical = await verifyVideo(o.file, { width: spec.export.width, height: spec.export.height, fps: spec.export.fps ?? 30,
    minSeconds: o.seconds - 0.2, maxSeconds: o.seconds + 0.5, loudness: true });
  if (!technical.technicalPass) throw fail("TECHNICAL_FAIL", "Export failed technical checks: " + technical.findings.join("; "));
  const posterFile = await poster(o.file, join(dir, "poster.jpg"), 0);   // frame 0 is the thumbnail
  return {
    export: { path: o.file, mime: "video/mp4" },
    previews: [{ path: posterFile, mime: "image/jpeg", role: "poster" }, { path: await contactSheet(o.file, join(dir, "contact.jpg")), mime: "image/jpeg", role: "contact-sheet" },
      { path: join(out, `${t.id}.srt`), mime: "application/x-subrip", role: "captions" }, { path: join(out, `${t.id}-vo.wav`), mime: "audio/wav", role: "vo-stem" }],
    report: { technical, renderer: { template: record.template_sha256, spec: record.spec_sha256 }, vo: record.vo, inputs: record.screens, use: spec.use, creativeReview: "required" },
  };
}
