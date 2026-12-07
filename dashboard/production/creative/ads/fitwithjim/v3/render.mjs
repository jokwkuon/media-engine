#!/usr/bin/env node
// Renders one v3 concept to a finished, verified master. Thin runner over existing tools:
//   picture  HyperFrames render of concepts/<id>/ (HTML + GSAP; footage via <video>, PNG frame extraction)
//   sound    audio/score.py (original synthesis) -> music + sfx stems, from audio/cues.<id>.json
//   mix      FFmpeg: music + sfx -> mix, two-pass loudnorm to -14 LUFS, true-peak ceiling -1.5 dBTP
//   master   H.264 High (copied from the picture pass), AAC-LC 48 kHz 256 kb/s, bt709 tags, faststart
//   verify   ffprobe, full decode (-xerror), EBU R128 on the ENCODED file, freeze/black detection, sha256
//
//   node production/creative/ads/fitwithjim/v3/render.mjs b-say-the-set [--version v1] [--variant NAME] [--picture-only|--reuse-picture]
//        [--repair-from PICTURE.mp4 --frames A B]   re-render only frames [A,B) and splice them into an earlier picture
// Authorization: every footage asset in inputs.lock.json is looked up in the capture bundle manifest (FWJ_BUNDLE).
// Missing, rejected or restricted assets stop the render. Output is always internal-review only: this script has no
// publish path and never reads or writes an approval. Public distribution needs owner approval of the asset version
// AND of the exact artifact (sha256), recorded outside this script.
// Output: production-output/creative-overhaul-2026-12-07/04-candidate/<id>/<version>/ (git-ignored).
// Approval fields are never read or written. Run prepare.mjs first.
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync, copyFileSync, chmodSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { homedir } from "node:os";

const here = dirname(fileURLToPath(import.meta.url));
const dashboard = resolve(here, "../../../../..");
const argv = process.argv.slice(2);
const id = argv[0];
const opt = n => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined; };
const version = opt("--version") || "v1";
const HF = process.env.HYPERFRAMES_BIN || [join(dashboard, "production/hyperframes/node_modules/.bin/hyperframes"),
  join(homedir(), "projects/media-engine/dashboard/production/hyperframes/node_modules/.bin/hyperframes")].find(existsSync);
const PY = process.env.VOICE_PYTHON || join(homedir(), ".local/share/media-engine-voice/bin/python");
const CHROME_LIBS = process.env.CHROME_LIBS || join(homedir(), ".local/share/media-engine-chrome-libs/root/usr/lib/x86_64-linux-gnu");
const LUFS = -14, TP = -1.5;


// 0. authorization gate (same rule for every render path: full, variant, repair)
const lock = JSON.parse(readFileSync(join(here, "inputs.lock.json"), "utf8"));
const bundleRoot = resolve(process.env.FWJ_BUNDLE || join(homedir(), "fwj-inbox/fitwithjim_capture_2026_12_07"));
const bundleAssets = JSON.parse(readFileSync(join(bundleRoot, "manifest.json"), "utf8")).assets || [];
const authorization = Object.values(lock.footage).map(f => {
  const a = bundleAssets.find(x => x.id === f.asset_id);
  if (!a) throw new Error(`authorization: ${f.asset_id} is not in the bundle manifest`);
  if (a.sha256 !== f.sha256) throw new Error(`authorization: ${f.asset_id} sha256 differs from the locked version`);
  if (["rejected", "restricted", "revoked"].includes(a.approval) || a.privacy === "private")
    throw new Error(`authorization: ${f.asset_id} is ${a.approval}/${a.privacy}; it may not be rendered`);
  return { asset_id: a.id, sha256: a.sha256, approval: a.approval, privacy: a.privacy, use: "internal review only" };
});
// --variant NAME: variants/<id>.<NAME>.json lists exact text replacements on the base composition (targeted repair,
// no copy of the concept in source). The patched copy is written under _work and rendered from there.
const variant = opt("--variant");
const work = join(dashboard, "production-output/creative-overhaul-2026-12-07/_work");
let concept = join(here, "concepts", id);
if (!existsSync(join(concept, "index.html"))) throw new Error(`no concept ${id}`);
if (variant) {
  const spec = JSON.parse(readFileSync(join(here, "variants", `${id}.${variant}.json`), "utf8"));
  let html = readFileSync(join(concept, "index.html"), "utf8");
  for (const [a, b] of spec.replace) {
    if (html.split(a).length !== 2) throw new Error(`variant ${variant}: text not found exactly once: ${a.slice(0, 60)}`);
    html = html.replace(a, b);
  }
  const dst = join(work, "variants", `${id}.${variant}`);
  mkdirSync(dst, { recursive: true });
  spawnSync("cp", ["-a", join(concept, "assets"), dst]);
  writeFileSync(join(dst, "index.html"), html);
  concept = dst;
}
const out = join(dashboard, "production-output/creative-overhaul-2026-12-07/04-candidate", variant ? `${id}.${variant}` : id, version);
mkdirSync(join(out, "stems"), { recursive: true });
const sha = p => createHash("sha256").update(readFileSync(p)).digest("hex");
const commands = {}, timings = {};
function run(name, cmd, args, env = {}) {
  const t = Date.now();
  const r = spawnSync(cmd, args, { encoding: "utf8", maxBuffer: 1 << 28, env: { ...process.env, ...env } });
  timings[name] = +((Date.now() - t) / 1000).toFixed(2);
  commands[name] = [cmd, ...args].map(a => (/^[\w@%+=:,./-]+$/.test(a) ? a : `'${a}'`)).join(" ");
  if (r.status !== 0) { process.stderr.write(r.stderr || ""); throw new Error(`${name} failed (${r.status})`); }
  return (r.stdout || "") + (r.stderr || "");
}

// 1. picture
const probe0 = f => JSON.parse(spawnSync("ffprobe", ["-v", "error", "-show_streams", "-show_format", "-of", "json", f], { encoding: "utf8" }).stdout);
const picture = join(out, "picture.mp4");
// rendered media is made read-only once written: a stray `ffmpeg -y … dir/*.mp4` once overwrote intermediate pictures
for (const f of [picture]) if (existsSync(f) && !argv.includes("--reuse-picture")) rmSync(f, { force: true });
const hfEnv = { HYPERFRAMES_NO_TELEMETRY: "1", LD_LIBRARY_PATH: [CHROME_LIBS, process.env.LD_LIBRARY_PATH].filter(Boolean).join(":") };
const repairFrom = opt("--repair-from");
let repair = null;
if (repairFrom) {
  // targeted repair: render only frames [A,B) of the changed composition, keep every other frame of the earlier picture
  const fi = argv.indexOf("--frames"), A = +argv[fi + 1], B = +argv[fi + 2];
  if (!(fi > 0 && B > A && A >= 0)) throw new Error("--repair-from needs --frames A B");
  const part = join(out, `repair-${A}-${B}.mp4`);
  run("picture", HF, ["render", concept, "--start", (A / 30).toFixed(4), "--end", (B / 30).toFixed(4), "--fps", "30",
    "--video-frame-format", "png", "--crf", "14", "--no-browser-gpu", "--quiet", "-o", part], hfEnv);
  const got = +probe0(part).streams[0].nb_frames;
  if (got !== B - A) throw new Error(`repair range rendered ${got} frames, expected ${B - A}`);
  run("splice", "ffmpeg", ["-v", "error", "-y", "-i", repairFrom, "-i", part, "-filter_complex",
    `[0:v]trim=end_frame=${A},setpts=PTS-STARTPTS[a];[1:v]setpts=PTS-STARTPTS[b];[0:v]trim=start_frame=${B},setpts=PTS-STARTPTS[c];[a][b][c]concat=n=3:v=1:a=0,format=yuv420p[v]`,
    "-map", "[v]", "-c:v", "libx264", "-profile:v", "high", "-crf", "14", "-preset", "medium", "-r", "30",
    "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv", "-movflags", "+faststart", picture]);
  repair = { from: repairFrom, from_sha256: sha(repairFrom), frames: [A, B], rendered_frames: got };
} else if (!argv.includes("--reuse-picture")) {
  run("picture", HF, ["render", concept, "--fps", "30", "--video-frame-format", "png", "--crf", "14", "--no-browser-gpu", "--quiet", "-o", picture], hfEnv);
}
const probe = probe0;
chmodSync(picture, 0o444);
const pic = probe(picture);
const duration = +pic.format.duration;
if (argv.includes("--picture-only")) { console.log(picture); process.exit(0); }

// 2. sound
const cuesFile = join(here, "audio", `cues.${id}.json`);
run("sound", PY, ["-I", join(here, "audio/score.py"), cuesFile, join(out, "stems")]);
// 3. mix: music under sfx, then two-pass loudnorm to the target; PCM ceiling below the target TP for AAC overshoot
const mixRaw = join(out, "stems/mix.prenorm.wav");
run("mix", "ffmpeg", ["-v", "error", "-y", "-i", join(out, "stems/music.wav"), "-i", join(out, "stems/sfx.wav"), "-filter_complex",
  "[0]volume=0.8[m];[1]volume=1.0[s];[m][s]amix=inputs=2:normalize=0,atrim=0:" + duration.toFixed(3), "-c:a", "pcm_s24le", mixRaw]);
const m1 = run("loudnorm1", "ffmpeg", ["-hide_banner", "-i", mixRaw, "-af", `loudnorm=I=${LUFS}:TP=${TP - 0.5}:LRA=11:print_format=json`, "-f", "null", "-"]);
const j = JSON.parse(m1.slice(m1.lastIndexOf("{"), m1.lastIndexOf("}") + 1));
const mix = join(out, "stems/mix.wav");
run("loudnorm2", "ffmpeg", ["-v", "error", "-y", "-i", mixRaw, "-af",
  `loudnorm=I=${LUFS}:TP=${TP - 0.5}:LRA=11:measured_I=${j.input_i}:measured_TP=${j.input_tp}:measured_LRA=${j.input_lra}:measured_thresh=${j.input_thresh}:offset=${j.target_offset}:linear=true,aresample=48000`,
  "-c:a", "pcm_s24le", mix]);

// 4. master
const master = join(out, `fwj-v3-${id}_${version}_1080x1920_30fps.mp4`);
rmSync(master, { force: true });
run("master", "ffmpeg", ["-v", "error", "-y", "-i", picture, "-i", mix, "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy",
  "-c:a", "aac", "-b:a", "256k", "-ar", "48000", "-ac", "2", "-shortest", "-movflags", "+faststart", master]);

chmodSync(master, 0o444);
// 5. verify on the encoded master
const M = probe(master);
const v = M.streams.find(s => s.codec_type === "video"), a = M.streams.find(s => s.codec_type === "audio");
run("decode", "ffmpeg", ["-v", "error", "-xerror", "-i", master, "-f", "null", "-"]);
const r128 = run("ebur128", "ffmpeg", ["-hide_banner", "-nostats", "-i", master, "-map", "0:a", "-af", "ebur128=peak=true", "-f", "null", "-"]);
const summary = r128.slice(r128.lastIndexOf("Summary:"));
const num = re => +(summary.match(re) || [])[1];
const freeze = run("freeze", "ffmpeg", ["-hide_banner", "-nostats", "-i", master, "-vf", "freezedetect=n=0.001:d=1.5,blackdetect=d=0.2:pix_th=0.02", "-an", "-f", "null", "-"]);
const record = {
  concept: id, version, variant: variant || null, rendered_at: new Date().toISOString(), master, sha256: sha(master),
  inputs: { composition_sha256: sha(join(concept, "index.html")), base_composition_sha256: sha(join(here, "concepts", id, "index.html")), cues_sha256: sha(cuesFile), lock: JSON.parse(readFileSync(join(here, "inputs.lock.json"), "utf8")).footage },
  video: { codec: v.codec_name, profile: v.profile, width: v.width, height: v.height, fps: v.r_frame_rate, frames: +v.nb_frames, pix_fmt: v.pix_fmt,
    color_space: v.color_space, color_transfer: v.color_transfer, color_primaries: v.color_primaries, color_range: v.color_range },
  audio: { codec: a.codec_name, profile: a.profile, sample_rate: +a.sample_rate, channels: a.channels, bit_rate: +a.bit_rate },
  duration_s: +M.format.duration,
  loudness_encoded: { integrated_lufs: num(/I:\s+(-?[\d.]+) LUFS/), lra_lu: num(/LRA:\s+(-?[\d.]+) LU/), true_peak_dbtp: num(/Peak:\s+(-?[\d.]+) dBFS/) },
  targets: { integrated_lufs: LUFS, true_peak_max_dbtp: TP },
  authorization, repair,
  freeze_and_black: freeze.split("\n").filter(l => /freeze_start|freeze_duration|black_start/.test(l)).map(l => l.replace(/^.*\] /, "")),
  timings_s: timings, commands,
  approval: "none: internal-review artifact. Not approved for distribution; needs owner approval of this exact sha256.",
};
for (const f of ["music.wav", "sfx.wav", "mix.wav"]) record[`stem_${f}`] = sha(join(out, "stems", f));
writeFileSync(join(out, "render.json"), JSON.stringify(record, null, 2));
copyFileSync(join(concept, "index.html"), join(out, "composition.snapshot.html"));
console.log(JSON.stringify({ master, sha256: record.sha256, duration: record.duration_s, loudness: record.loudness_encoded, timings }, null, 1));
