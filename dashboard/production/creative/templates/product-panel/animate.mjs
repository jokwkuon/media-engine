#!/usr/bin/env node
// Turns each job of a spec into a HyperFrames project and renders it with the pinned CLI.
//
//   node production/creative/templates/product-panel/animate.mjs <spec.json> --fonts DIR [--mark PNG] [--use test|production] [--placeholder]
//        [--screen PNG] [--jobs a-panel,b-hero-number] [--duration 5.5] [--out DIR] [--check-only] [--silent]
//
// Real screen, two ways: asset references resolved through the product vault (screens.mjs; frames are cut at the spec's
// source times) or --screen <png> (a plain phone screenshot; recorded by sha256 in animate.json, review only).
// Sound: jobs with a "sound" block get an original synthesized track (sound.py) on the timeline's own beat table
// (window.__beats), normalized to -14 LUFS / -1.5 dBTP and measured again on the encoded file.
//   (run from dashboard/)
//
// The project's index.html is this folder's template with the spec inlined, the root composition attributes written
// into the HTML and GSAP loaded from the pinned HyperFrames install. Screens come from render.mjs's rules: real
// frames only from authorized vault assets (sha256 checked), otherwise labelled placeholders. Output: <out>/<job>/<job>.mp4 plus
// animate.json (hashes, approval state, check result). Nothing here publishes; unapproved assets stay review-only.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { resolveScreens, usageOf } from "./screens.mjs";

// Vault blobs are read-only (0440); a working copy must be replaceable on the next render.
function copyPrivate(from, to) { rmSync(to, { force: true }); copyFileSync(from, to); chmodSync(to, 0o600); }
import { authorizeRenderAsset } from "../../assets/product-library.mjs";
import { renderContactWav } from "../../contact-sound.mjs";
import { auditAudioFile } from "../../audio-cue-audit.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const voicePy = join(here, "../../audio/voice.py");
const dashboard = resolve(here, "../../../..");
const repo = resolve(dashboard, "..");
const args = process.argv.slice(2);
const flag = n => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };
const specPath = resolve(args.find(a => a.endsWith(".json")) || "");
if (!existsSync(specPath) || !flag("fonts")) throw new Error("usage: animate.mjs <spec.json> --fonts DIR [--mark PNG] [--use test|production] [--jobs a,b] [--duration S]");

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

// Screens resolve by asset reference through the private product vault (screens.mjs), for one explicit use.
const use = usageOf(args);
const placeholder = !screenPng && (args.includes("--placeholder") || (!process.env.MEDIA_ENGINE_PRODUCT_VAULT && !args.includes("--use")));
if (flag("footage")) throw new Error("--footage FILE is retired: screens resolve by asset_id through MEDIA_ENGINE_PRODUCT_VAULT (see screens.mjs)");
const footage = placeholder || screenPng ? null : true;
if (screenPng && use !== "test") throw new Error("--screen PNG is an unregistered file: only a private --use test render may use it");
const markFile = mark || (spec.mark_asset && !placeholder ? (await authorizeRenderAsset({ assetId: spec.mark_asset.asset_id,
  sha256: spec.mark_asset.sha256, use, productId: spec.product ?? spec.brand, brand: spec.brand })).path : null);

const template = readFileSync(join(here, "index.html"), "utf8");
const record = { spec: specPath.replace(repo + "/", ""), brand: spec.brand, hyperframes: hfVersion,
  template_sha256: sha(join(here, "index.html")), brand_sha256: sha(brandFile), use, screens: footage ? [] : (screenPng ? "screenshot" : "placeholder"),
  mark: markFile ? { sha256: sha(markFile), asset: spec.mark_asset?.asset_id ?? null } : null, jobs: [] };

for (const job of spec.jobs.filter(j => j.layout !== "carousel" && (!only || only.includes(j.name)))) {
  const dir = join(out, job.name);
  for (const d of ["assets/fonts", "assets/vendor", "assets/screens", "assets/brand"]) mkdirSync(join(dir, d), { recursive: true });
  for (const f of [...Object.values(tokens.display_font.files), ...Object.values(tokens.text_font.files)]) copyFileSync(join(fonts, f), join(dir, "assets/fonts", f));
  copyFileSync(gsap, join(dir, "assets/vendor/gsap.min.js"));
  if (markFile) copyPrivate(markFile, join(dir, "assets/brand/mark.png"));
  let screens;
  let inputs = [];
  if (screenPng) screens = (job.screens || []).map((s, i) => { copyFileSync(screenPng, join(dir, `assets/screens/${i}.png`)); return { src: `assets/screens/${i}.png`, note: s.note }; });
  else {
    const resolved = await resolveScreens(spec, job, { use, dashboard, outDir: join(dir, "assets/screens"), placeholder });
    inputs = resolved.inputs;
    screens = resolved.screens.map(x => ({ src: x.file ? "assets/screens/" + basename(x.file) : null, note: x.note }));
    if (footage) record.screens.push(...inputs.map(x => ({ job: job.name, ...x })));
  }
  const [W, H] = job.size;
  const SPEC = { ...job, tokens, screens, duration, fontsDir: "assets/fonts", mark: markFile ? "assets/brand/mark.png" : null };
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
    screen: footage ? inputs : screenPng ? { screenshot_sha256: sha(screenPng) } : "placeholder", sound, use,
    review: footage && inputs.length && inputs.every(x => x.approval === "approved") ? "eligible for review" : "review only" });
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
  const cues = join(dir, "cues.json");
  let wav = join(dir, "sound.wav");
  // Use real animation beat times; sound settings cannot override the timeline.
  const contact=job.sound?.palette==="contact";
  if(contact&&job.voice)throw Error("contact palette is a sparse no-voice mix; author a separate voice mix");
  writeFileSync(cues, JSON.stringify({ ...job.sound, duration, beats }, null, 2));
  if(contact){
    const plan=await renderContactWav(wav,{duration,beats,events:job.sound.events});
    execFileSync("ffmpeg",["-nostdin","-v","error","-i",picture,"-i",wav,"-map","0:v:0","-map","1:a:0","-c:v","copy","-c:a","aac","-b:a","192k","-shortest","-movflags","+faststart",mp4]);
    const audit=await auditAudioFile(dir,{path:basename(mp4),source:"Original modeled contact track",permission:"Studio-generated sound; private technical inspection",allowedUse:"private-study"},plan.audit);
    if(audit.status!=="energy-check-passed")throw Error("contact audio failed authored cues: "+audit.findings.join("; "));
    return {synth:"contact-sound.mjs",palette:"contact",plan,audit:{status:audit.status,findings:audit.findings,peakDbfs:audit.peakDbfs},creativeAccepted:false};
  }
  execFileSync("python3", ["-I", join(here, "sound.py"), cues, wav], { stdio: "inherit" });
  let voice = null;
  if (job.voice) {
    // Synthetic voice, local (Kokoro-82M via the shared voice.py): lines placed at spec times, the bed ducked under them.
    const vdir = join(dir, "voice"), vspec = join(dir, "voice.json");
    writeFileSync(vspec, JSON.stringify({ voice: job.voice.voice, speed: job.voice.speed ?? 1.0, lang: "en-us", lines: job.voice.lines }, null, 2));
    execFileSync(process.env.MEDIA_VOICE_PYTHON || join(process.env.HOME, ".local/share/media-engine-voice/bin/python"),
      ["-I", voicePy, vspec, vdir], { stdio: "inherit" });
    const made = JSON.parse(readFileSync(join(vdir, "lines.json"), "utf8"));
    const placed = job.voice.lines.map(l => ({ ...made.lines.find(m => m.id === l.id), at: l.at, role: l.role ?? "narrator" }));
    for (const l of placed) if (l.at + l.duration > duration) throw new Error(`voice line ${l.id} ends at ${(l.at + l.duration).toFixed(2)} s, after the ${duration} s cut`);
    const ins = placed.flatMap(l => ["-i", l.wav]);
    const delays = placed.map((l, i) => `[${i + 1}:a]adelay=${Math.round(l.at * 1000)}|${Math.round(l.at * 1000)},apad[v${i}]`).join(";");
    const mixed = join(dir, "mix.wav");
    execFileSync("ffmpeg", ["-v", "error", "-y", "-i", wav, ...ins, "-filter_complex",
      `${delays};${placed.map((_, i) => `[v${i}]`).join("")}amix=inputs=${placed.length}:normalize=0:duration=longest,pan=stereo|c0=c0|c1=c0,asplit[vo][sc];` +
      `[0:a][sc]sidechaincompress=threshold=0.02:ratio=8:attack=15:release=350[bed];[bed][vo]amix=inputs=2:normalize=0:weights=1 1.6:duration=first[out]`,
      "-map", "[out]", "-t", String(duration), "-c:a", "pcm_s24le", "-ar", "48000", mixed]);
    wav = mixed;
    voice = { engine: made.model, voice: made.voice, lines: placed.map(({ wav: _w, ...l }) => l), note: "synthetic voice; no recorded speech is used" };
  }
  const target = "I=-14:TP=-2.0:LRA=7";   // PCM target; AAC encoding adds up to ~0.5 dB of true peak
  const m = JSON.parse((execFileSync("sh", ["-c", `ffmpeg -hide_banner -i "${wav}" -af loudnorm=${target}:print_format=json -f null - 2>&1`], { encoding: "utf8" })).match(/\{[\s\S]*\}/)[0]);
  const ln = `loudnorm=${target}:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true`;
  execFileSync("ffmpeg", ["-v", "error", "-y", "-i", picture, "-i", wav, "-filter_complex", `[1:a]${ln},aresample=48000[a]`, "-map", "0:v", "-map", "[a]",
    "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", mp4]);
  const scan = execFileSync("sh", ["-c", `ffmpeg -hide_banner -nostats -i "${mp4}" -af ebur128=peak=true -f null - 2>&1`], { encoding: "utf8" });
  const I = +scan.match(/Integrated loudness:\s+I:\s+(-?[\d.]+)/)[1], TP = +scan.match(/True peak:\s+Peak:\s+(-?[\d.]+)/)[1];
  return { synth: "sound.py (original, code-synthesized)", voice, cues: job.sound, beats, encoded_lufs: I, encoded_true_peak_dbtp: TP,
    within_target: Math.abs(I + 14) <= 1 && TP <= -1.5 };
}

mkdirSync(out, { recursive: true });
writeFileSync(join(out, "animate.json"), JSON.stringify(record, null, 2) + "\n");
