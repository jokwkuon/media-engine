#!/usr/bin/env node
// Turns each job of a spec into a HyperFrames project and renders it with the pinned CLI.
//
//   node production/creative/templates/product-panel/animate.mjs <spec.json> --fonts DIR [--mark PNG] [--footage FILE]
//        [--screen PNG] [--jobs a-panel,b-hero-number] [--duration 5.5] [--out DIR] [--check-only] [--silent]
//
// Real screen, two ways: --footage <recording> (sha256 must match the spec's lock; frames are cut at the spec's
// source times) or --screen <png> (a plain phone screenshot; recorded by sha256 in animate.json, review only).
// Sound: jobs with a "sound" block get an original synthesized track (sound.py) on the timeline's own beat table
// (window.__beats), normalized to -14 LUFS / -1.5 dBTP and measured again on the encoded file.
//   (run from dashboard/)
//
// The project's index.html is this folder's template with the spec inlined, the root composition attributes written
// into the HTML and GSAP loaded from the pinned HyperFrames install. Screens come from render.mjs's rules: real
// frames only with --footage (sha256 checked), otherwise labelled placeholders. Output: <out>/<job>/<job>.mp4 plus
// animate.json (hashes, approval state, check result). Nothing here publishes; unapproved assets stay review-only.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const dashboard = resolve(here, "../../../..");
const repo = resolve(dashboard, "..");
const args = process.argv.slice(2);
const flag = n => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };
const specPath = resolve(args.find(a => a.endsWith(".json")) || "");
if (!existsSync(specPath) || !flag("fonts")) throw new Error("usage: animate.mjs <spec.json> --fonts DIR [--mark PNG] [--footage FILE] [--jobs a,b] [--duration S]");

const spec = JSON.parse(readFileSync(specPath, "utf8"));
const brandFile = join(repo, ".agents/skills/media-engine-art-direction/brands", `${spec.brand}.json`);
const tokens = JSON.parse(readFileSync(brandFile, "utf8")).tokens;
const out = resolve(flag("out") || join(dashboard, "production-output/templates/product-panel", basename(specPath, ".json") + "-motion"));
const fonts = resolve(flag("fonts"));
const mark = flag("mark") && resolve(flag("mark"));
const only = flag("jobs") ? flag("jobs").split(",") : null;
const duration = +(flag("duration") || 5.5);
const screenPng = flag("screen") && resolve(flag("screen"));
if (screenPng && !existsSync(screenPng)) throw new Error(`no such screenshot: ${screenPng}`);
const sha = p => createHash("sha256").update(readFileSync(p)).digest("hex");

const hfRoot = [join(dashboard, "production/hyperframes/node_modules/hyperframes"), process.env.HYPERFRAMES_PKG].filter(Boolean).find(existsSync);
if (!hfRoot) throw new Error("install the pinned CLI first: (cd production/hyperframes && npm ci)");
const hf = join(hfRoot, "bin/hyperframes.mjs");
const gsap = join(hfRoot, "dist/vendor/npm/gsap@3.14.2/dist/gsap.min.js");
const hfVersion = JSON.parse(readFileSync(join(hfRoot, "package.json"), "utf8")).version;
const env = { ...process.env, HYPERFRAMES_NO_TELEMETRY: "1", DO_NOT_TRACK: "1" };

let footage = null;
if (flag("footage")) {
  const entry = JSON.parse(readFileSync(resolve(dashboard, spec.footage.lock), "utf8")).footage[spec.footage.key];
  const file = resolve(flag("footage"));
  if (sha(file) !== entry.sha256) throw new Error(`footage sha256 does not match the pinned ${entry.sha256}`);
  footage = { file, sha256: entry.sha256, asset_id: entry.asset_id, approval: entry.bundle_approval };
}

const template = readFileSync(join(here, "index.html"), "utf8");
const record = { spec: specPath.replace(repo + "/", ""), brand: spec.brand, hyperframes: hfVersion,
  template_sha256: sha(join(here, "index.html")), brand_sha256: sha(brandFile), footage: footage || "placeholder", jobs: [] };

for (const job of spec.jobs.filter(j => j.layout !== "carousel" && (!only || only.includes(j.name)))) {
  const dir = join(out, job.name);
  for (const d of ["assets/fonts", "assets/vendor", "assets/screens", "assets/brand"]) mkdirSync(join(dir, d), { recursive: true });
  for (const f of [...Object.values(tokens.display_font.files), ...Object.values(tokens.text_font.files)]) copyFileSync(join(fonts, f), join(dir, "assets/fonts", f));
  copyFileSync(gsap, join(dir, "assets/vendor/gsap.min.js"));
  if (mark) copyFileSync(mark, join(dir, "assets/brand/mark.png"));
  const screens = (job.screens || []).map((s, i) => {
    if (screenPng) { copyFileSync(screenPng, join(dir, `assets/screens/${i}.png`)); return { src: `assets/screens/${i}.png`, note: s.note }; }
    if (!footage) return { src: null, note: s.note };
    const png = join(dir, `assets/screens/${i}.png`);
    execFileSync("ffmpeg", ["-v", "error", "-y", "-ss", String(s.at), "-i", footage.file, "-frames:v", "1",
      "-vf", "scale=in_color_matrix=bt601:out_color_matrix=bt709", png]);
    return { src: `assets/screens/${i}.png`, note: s.note };
  });
  const [W, H] = job.size;
  const SPEC = { ...job, tokens, screens, duration, fontsDir: "assets/fonts", mark: mark ? "assets/brand/mark.png" : null };
  const html = template
    .replace('<div id="root"></div>', `<div id="root" data-composition-id="root" data-width="${W}" data-height="${H}" data-start="0" data-duration="${duration}" data-fps="30" data-layout-allow-overlap data-layout-allow-overflow></div>`)
    .replace("<script>\nconst S = window.SPEC;", `<script src="assets/vendor/gsap.min.js"></script>\n<script>window.SPEC = ${JSON.stringify(SPEC)};</script>\n<script>\nconst S = window.SPEC;`);
  if (html === template) throw new Error("template markers not found");
  writeFileSync(join(dir, "index.html"), html);

  let check;
  try { check = JSON.parse(execFileSync("node", [hf, "check", dir, "--json"], { env, encoding: "utf8" })); }
  catch (e) { check = e.stdout ? JSON.parse(e.stdout) : { error: String(e.message).slice(0, 400) }; }
  const real = footage || screenPng;
  const mp4 = join(dir, `${job.name}${real ? "" : "-placeholder"}.mp4`);
  let sound = null;
  if (!args.includes("--check-only")) {
    const picture = job.sound && !args.includes("--silent") ? join(dir, "picture.mp4") : mp4;
    execFileSync("node", [hf, "render", dir, "--fps", "30", "--crf", "16", "--no-browser-gpu", "--quiet", "-o", picture], { env, stdio: "inherit" });
    if (picture !== mp4) sound = await addSound(job, dir, picture, mp4);
  }
  record.jobs.push({ job: job.name, layout: job.layout, duration, check,
    file: existsSync(mp4) ? mp4.replace(dashboard + "/", "") : null, sha256: existsSync(mp4) ? sha(mp4) : null,
    screen: footage ? "pinned recording" : screenPng ? { screenshot_sha256: sha(screenPng) } : "placeholder", sound,
    use: footage && footage.approval === "approved" ? "eligible for review" : "review only" });
  console.log(job.name, existsSync(mp4) ? mp4 : "(check only)");
}

// Sound: beat times come from the page itself, so picture and sound can't drift apart.
async function addSound(job, dir, picture, mp4) {
  const { createRequire } = await import("node:module");
  const req = createRequire(join(process.cwd(), "noop.js"));
  let pw; try { pw = req("playwright"); } catch { pw = createRequire(import.meta.url)("playwright"); }
  const browser = await pw.chromium.launch();
  const page = await browser.newPage();
  await page.goto("file://" + join(dir, "index.html"));
  const beats = await page.evaluate(() => window.__beats);
  await browser.close();
  if (!beats) throw new Error(`${job.layout} has no beat table (window.__beats); render with --silent`);
  const cues = join(dir, "cues.json"), wav = join(dir, "sound.wav");
  writeFileSync(cues, JSON.stringify({ duration, beats, ...job.sound }, null, 2));
  execFileSync("python3", ["-I", join(here, "sound.py"), cues, wav], { stdio: "inherit" });
  const target = "I=-14:TP=-1.5:LRA=7";
  const m = JSON.parse((execFileSync("sh", ["-c", `ffmpeg -hide_banner -i "${wav}" -af loudnorm=${target}:print_format=json -f null - 2>&1`], { encoding: "utf8" })).match(/\{[\s\S]*\}/)[0]);
  const ln = `loudnorm=${target}:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true`;
  execFileSync("ffmpeg", ["-v", "error", "-y", "-i", picture, "-i", wav, "-filter_complex", `[1:a]${ln},aresample=48000[a]`, "-map", "0:v", "-map", "[a]",
    "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", mp4]);
  const scan = execFileSync("sh", ["-c", `ffmpeg -hide_banner -nostats -i "${mp4}" -af ebur128=peak=true -f null - 2>&1`], { encoding: "utf8" });
  const I = +scan.match(/Integrated loudness:\s+I:\s+(-?[\d.]+)/)[1], TP = +scan.match(/True peak:\s+Peak:\s+(-?[\d.]+)/)[1];
  return { synth: "sound.py (original, code-synthesized)", cues: job.sound, beats, encoded_lufs: I, encoded_true_peak_dbtp: TP,
    within_target: Math.abs(I + 14) <= 1 && TP <= -1.5 };
}

mkdirSync(out, { recursive: true });
writeFileSync(join(out, "animate.json"), JSON.stringify(record, null, 2) + "\n");
