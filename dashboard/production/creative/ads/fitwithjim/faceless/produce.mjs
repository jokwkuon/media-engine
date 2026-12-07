#!/usr/bin/env node
// v2 producer: narrated, sound-designed product demos built on the v1 plate pass.
//
//   plate      render.mjs --plate-only (segments, masks, camera; cached by hash)
//   voice      creative/audio/voice.py (shared) (Kokoro-82M, local) -> one WAV per narration line (cached by spec hash)
//   alignment  HyperFrames transcribe (local whisper small.en) on the placed voice stem -> word timings
//   captions   script words timed from the ASR words, burned with libass (karaoke fill)
//   sound      audio/sound.py (original synthesis) -> bed + cues, placed by recipe
//   graphics   graphics/*.html rendered by HyperFrames (transparent MOV; opaque end card)
//   mix        voice + ducked bed + cues, two-pass loudnorm to the recipe target; stems kept separately
//
// Usage (from dashboard/):
//   node production/creative/ads/fitwithjim/faceless/produce.mjs RECIPE.json [--variant NAME]
//     [--set overlays.<id>.<field>=v] [--set narration.<line id>.text=v] [--set narration.voice=v]
//     [--bundle DIR] [--sources FILE] [--out DIR]
// Env: HYPERFRAMES_BIN (default: this checkout's or ~/projects/media-engine's production/hyperframes CLI),
//      VOICE_PYTHON (default ~/.local/share/media-engine-voice/bin/python), CHROME_LIBS (extra LD_LIBRARY_PATH for headless Chrome).
// Output: production-output/fwj-faceless-v2/<recipe id>/<variant>/ (git-ignored).
// Approval fields are never read or written; the canonical scene registry is not used (see README).
import { createHash } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { homedir } from "node:os";
import { assertBrandColours } from "../../../brand-guard.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const dashboard = resolve(here, "../../../../..");
const FFMPEG = process.env.MEDIA_FFMPEG || "ffmpeg";
const FFPROBE = process.env.MEDIA_FFPROBE || "ffprobe";
const VOICE_PY = process.env.VOICE_PYTHON || join(homedir(), ".local/share/media-engine-voice/bin/python");
const CHROME_LIBS = process.env.CHROME_LIBS || join(homedir(), ".local/share/media-engine-chrome-libs/root/usr/lib/x86_64-linux-gnu");
const HF = process.env.HYPERFRAMES_BIN || [join(dashboard, "production/hyperframes/node_modules/.bin/hyperframes"),
  join(homedir(), "projects/media-engine/dashboard/production/hyperframes/node_modules/.bin/hyperframes")].find(existsSync);
const t0 = Date.now(); const timings = {};
const stage = (name, fn) => { const s = Date.now(); const r = fn(); timings[name] = +((Date.now() - s) / 1000).toFixed(2); return r; };

// ---------- args / recipe ----------
const argv = process.argv.slice(2);
const opt = n => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined; };
const opts = n => argv.flatMap((a, i) => (a === n ? [argv[i + 1]] : []));
const recipePath = argv.find((a, i) => !a.startsWith("--") && !(i > 0 && argv[i - 1].startsWith("--") && argv[i - 1] !== "--force-plate"));
if (!recipePath) { console.error("Usage: produce.mjs RECIPE.json [--variant NAME] [--set k=v]..."); process.exit(2); }
const base = JSON.parse(readFileSync(recipePath, "utf8"));
assertBrandColours(base.brand ?? "fitwithjim", base, recipePath, { historical: argv.includes("--historical") });
const variant = opt("--variant") || "default";
const R = structuredClone(base);
function patchOverlay(id, patch) { const o = R.overlays.find(x => x.id === id); if (o) Object.assign(o, patch); else R.overlays.push({ id, ...patch }); }
if (variant !== "default") {
  const v = base.variants?.[variant]; if (!v) throw new Error(`Unknown variant ${variant}`);
  for (const [id, p] of Object.entries(v.overlays ?? {})) patchOverlay(id, p);
  for (const [id, p] of Object.entries(v.narration ?? {})) { if (id === "voice" || id === "speed") R.narration[id] = p; else Object.assign(R.narration.lines.find(l => l.id === id), p); }
  for (const [id, p] of Object.entries(v.graphics ?? {})) Object.assign(R.graphics.find(g => g.id === id).vars, p);
}
for (const s of opts("--set")) {
  const eq = s.indexOf("="); const path = s.slice(0, eq).split("."); const val = s.slice(eq + 1);
  if (path[0] === "overlays" && path.length === 3) patchOverlay(path[1], { [path[2]]: val });
  else if (path[0] === "narration" && path.length === 2) R.narration[path[1]] = /^[\d.]+$/.test(val) ? Number(val) : val;
  else if (path[0] === "narration" && path.length === 3) Object.assign(R.narration.lines.find(l => l.id === path[1]), { [path[2]]: val });
  else throw new Error(`Unsupported --set ${s}`);
}
const outRoot = resolve(opt("--out") || join(dashboard, "production-output/fwj-faceless-v2"));
const work = join(outRoot, R.id); const outDir = join(work, variant);
mkdirSync(outDir, { recursive: true });
const FPS = R.plate.output.fps, W = R.plate.output.width, H = R.plate.output.height;
const hash = o => createHash("sha256").update(typeof o === "string" ? o : JSON.stringify(o)).digest("hex").slice(0, 16);
const sha256File = p => createHash("sha256").update(readFileSync(p)).digest("hex");
const run = (cmd, args, env) => { const r = spawnSync(cmd, args, { stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, ...env }, maxBuffer: 1 << 28 }); if (r.status !== 0) { process.stderr.write(r.stderr?.toString() ?? ""); throw new Error(`${cmd} exited ${r.status}`); } return r.stdout.toString(); };
const q = a => (/^[\w@%+=:,./-]+$/.test(a) ? a : `'${String(a).replaceAll("'", `'\\''`)}'`);
const commands = {};
const num = x => (Math.round(x * 1000) / 1000).toString();

// ---------- 1. plate ----------
const plateRecipe = join(work, "plate-recipe.json");
writeFileSync(plateRecipe, JSON.stringify({ id: R.id, ...R.plate, styles: {}, overlays: [] }, null, 2));
const plateArgs = [join(here, "render.mjs"), plateRecipe, "--plate-only", "--out", outRoot];
if (opt("--bundle")) plateArgs.push("--bundle", opt("--bundle"));
if (opt("--use")) plateArgs.push("--use", opt("--use"));
plateArgs.push("--sources", opt("--sources") || join(dashboard, "production-output/fwj-faceless/sources.local.json"));
const P = stage("plate", () => JSON.parse(run(process.execPath, plateArgs)));
commands.plate = P.command;
const plateDur = P.duration_s; const edl = P.edl;
const tail = R.tail; const TOTAL = +(plateDur + tail.duration - tail.xfade).toFixed(3);

// ---------- 2. narration ----------
const N = R.narration;
const voiceSpec = { voice: N.voice, speed: N.speed ?? 1, lang: "en-us", lines: N.lines.map(l => ({ id: l.id, text: l.text, ...(l.say ? { say: l.say } : {}) })) };
const voiceDir = join(work, `voice-${hash(voiceSpec)}`);
if (!existsSync(join(voiceDir, "lines.json"))) {
  mkdirSync(voiceDir, { recursive: true }); writeFileSync(join(voiceDir, "spec.json"), JSON.stringify(voiceSpec, null, 2));
  stage("voice", () => run(VOICE_PY, ["-I", join(here, "../../../audio/voice.py"), join(voiceDir, "spec.json"), voiceDir]));
} else timings.voice = "cached";
const voiced = JSON.parse(readFileSync(join(voiceDir, "lines.json"), "utf8"));
commands.voice = [VOICE_PY, "-I", join(here, "../../../audio/voice.py"), join(voiceDir, "spec.json"), voiceDir].map(q).join(" ");

// time references: number | "segN[+x]" | "tail[+x]" | "line:ID[+x]" | "lineEnd:ID[+x]" | "word:ID:WORD[+x]" (resolved after alignment)
let words = null;
function T(ref) {
  if (typeof ref === "number") return ref;
  if (ref === "end") return TOTAL;
  const m = /^([a-zA-Z]+\d*)(?::([\w-]+))?(?::([\w'-]+))?([+-][\d.]+)?$/.exec(ref); if (!m) throw new Error(`Bad time ${ref}`);
  const off = m[4] ? +m[4] : 0;
  if (m[1].startsWith("seg")) return edl[+m[1].slice(3)].start + off;
  if (m[1] === "tail") return plateDur - tail.xfade + off;
  if (m[1] === "line") return lineAt(m[2]) + off;
  if (m[1] === "lineEnd") return lineAt(m[2]) + voiced.lines.find(l => l.id === m[2]).duration + off;
  if (m[1] === "word") { if (!words) throw new Error("word refs need alignment"); const w = words.find(x => x.line === m[2] && x.norm === m[3].toLowerCase()); if (!w) throw new Error(`word ${m[2]}:${m[3]} not found`); return w.start + off; }
  throw new Error(`Bad time ${ref}`);
}
function lineAt(id) { const l = N.lines.find(x => x.id === id); return T(l.at); }

// place lines -> voice stem
const placed = N.lines.map(l => { const v = voiced.lines.find(x => x.id === l.id); return { id: l.id, text: l.text, at: +T(l.at).toFixed(3), duration: v.duration, end: +(T(l.at) + v.duration).toFixed(3), wav: v.wav }; });
placed.forEach((p, i) => { const nx = placed[i + 1]; if (nx && p.end > nx.at - 0.05) console.error(`warning: narration ${p.id} ends at ${p.end} and ${nx.id} starts at ${nx.at}`); if (p.end > TOTAL) console.error(`warning: narration ${p.id} runs past the end`); });
const stems = join(outDir, "stems"); mkdirSync(stems, { recursive: true });
const voiceStem = join(stems, "voice.wav");
{
  const ins = placed.flatMap(p => ["-i", p.wav]);
  const f = placed.map((p, i) => `[${i}:a]aformat=channel_layouts=mono,adelay=${Math.round(p.at * 1000)},apad=whole_dur=${num(TOTAL)}[v${i}]`).join(";") +
    `;${placed.map((_, i) => `[v${i}]`).join("")}amix=inputs=${placed.length}:normalize=0:duration=longest,atrim=0:${num(TOTAL)},volume=${R.mix.voice_gain_db}dB,pan=stereo|c0=c0|c1=c0[a]`;
  const args = ["-nostdin", "-v", "error", "-y", ...ins, "-filter_complex", f, "-map", "[a]", "-ar", "48000", "-c:a", "pcm_s24le", voiceStem];
  stage("voice_stem", () => run(FFMPEG, args)); commands.voice_stem = [FFMPEG, ...args].map(q).join(" ");
}

// ---------- 3. alignment (local whisper via HyperFrames, one clip per line) ----------
// Per-line clips keep whisper timestamps from drifting across the silences between lines; words are offset by placement.
const alignRoot = join(work, "align"); mkdirSync(alignRoot, { recursive: true });
const alignByLine = {}; let aligned = 0; const alignCmds = [];
for (const p of placed) {
  const dir = join(alignRoot, sha256File(p.wav).slice(0, 16)); const a16 = join(dir, "line16k.wav");
  if (!existsSync(join(dir, "transcript.json"))) {
    mkdirSync(dir, { recursive: true });
    run(FFMPEG, ["-nostdin", "-v", "error", "-y", "-i", p.wav, "-af", "adelay=300,apad=pad_dur=0.4", "-ac", "1", "-ar", "16000", a16]);
    run(HF, ["transcribe", a16, "--model", "small.en", "--engine", "whisper", "--json"], { HYPERFRAMES_NO_TELEMETRY: "1" }); aligned++;
  }
  alignCmds.push(`HYPERFRAMES_NO_TELEMETRY=1 ${q(HF)} transcribe ${q(a16)} --model small.en --engine whisper --json`);
  const tj = JSON.parse(readFileSync(join(dir, "transcript.json"), "utf8"));
  alignByLine[p.id] = (Array.isArray(tj) ? tj : tj.words).map(w => ({ text: w.text, start: p.at + w.start - 0.3, end: p.at + w.end - 0.3 }));
}
timings.align = aligned ? `${aligned} line(s)` : "cached";
commands.align = alignCmds.join("\n");
// Assign ASR words to lines by time, then map script words onto them (equal counts: 1:1; otherwise proportional by index).
const norm = s => s.toLowerCase().replace(/[^a-z0-9']/g, "");
words = [];
const alignment = placed.map(p => {
  const line = N.lines.find(l => l.id === p.id);
  const aw = alignByLine[p.id];
  const script = (typeof line.caption === "string" ? line.caption : line.text).split(/\s+/).filter(Boolean);
  const spoken = line.text.split(/\s+/).filter(Boolean);
  const mapped = script.map((s, i) => {
    const j = aw.length === script.length ? i : Math.min(aw.length - 1, Math.floor(i * aw.length / script.length));
    const a = aw[j] ?? { start: p.at + i * p.duration / script.length, end: p.at + (i + 1) * p.duration / script.length };
    const endA = aw.length === script.length ? a.end : (aw[Math.min(aw.length - 1, Math.floor((i + 1) * aw.length / script.length) - 1)]?.end ?? a.end);
    return { line: p.id, text: s, norm: norm(spoken[i] ?? s), start: +a.start.toFixed(3), end: +Math.min(p.end, Math.max(endA, a.start + 0.08)).toFixed(3) };
  });
  words.push(...mapped);
  const asrText = aw.map(w => w.text).join(" ");
  const sameCount = aw.length === script.length;
  return { id: p.id, script: line.text, caption: typeof line.caption === "string" ? line.caption : (line.caption === false ? null : line.text), asr: asrText, words_script: script.length, words_asr: aw.length, mapping: sameCount ? "1:1" : "proportional" };
});

// ---------- 4. sound ----------
const S = R.sound;
const soundDir = join(work, `sound-${hash({ seed: S.seed, TOTAL, gen: sha256File(join(here, "audio/sound.py")) })}`);
if (!existsSync(join(soundDir, "sound.json"))) stage("sound", () => run(VOICE_PY, ["-I", join(here, "audio/sound.py"), soundDir, String(TOTAL), "--seed", String(S.seed)]));
else timings.sound = "cached";
commands.sound = [VOICE_PY, "-I", join(here, "audio/sound.py"), soundDir, String(TOTAL), "--seed", String(S.seed)].map(q).join(" ");
const cues = S.cues.filter(c => c.enabled !== false).map(c => ({ ...c, at_s: +T(c.at).toFixed(3) }));
const sfxStem = join(stems, "sfx.wav"), musicStem = join(stems, "music.wav"), mixWav = join(stems, "mix.wav");
{
  const ins = cues.flatMap(c => ["-i", join(soundDir, `${c.name}.wav`)]);
  const f = (cues.length ? cues.map((c, i) => `[${i}:a]volume=${c.gain_db}dB,adelay=${Math.round(c.at_s * 1000)}|${Math.round(c.at_s * 1000)},apad=whole_dur=${num(TOTAL)}[c${i}]`).join(";") +
    `;${cues.map((_, i) => `[c${i}]`).join("")}amix=inputs=${cues.length}:normalize=0:duration=longest,atrim=0:${num(TOTAL)}[a]` : `anullsrc=r=48000:cl=stereo,atrim=0:${num(TOTAL)}[a]`);
  const args = ["-nostdin", "-v", "error", "-y", ...ins, "-filter_complex", f, "-map", "[a]", "-ar", "48000", "-ac", "2", "-c:a", "pcm_s24le", sfxStem];
  run(FFMPEG, args); commands.sfx_stem = [FFMPEG, ...args].map(q).join(" ");
  // music: bed at recipe gain, ducked under the voice (sidechain), written as its own stem
  const d = S.bed.duck;
  const margs = ["-nostdin", "-v", "error", "-y", "-i", join(soundDir, "bed.wav"), "-i", voiceStem, "-filter_complex",
    `[0:a]volume=${S.bed.gain_db}dB,atrim=0:${num(TOTAL)}[bed];[1:a]aformat=channel_layouts=stereo,asplit[k][kk];[bed][k]sidechaincompress=threshold=${d.threshold}:ratio=${d.ratio}:attack=${d.attack}:release=${d.release}:makeup=1[a];[kk]anullsink`,
    "-map", "[a]", "-ar", "48000", "-c:a", "pcm_s24le", musicStem];
  run(FFMPEG, margs); commands.music_stem = [FFMPEG, ...margs].map(q).join(" ");
}
// mix: sum stems, two-pass linear loudnorm to target
const M = R.mix;
const sumF = `[0:a][1:a][2:a]amix=inputs=3:normalize=0:duration=longest,atrim=0:${num(TOTAL)}`;
const ln = (() => { const r = spawnSync(FFMPEG, ["-nostdin", "-hide_banner", "-i", voiceStem, "-i", musicStem, "-i", sfxStem, "-filter_complex", `${sumF},loudnorm=I=${M.target_lufs}:TP=${M.true_peak}:LRA=11:print_format=json`, "-f", "null", "-"], { encoding: "utf8" }); return JSON.parse(r.stderr.slice(r.stderr.lastIndexOf("{"), r.stderr.lastIndexOf("}") + 1)); })();
const mixArgs = ["-nostdin", "-v", "error", "-y", "-i", voiceStem, "-i", musicStem, "-i", sfxStem, "-filter_complex",
  `${sumF},loudnorm=I=${M.target_lufs}:TP=${M.true_peak}:LRA=11:measured_I=${ln.input_i}:measured_TP=${ln.input_tp}:measured_LRA=${ln.input_lra}:measured_thresh=${ln.input_thresh}:offset=${ln.target_offset}:linear=true,aresample=48000[a]`,
  "-map", "[a]", "-ac", "2", "-c:a", "pcm_s24le", mixWav];
stage("mix", () => run(FFMPEG, mixArgs)); commands.mix = [FFMPEG, ...mixArgs].map(q).join(" ");

// ---------- 5. graphics (HyperFrames) ----------
function fill(tpl, vars) { return readFileSync(join(here, tpl), "utf8").replace(/\{\{(\w+)\}\}/g, (m, k) => (k in vars ? String(vars[k]) : m)); }
function hfRender(id, tpl, vars, format) {
  const key = hash({ tpl: readFileSync(join(here, tpl), "utf8"), vars, format });
  const dir = join(work, "graphics", `${id}-${key}`); const out = join(dir, `${id}.${format}`);
  if (!existsSync(out)) {
    mkdirSync(dir, { recursive: true }); writeFileSync(join(dir, "index.html"), fill(tpl, vars));
    run(HF, ["render", dir, "--format", format, "-o", out, "--quiet", "--no-browser-gpu", "--fps", String(FPS)], { HYPERFRAMES_NO_TELEMETRY: "1", LD_LIBRARY_PATH: [CHROME_LIBS, process.env.LD_LIBRARY_PATH].filter(Boolean).join(":") });
  }
  commands[`graphics_${id}`] = `HYPERFRAMES_NO_TELEMETRY=1 LD_LIBRARY_PATH=${q(CHROME_LIBS)} ${q(HF)} render ${q(dir)} --format ${format} -o ${q(out)} --quiet --no-browser-gpu --fps ${FPS}`;
  return out;
}
const graphics = stage("graphics", () => (R.graphics ?? []).filter(g => g.enabled !== false).map(g => {
  const start = +T(g.start).toFixed(3); const dur = +(g.end ? T(g.end) - start : g.duration).toFixed(3);
  return { id: g.id, start, duration: dur, file: hfRender(g.id, g.template, { ...g.vars, duration: dur }, "mov") };
}));
const tailFile = stage("tail", () => hfRender("tail", tail.template, { ...tail.vars, duration: tail.duration }, "mp4"));

// ---------- 6. ASS: labels, headlines, callouts, captions ----------
const ass = buildAss();
const assPath = join(outDir, `${R.id}.${variant}.ass`); writeFileSync(assPath, ass);

// ---------- 7. composite + encode ----------
const finalPath = join(outDir, `${R.id}_${variant}_${W}x${H}_${FPS}fps.mp4`);
{
  const ins = ["-i", P.plate, ...graphics.flatMap(g => ["-i", g.file]), "-i", tailFile, "-i", mixWav];
  let f = `[0:v]setpts=PTS-STARTPTS[b0]`; let last = "b0";
  graphics.forEach((g, i) => { f += `;[${i + 1}:v]setpts=PTS-STARTPTS+${num(g.start)}/TB[g${i}];[${last}][g${i}]overlay=0:0:eof_action=pass:format=auto[b${i + 1}]`; last = `b${i + 1}`; });
  const assEsc = assPath.replaceAll(":", "\\:").replaceAll("'", "\\'");
  const ti = graphics.length + 1, ai = graphics.length + 2;
  f += `;[${last}]ass=${assEsc},fps=${FPS},format=yuv420p,setsar=1,settb=1/${FPS}[main];[${ti}:v]fps=${FPS},scale=${W}:${H},format=yuv420p,setsar=1,settb=1/${FPS}[tl]`;
  f += `;[main][tl]xfade=transition=fade:duration=${tail.xfade}:offset=${num(plateDur - tail.xfade)},trim=end_frame=${Math.round(TOTAL * FPS)},format=yuv420p[v]`;
  const args = ["-nostdin", "-v", "error", "-y", ...ins, "-filter_complex", f, "-map", "[v]", "-map", `${ai}:a`, "-r", String(FPS),
    "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-profile:v", "high", "-pix_fmt", "yuv420p", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv",
    "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-t", num(TOTAL), "-movflags", "+faststart", finalPath];
  stage("composite", () => run(FFMPEG, args)); commands.composite = [FFMPEG, ...args].map(q).join(" ");
}

// ---------- 8. measure + record ----------
const meas = (() => { const r = spawnSync(FFMPEG, ["-nostdin", "-hide_banner", "-i", finalPath, "-vn", "-af", "ebur128=peak=true:framelog=quiet", "-f", "null", "-"], { encoding: "utf8" }); const s = r.stderr.slice(r.stderr.lastIndexOf("Summary")); const g = re => +(re.exec(s)?.[1]); return { integrated_lufs: g(/I:\s+(-?[\d.]+) LUFS/), lra_lu: g(/LRA:\s+(-?[\d.]+) LU/), true_peak_dbtp: g(/Peak:\s+(-?[\d.]+) dBFS/) }; })();
const stemMeas = Object.fromEntries(["voice", "music", "sfx", "mix"].map(n => { const r = spawnSync(FFMPEG, ["-nostdin", "-hide_banner", "-i", join(stems, `${n}.wav`), "-af", "ebur128=peak=true:framelog=quiet", "-f", "null", "-"], { encoding: "utf8" }); const s = r.stderr.slice(r.stderr.lastIndexOf("Summary")); return [n, { integrated_lufs: +(/I:\s+(-?[\d.]+) LUFS/.exec(s)?.[1]), true_peak_dbtp: +(/Peak:\s+(-?[\d.]+) dBFS/.exec(s)?.[1]) }]; }));
const probe = JSON.parse(execFileSync(FFPROBE, ["-v", "error", "-show_entries", "format=duration:stream=codec_name,width,height,avg_frame_rate,nb_frames,sample_rate,channels", "-of", "json", finalPath]));
const finalSha = sha256File(finalPath);
const record = {
  recipe: relative(dashboard, resolve(recipePath)), recipe_id: R.id, variant, output: finalPath, sha256: finalSha, duration_s: TOTAL, probe,
  loudness: { final: meas, target: { integrated_lufs: M.target_lufs, true_peak_dbtp: M.true_peak }, stems: stemMeas },
  plate: { path: P.plate, key: P.plate_key, rebuilt: P.rebuilt, duration_s: plateDur }, edl, sources: P.sources,
  narration: { voice: N.voice, speed: N.speed ?? 1, model: voiced.model, lines: placed }, alignment, words, cues, graphics,
  tail: { file: tailFile, ...tail }, stems: { voice: voiceStem, music: musicStem, sfx: sfxStem, mix: mixWav }, captions_ass: assPath,
  claims_supported: R.claims_supported, claims_not_supported: R.claims_not_supported, commands, timings_s: { ...timings, total: +((Date.now() - t0) / 1000).toFixed(2) },
  rendered_at: new Date().toISOString(),
};
writeFileSync(join(outDir, "render.json"), JSON.stringify(record, null, 2) + "\n");
console.log(JSON.stringify({ video: finalPath, sha256: finalSha, duration_s: TOTAL, loudness: meas, timings_s: record.timings_s }, null, 2));

// ---------- ASS builder ----------
function buildAss() {
  const st = R.styles;
  const color = hex => `&H00${hex.slice(5, 7)}${hex.slice(3, 5)}${hex.slice(1, 3)}`.toUpperCase();
  const tc = s => { const cs = Math.max(0, Math.round(s * 100)); const h = Math.floor(cs / 360000), m = Math.floor(cs / 6000) % 60, sec = Math.floor(cs / 100) % 60, c = cs % 100; return `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}.${String(c).padStart(2, "0")}`; };
  const esc = s => String(s).replaceAll("\\", "\\\\").replaceAll("{", "(").replaceAll("}", ")").replaceAll("\n", "\\N");
  const rr = (w, h, r) => `m ${r} 0 l ${w - r} 0 b ${w} 0 ${w} 0 ${w} ${r} l ${w} ${h - r} b ${w} ${h} ${w} ${h} ${w - r} ${h} l ${r} ${h} b 0 ${h} 0 ${h} 0 ${h - r} l 0 ${r} b 0 0 0 0 ${r} 0`;
  const circ = r => { const k = 0.5523 * r; return `m ${r} 0 b ${r + k} 0 ${2 * r} ${r - k} ${2 * r} ${r} b ${2 * r} ${r + k} ${r + k} ${2 * r} ${r} ${2 * r} b ${r - k} ${2 * r} 0 ${r + k} 0 ${r} b 0 ${r - k} ${r - k} 0 ${r} 0`; };
  const sl = (name, s, align = 7, ml = 0, mr = 0) => `Style: ${name},${s.font},${s.size},${color(s.color)},${color(s.color2 ?? s.color)},${color(s.outline ?? "#000000")},&H96000000,${s.bold ? -1 : 0},0,0,0,100,100,${s.spacing ?? 0},0,1,${s.border ?? 0},${s.shadow ?? 0},${align},${ml},${mr},0,1`;
  const L = []; const ev = (layer, a, b, style, text) => L.push(`Dialogue: ${layer},${tc(a)},${tc(b)},${style},,0,0,0,,${text}`);
  const fadeTag = o => `\\fad(${Math.round((o.fade_in ?? 0.15) * 1000)},${Math.round((o.fade_out ?? 0.12) * 1000)})`;
  for (const o of R.overlays) {
    if (o.enabled === false) continue;
    const a = T(o.start), b = T(o.end); const fd = fadeTag(o);
    if (o.type === "pill") {
      const s = st.pill, tone = st.tones[o.tone]; const w = o.w ?? Math.round(o.text.length * s.size * 0.68) + 2 * s.pad_x, h = s.size + 2 * s.pad_y;
      ev(5, a, b, "Pill", `{\\an7\\pos(${o.x},${o.y})\\p1\\bord0\\shad0\\1c${color(tone.fill)}${fd}}${rr(w, h, h / 2)}{\\p0}`);
      ev(6, a, b, "Pill", `{\\an4\\pos(${o.x + s.pad_x},${o.y + h / 2})\\1c${color(tone.text)}${fd}}${esc(o.text.toUpperCase())}`);
    } else if (o.type === "headline") {
      ev(10, a, b, "Headline", `{\\an7\\pos(${o.x},${o.y})${o.size ? `\\fs${o.size}` : ""}\\fscx96\\fscy96\\t(0,180,\\fscx100\\fscy100)${fd}}${esc(o.text)}`);
    } else if (o.type === "marker") {
      ev(10, a, b, "Marker", `{\\an9\\pos(${o.x},${o.y})${o.size ? `\\fs${o.size}` : ""}${fd}}${esc(o.text)}`);
    } else if (o.type === "highlight") {
      const s = st.highlight; const grow = o.grow ? `\\fscx${o.grow}\\fscy${o.grow}\\t(0,220,\\fscx100\\fscy100)` : "";
      ev(7, a, b, "Shape", `{\\an7\\pos(${o.x},${o.y})\\p1\\bord${o.border_w ?? s.border_w}\\3c${color(o.color ?? s.color)}\\1a&HFF&\\shad0${grow}${fd}}${rr(o.w, o.h, o.radius ?? s.radius)}{\\p0}`);
    } else if (o.type === "underline") { // a lime rail that wipes in under a title (title-handoff option B)
      if (o.glow) ev(6, a, b, "Shape", `{\\an7\\pos(${o.x},${o.y})\\p1\\bord0\\shad0\\blur${o.glow}\\1a&H70&\\1c${color(o.color ?? st.highlight.color)}\\clip(${o.x - 20},${o.y - 30},${o.x - 20},${o.y + o.h + 30})\\t(0,${o.wipe_ms ?? 260},\\clip(${o.x - 20},${o.y - 30},${o.x + o.w + 20},${o.y + o.h + 30}))${fd}}${rr(o.w, o.h, o.h / 2)}{\\p0}`);
      ev(7, a, b, "Shape", `{\\an7\\pos(${o.x},${o.y})\\p1\\bord0\\shad0\\1c${color(o.color ?? st.highlight.color)}\\clip(${o.x},${o.y - 2},${o.x},${o.y + o.h + 2})\\t(0,${o.wipe_ms ?? 260},\\clip(${o.x},${o.y - 2},${o.x + o.w},${o.y + o.h + 2}))${fd}}${rr(o.w, o.h, o.h / 2)}{\\p0}`);
    } else if (o.type === "ring") {
      const s = st.highlight; ev(7, a, b, "Shape", `{\\an7\\pos(${o.cx - o.r},${o.cy - o.r})\\p1\\bord${o.border_w ?? s.border_w}\\3c${color(o.color ?? s.color)}\\1a&HFF&\\shad0\\fscx108\\fscy108\\t(0,260,\\fscx100\\fscy100)${fd}}${circ(o.r)}{\\p0}`);
    } else if (o.type === "panel") {
      const s = st.panel, tone = st.tones[o.tone ?? "demo"];
      ev(8, a, b, "Shape", `{\\an7\\pos(${o.x},${o.y})\\p1\\bord0\\shad0\\1c${color(tone.fill)}${fd}}${rr(o.w, o.h, s.radius)}{\\p0}`);
      ev(9, a, b, "Kicker", `{\\an7\\pos(${o.x + s.pad},${o.y + s.pad})\\1c${color(tone.text)}${fd}}${esc((o.kicker ?? "Demo prompt").toUpperCase())}`);
      ev(9, a, b, "PanelText", `{\\an7\\pos(${o.x + s.pad},${o.y + s.pad + st.kicker.size + 14})\\1c${color(tone.text)}${fd}}${esc(o.text)}`);
    } else if (o.type === "kicker") {
      ev(10, a, b, "Kicker", `{\\an7\\pos(${o.x},${o.y})\\1c${color(st.tones[o.tone ?? "muted"].fill)}${fd}}${esc(o.text.toUpperCase())}`);
    } else throw new Error(`Unknown overlay type ${o.type}`);
  }
  // narration captions: chunks of words, karaoke fill timed from the aligned words
  const C = R.captions;
  if (C?.enabled !== false) {
    const all = []; // chunks across every line, so a chunk never outlives the next caption
    for (const p of placed) {
      const line = N.lines.find(l => l.id === p.id); if (line.caption === false) continue;
      const ws = words.filter(w => w.line === p.id); let chunk = [];
      for (const w of ws) { const txt = [...chunk, w].map(x => x.text).join(" "); if (chunk.length && (txt.length > C.max_chars)) { all.push(chunk); chunk = []; } chunk.push(w); if (/[.,?!:;—]$/.test(w.text) && chunk.map(x => x.text).join(" ").length >= C.min_chars) { all.push(chunk); chunk = []; } }
      if (chunk.length) all.push(chunk);
    }
    all.forEach((c, i) => {
      const a = c[0].start - C.lead, next = all[i + 1], sameLine = next && next[0].line === c[0].line;
      let b = sameLine ? next[0].start - C.lead : c[c.length - 1].end + C.hold;
      if (next) b = Math.min(b, next[0].start - C.lead - 0.02);
      let k = ""; let cursor = a;
      for (const w of c) { const pre = Math.max(0, Math.round((w.start - cursor) * 100)); if (pre) k += `{\\k${pre}}`; k += `{\\kf${Math.max(1, Math.round((w.end - w.start) * 100))}}${esc(w.text)} `; cursor = w.end; }
      ev(12, a, b, "Caption", `{\\an2\\pos(${C.x},${C.y})\\fad(80,60)}${k.trim()}`);
    });
  }
  return ["[Script Info]", "ScriptType: v4.00+", `PlayResX: ${W}`, `PlayResY: ${H}`, "WrapStyle: 0", "ScaledBorderAndShadow: yes", "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    sl("Headline", st.headline, 7, st.margin, st.margin), sl("Caption", st.caption, 2, st.margin, st.margin), sl("Kicker", st.kicker, 7, st.margin, st.margin),
    sl("Pill", st.pill), sl("Marker", st.marker), sl("Shape", { font: st.caption.font, size: 10, color: "#FFFFFF" }),
    sl("PanelText", st.panel_text, 7, st.panel.margin_l, st.panel.margin_r),
    "", "[Events]", "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text", ...L, ""].join("\n");
}
