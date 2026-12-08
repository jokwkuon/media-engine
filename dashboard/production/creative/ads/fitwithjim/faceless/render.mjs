#!/usr/bin/env node
// Faceless product-demo renderer for FitWithJim screen recordings.
//
// A recipe (recipes/*.json) describes the cut in two layers:
//   plate:    which source frames are used (segments), privacy masks, and the camera (punch-in / pan).
//             Rendering it decodes and resamples the source, so it is the slow pass. It is cached by hash.
//   overlays: every word on screen (hook, captions, labels, prompt panels). Burned with libass on top of
//             the cached plate, so changing text, or switching variants, re-runs only this fast pass.
//
// Usage (from dashboard/):
//   node production/creative/ads/fitwithjim/faceless/render.mjs RECIPE.json \
//     [--variant NAME] [--set overlays.hook.text="New hook"]... \
//     [--bundle DIR] [--sources FILE] [--out DIR] [--force-plate]
//
// Sources: a recipe names each source by key with a pinned sha256. A key with `asset_id` resolves through the
// FitWithJim bundle manifest (--bundle). Any other key resolves through a local JSON map (--sources, default
// production-output/fwj-faceless/sources.local.json), which stays out of Git. Every file is hash-checked.
// Output: production-output/fwj-faceless/<recipe id>/<variant>/ (git-ignored): the MP4, the .ass captions,
// and render.json (EDL with source timecodes, hashes, the exact ffmpeg commands).
//
// Approval: this renderer never reads or writes approval fields and does not use the scene registry, so an
// asset's `approval: review_required` stays as it is. Output is a private review file, not a publishable ad.
import { createHash } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { createReadStream, existsSync, mkdirSync, readFileSync, writeFileSync, statSync } from "node:fs";
import { dirname, join, resolve, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { authorizeRenderAsset, usageFromArgs } from "../../../assets/product-library.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const FFMPEG = process.env.MEDIA_FFMPEG || "ffmpeg";
const FFPROBE = process.env.MEDIA_FFPROBE || "ffprobe";
const PLATE_VERSION = 2;

// ---------- args ----------
const argv = process.argv.slice(2);
const recipePath = argv.find(a => !a.startsWith("--") && !isOptValue(a));
function isOptValue(a) { const i = argv.indexOf(a); return i > 0 && ["--variant", "--set", "--bundle", "--sources", "--out", "--use"].includes(argv[i - 1]); }
const opt = name => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };
const opts = name => argv.flatMap((a, i) => (a === name ? [argv[i + 1]] : []));
if (!recipePath) {
  console.error("Usage: render.mjs RECIPE.json [--variant NAME] [--set path=value]... [--bundle DIR] [--sources FILE] [--out DIR] [--force-plate]");
  process.exit(2);
}

// ---------- recipe ----------
const base = JSON.parse(readFileSync(recipePath, "utf8"));
const variantName = opt("--variant") || "default";
const recipe = structuredClone(base);
if (variantName !== "default") {
  const v = base.variants?.[variantName];
  if (!v) throw new Error(`Unknown variant ${variantName}. Have: default, ${Object.keys(base.variants ?? {}).join(", ")}`);
  for (const [id, patch] of Object.entries(v.overlays ?? {})) {
    const o = recipe.overlays.find(x => x.id === id);
    if (o) Object.assign(o, patch); else recipe.overlays.push({ id, ...patch });
  }
}
for (const s of opts("--set")) {
  const eq = s.indexOf("="); const path = s.slice(0, eq).split("."); const value = s.slice(eq + 1);
  if (path[0] !== "overlays" || path.length !== 3) throw new Error(`--set supports overlays.<id>.<field>=value, got ${s}`);
  const o = recipe.overlays.find(x => x.id === path[1]);
  if (!o) throw new Error(`No overlay with id ${path[1]}`);
  o[path[2]] = /^-?\d+(\.\d+)?$/.test(value) ? Number(value) : value;
}

const { width: W, height: H, fps: FPS } = recipe.output;
const win = recipe.layout.window;           // {x, y, w, h, radius}
const pad = recipe.layout.source_pad;       // {w, h, x, y}: padded source canvas, aspect must equal window
if (Math.abs(pad.w / pad.h - win.w / win.h) > 1e-6) throw new Error("source_pad aspect must equal window aspect");
const k = pad.w / win.w;                    // padded-canvas px per window px

// ---------- sources ----------
const dashboard = resolve(here, "../../../../..");
const outRoot = resolve(opt("--out") || join(dashboard, "production-output/fwj-faceless"));
const sourcesFile = resolve(opt("--sources") || join(outRoot, "sources.local.json"));
const localSources = existsSync(sourcesFile) ? JSON.parse(readFileSync(sourcesFile, "utf8")) : {};
const bundle = opt("--bundle") || process.env.FWJ_BUNDLE;
const use = usageFromArgs(argv);
const manifest = bundle ? JSON.parse(readFileSync(join(bundle, "manifest.json"), "utf8")) : null;

async function sha256(path) {
  return new Promise((ok, fail) => {
    const h = createHash("sha256");
    createReadStream(path).on("data", d => h.update(d)).on("end", () => ok(h.digest("hex"))).on("error", fail);
  });
}
const resolved = {};
for (const [key, src] of Object.entries(recipe.sources)) {
  let path;
  if (src.asset_id) {
    // Authorization at the execution boundary: the pinned version, from the private product vault, for this use.
    const a = await authorizeRenderAsset({ assetId: src.asset_id, sha256: src.sha256, use, productId: "fitwithjim" });
    if (manifest && manifest.assets.find(x => x.id === src.asset_id)?.sha256 !== src.sha256) throw new Error(`Bundle manifest sha256 for ${src.asset_id} differs from the recipe pin`);
    path = a.path;
    src.approval = a.approval; src.privacy = a.privacy; src.use = use; // reported, never changed
  } else {
    // Unregistered local files are never authorized beyond a private test render.
    if (use !== "test") throw new Error(`Source ${key} is not a registered product asset; it can only be used with --use test`);
    path = localSources[key];
    if (!path) throw new Error(`Source ${key} has no path: add "${key}": "/abs/path" to ${sourcesFile}`);
  }
  if (!existsSync(path)) throw new Error(`Missing source file for ${key}: ${path}`);
  const got = await sha256(path);
  if (got !== src.sha256) throw new Error(`sha256 mismatch for ${key}: expected ${src.sha256}, got ${got}`);
  const probe = JSON.parse(execFileSync(FFPROBE, ["-v", "error", "-show_entries", "stream=codec_type,width,height,color_range,color_space", "-of", "json", path]));
  const v = probe.streams.find(s => s.codec_type === "video");
  resolved[key] = { path, width: v.width, height: v.height, range: v.color_range === "pc" ? "pc" : "tv", matrix: { bt709: "bt709", bt470bg: "bt601", smpte170m: "bt601" }[v.color_space] ?? "bt709", hasAudio: probe.streams.some(s => s.codec_type === "audio") };
}

// ---------- edit decision list ----------
let cursor = 0;
const edl = recipe.segments.map((s, i) => {
  const dur = +(s.out - s.in).toFixed(4); const hold = s.hold ?? 0;
  const e = { index: i, source: s.source, in: s.in, out: s.out, hold, start: +cursor.toFixed(4), end: +(cursor + dur + hold).toFixed(4), note: s.note };
  cursor += dur + hold; return e;
});
const DUR = +cursor.toFixed(4);
const frames = Math.round(DUR * FPS);
const resolveTime = t => (t === "end" ? DUR : typeof t === "string" && t.startsWith("seg") ? segTime(t) : t);
function segTime(t) { // "seg3" = start of segment 3, "seg3+0.4" = 0.4 s after it
  const m = /^seg(\d+)([+-][\d.]+)?$/.exec(t); if (!m) throw new Error(`Bad time ${t}`);
  return edl[+m[1]].start + (m[2] ? +m[2] : 0);
}

// ---------- plate filter graph ----------
const num = x => (Math.round(x * 10000) / 10000).toString();
function track(keys, field) { // smoothstep-eased piecewise function of T (seconds), written as an ffmpeg expression
  const pts = keys.map(c => [resolveTime(c.t), c[field]]);
  let expr = num(pts[pts.length - 1][1]);
  for (let i = pts.length - 2; i >= 0; i--) {
    const [t0, v0] = pts[i]; const [t1, v1] = pts[i + 1];
    const seg = v0 === v1 || t1 === t0 ? num(v0)
      : (() => { const p = `clip((T-${num(t0)})/${num(t1 - t0)},0,1)`; return `(${num(v0)}+${num(v1 - v0)}*${p}*${p}*(3-2*${p}))`; })();
    expr = `if(lt(T,${num(t1)}),${seg},${expr})`;
  }
  return expr.replaceAll("T", `(in/${FPS})`);
}
const cam = recipe.camera;
const S = track(cam, "s"), CX = track(cam, "cx"), CY = track(cam, "cy");
// Visible source rectangle: window is win.w x win.h window px; s = window px per source px.
const X0 = `(${pad.x}+${CX}-${win.w / 2}/(${S}))`, Y0 = `(${pad.y}+${CY}-${win.h / 2}/(${S}))`;
const X1 = `(${X0}+${win.w}/(${S}))`, Y2 = `(${Y0}+${win.h}/(${S}))`;
// perspective maps those source points to the padded canvas corners (same size as the padded canvas)
const persp = `perspective=x0='${X0}':y0='${Y0}':x1='${X1}':y1='${Y0}':x2='${X0}':y2='${Y2}':x3='${X1}':y3='${Y2}':interpolation=cubic:sense=source:eval=frame`;

const inputs = []; const chains = [];
edl.forEach((e, i) => {
  const src = resolved[e.source];
  inputs.push("-ss", num(e.in), "-t", num(e.out - e.in + 0.5), "-i", src.path);
  const masks = (recipe.masks ?? []).filter(m => m.source === e.source && m.to > e.in && m.from < e.out)
    .map(m => `drawbox=x=${m.x}:y=${m.y}:w=${m.w}:h=${m.h}:color=${m.color ?? "black"}:t=fill:enable='between(t,${num(m.from - e.in)},${num(m.to - e.in)})'`);
  if (src.width + pad.x > pad.w || src.height + pad.y > pad.h) throw new Error("source does not fit source_pad");
    // Screen recordings are full range (yuvj420p). Convert to limited-range BT.709 before masking so mask black matches screen black.
  const conv = `scale=in_range=${src.range}:out_range=tv:in_color_matrix=${src.matrix}:out_color_matrix=bt709,format=yuv420p`;
  const parts = [`fps=${FPS}`, "setpts=PTS-STARTPTS", `trim=duration=${num(e.out - e.in)}`, "setpts=PTS-STARTPTS", conv, ...masks,
    `pad=${pad.w}:${pad.h}:${pad.x}:${pad.y}:black`];
  if (e.hold) parts.push(`tpad=stop_mode=clone:stop_duration=${num(e.hold)}`);
  chains.push(`[${i}:v]${parts.join(",")}[s${i}]`);
});
const n = edl.length;
const framePng = join(outRoot, recipe.id, `frame-${win.w}x${win.h}-${W}x${H}.png`);
const graph = [
  ...chains,
  `${edl.map((_, i) => `[s${i}]`).join("")}concat=n=${n}:v=1:a=0,setsar=1[cat]`,
  `[cat]${persp},scale=${win.w}:${win.h}:flags=lanczos,format=yuv420p[win]`,
  `color=c=black:s=${W}x${H}:r=${FPS}:d=${num(DUR)}[bg]`,
  `[bg][win]overlay=${win.x}:${win.y}:shortest=1[base]`,
  `[base][${n}:v]overlay=0:0:format=auto,format=yuv420p,trim=end_frame=${frames}[v]`,
].join(";\n");

// ---------- the static frame around the window (background + rounded hole + hairline border) ----------
function makeFrame() {
  if (existsSync(framePng)) return;
  mkdirSync(dirname(framePng), { recursive: true });
  const bg = recipe.layout.background; // {top, bottom} hex
  const [t, b] = [bg.top, bg.bottom].map(h => [0, 2, 4].map(o => parseInt(h.slice(1 + o, 3 + o), 16)));
  const ch = i => `(${t[i]}+(${b[i] - t[i]})*Y/${H})`;
  const cx = win.x + win.w / 2, cy = win.y + win.h / 2, r = win.radius;
  const d = `(hypot(max(abs(X-${cx})-${win.w / 2 - r},0),max(abs(Y-${cy})-${win.h / 2 - r},0))+min(max(abs(X-${cx})-${win.w / 2 - r},abs(Y-${cy})-${win.h / 2 - r}),0)-${r})`;
  const border = `clip(1.5-abs(${d}+1.5),0,1)`; // ~3 px ring just inside the edge
  const outside = `clip(${d}+0.5,0,1)`;
  const bc = recipe.layout.border.map(Number);
  const mix = i => `(${outside}*${ch(i)}+(1-${outside})*${bc[i]})`;
  const alpha = `255*max(${outside},${border}*${recipe.layout.border_alpha})`;
  run(FFMPEG, ["-nostdin", "-v", "error", "-y", "-f", "lavfi", "-i", `color=c=black:s=${W}x${H}:d=1,format=rgba`,
    "-vf", `geq=r='${mix(0)}':g='${mix(1)}':b='${mix(2)}':a='${alpha}'`, "-frames:v", "1", framePng]);
}

function run(cmd, args) {
  const r = spawnSync(cmd, args, { stdio: ["ignore", "inherit", "inherit"] });
  if (r.status !== 0) throw new Error(`${cmd} exited ${r.status}`);
}
const q = a => (/^[\w@%+=:,./-]+$/.test(a) ? a : `'${a.replaceAll("'", `'\\''`)}'`);

// ---------- plate (cached) ----------
const plateKey = createHash("sha256").update(JSON.stringify({ PLATE_VERSION, sources: Object.fromEntries(Object.entries(recipe.sources).map(([k2, s]) => [k2, s.sha256])), segments: recipe.segments, masks: recipe.masks, camera: recipe.camera, layout: recipe.layout, output: recipe.output })).digest("hex").slice(0, 16);
const plate = join(outRoot, recipe.id, `plate-${plateKey}.mp4`);
const graphFile = join(outRoot, recipe.id, `plate-${plateKey}.filtergraph`);
const plateArgs = ["-nostdin", "-v", "error", "-y", ...inputs, "-loop", "1", "-framerate", String(FPS), "-i", framePng,
  "-/filter_complex", graphFile, "-map", "[v]", "-r", String(FPS), "-c:v", "libx264", "-preset", "medium", "-crf", "12", "-pix_fmt", "yuv420p", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv", "-an", plate];
let plateBuilt = false;
if (!existsSync(plate) || argv.includes("--force-plate")) {
  makeFrame();
  writeFileSync(graphFile, graph + "\n");
  console.error(`plate ${plateKey}: rendering ${num(DUR)} s (${frames} frames)`);
  run(FFMPEG, plateArgs); plateBuilt = true;
} else console.error(`plate ${plateKey}: cached`);

// --plate-only: used by produce.mjs (v2), which adds its own graphics, captions and mix on top of this plate.
if (argv.includes("--plate-only")) {
  console.log(JSON.stringify({ plate, plate_key: plateKey, rebuilt: plateBuilt, duration_s: DUR, frames, edl,
    sources: Object.fromEntries(Object.entries(recipe.sources).map(([k2, s]) => [k2, { ...s, path: resolved[k2].path, source_audio: resolved[k2].hasAudio }])),
    command: [FFMPEG, ...plateArgs].map(q).join(" "), filtergraph: graphFile }));
  process.exit(0);
}

// ---------- overlays -> ASS ----------
const ass = buildAss(recipe.overlays);
const outDir = join(outRoot, recipe.id, variantName);
mkdirSync(outDir, { recursive: true });
const assPath = join(outDir, `${recipe.id}.${variantName}.ass`);
writeFileSync(assPath, ass);
const finalName = `${recipe.id}_${variantName}_${W}x${H}_${FPS}fps.mp4`;
const finalPath = join(outDir, finalName);
const assFilter = `ass=${assPath.replaceAll("\\", "/").replaceAll(":", "\\:").replaceAll("'", "\\'")}`;
const finalArgs = ["-nostdin", "-v", "error", "-y", "-i", plate, "-f", "lavfi", "-t", num(DUR), "-i", "anullsrc=r=48000:cl=stereo",
  "-vf", `${assFilter},format=yuv420p`, "-map", "0:v", "-map", "1:a", "-r", String(FPS), "-c:v", "libx264", "-preset", "slow", "-crf", "18",
  "-profile:v", "high", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv", "-c:a", "aac", "-b:a", "128k", "-ar", "48000", "-shortest", "-movflags", "+faststart", finalPath];
run(FFMPEG, finalArgs);
const finalSha = await sha256(finalPath);

const record = {
  recipe: relative(dashboard, resolve(recipePath)), recipe_id: recipe.id, variant: variantName, output: finalPath, sha256: finalSha,
  duration_s: DUR, frames, plate: { path: plate, key: plateKey, rebuilt: plateBuilt },
  sources: Object.fromEntries(Object.entries(recipe.sources).map(([k2, s]) => [k2, { ...s, path: resolved[k2].path, source_audio: resolved[k2].hasAudio }])),
  audio: Object.values(resolved).some(s => s.hasAudio) ? "source audio not used: silent track" : "silent track: no source has an audio stream",
  edl, overlays: recipe.overlays.map(o => ({ ...o, start: resolveTime(o.start), end: resolveTime(o.end) })),
  commands: { plate: [FFMPEG, ...plateArgs].map(q).join(" "), plate_filtergraph: graphFile, finish: [FFMPEG, ...finalArgs].map(q).join(" ") },
  rendered_at: new Date().toISOString(),
};
writeFileSync(join(outDir, "render.json"), JSON.stringify(record, null, 2) + "\n");
console.log(JSON.stringify({ video: finalPath, sha256: finalSha, duration_s: DUR, plate_cached: !plateBuilt }, null, 2));

// ---------- ASS builder ----------
function buildAss(overlays) {
  const st = recipe.styles;
  const color = hex => `&H00${hex.slice(5, 7)}${hex.slice(3, 5)}${hex.slice(1, 3)}`.toUpperCase();
  const tc = s => { const cs = Math.round(s * 100); const h = Math.floor(cs / 360000), m = Math.floor(cs / 6000) % 60, sec = Math.floor(cs / 100) % 60, c = cs % 100; return `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}.${String(c).padStart(2, "0")}`; };
  const esc = s => String(s).replaceAll("\\", "\\\\").replaceAll("{", "(").replaceAll("}", ")").replaceAll("\n", "\\N");
  const rr = (w, h, r) => `m ${r} 0 l ${w - r} 0 b ${w} 0 ${w} 0 ${w} ${r} l ${w} ${h - r} b ${w} ${h} ${w} ${h} ${w - r} ${h} l ${r} ${h} b 0 ${h} 0 ${h} 0 ${h - r} l 0 ${r} b 0 0 0 0 ${r} 0`;
  const styleLine = (name, s) => `Style: ${name},${s.font},${s.size},${color(s.color)},${color(s.color)},${color(s.outline ?? "#000000")},&H96000000,${s.bold ? -1 : 0},0,0,0,100,100,${s.spacing ?? 0},0,1,${s.border ?? 0},${s.shadow ?? 0},7,0,0,0,1`;
  const lines = [];
  const ev = (layer, start, end, style, text) => lines.push(`Dialogue: ${layer},${tc(start)},${tc(end)},${style},,0,0,0,,${text}`);
  // rough width estimate for pills / panels (Lato averages ~0.56 em per char in caps at this tracking)
  const textW = (s, size, f = 0.58) => Math.round(String(s).length * size * f);
  const fadeIn = 0.15;
  for (const o of overlays) {
    if (o.enabled === false) continue;
    const start = resolveTime(o.start), end = resolveTime(o.end);
    const fade = `\\fad(${Math.round((o.fade_in ?? fadeIn) * 1000)},${Math.round((o.fade_out ?? 0.12) * 1000)})`;
    if (o.type === "pill") {
      const s = st.pill; const tone = st.tones[o.tone ?? "neutral"];
      const w = o.w ?? textW(o.text, s.size, 0.68) + 2 * s.pad_x, h = s.size + 2 * s.pad_y;
      ev(5, start, end, "Pill", `{\\an7\\pos(${o.x},${o.y})\\p1\\bord0\\shad0\\1c${color(tone.fill)}\\1a&H${tone.fill_alpha ?? "00"}&${fade}}${rr(w, h, h / 2)}{\\p0}`);
      ev(6, start, end, "Pill", `{\\an4\\pos(${o.x + s.pad_x},${o.y + h / 2})\\1c${color(tone.text)}${fade}}${esc(o.text.toUpperCase())}`);
    } else if (o.type === "headline") {
      const pop = o.pop === false ? "" : `\\fscx96\\fscy96\\t(0,180,\\fscx100\\fscy100)`;
      ev(10, start, end, "Headline", `{\\an7\\pos(${o.x},${o.y})${o.size ? `\\fs${o.size}` : ""}${pop}${fade}}${esc(o.text)}`);
    } else if (o.type === "caption") {
      const s = st.caption;
      let y = o.y;
      if (o.kicker) { ev(10, start, end, "Kicker", `{\\an7\\pos(${o.x},${y})\\1c${color(st.tones[o.kicker_tone ?? "muted"].fill)}${fade}}${esc(o.kicker.toUpperCase())}`); y += st.kicker.size + 14; }
      ev(10, start, end, "Caption", `{\\an7\\pos(${o.x},${y})${o.size ? `\\fs${o.size}` : ""}${fade}}${esc(o.text)}`);
    } else if (o.type === "panel") { // visually distinct panel for rewritten / demo material
      const s = st.panel; const tone = st.tones[o.tone ?? "demo"];
      const w = o.w, h = o.h;
      ev(8, start, end, "Panel", `{\\an7\\pos(${o.x},${o.y})\\p1\\bord${s.border_w}\\3c${color(tone.text)}\\shad0\\1c${color(tone.fill)}${fade}}${rr(w, h, s.radius)}{\\p0}`);
      ev(9, start, end, "Kicker", `{\\an7\\pos(${o.x + s.pad},${o.y + s.pad})\\1c${color(tone.text)}${fade}}${esc((o.kicker ?? "Demo prompt").toUpperCase())}`);
      ev(9, start, end, "PanelText", `{\\an7\\pos(${o.x + s.pad},${o.y + s.pad + st.kicker.size + 16})\\1c${color(tone.text)}${fade}}${esc(o.text)}`);
    } else if (o.type === "marker") {
      ev(10, start, end, "Marker", `{\\an9\\pos(${o.x},${o.y})${o.size ? `\\fs${o.size}` : ""}${fade}}${esc(o.text)}`);
    } else if (o.type === "highlight") { // outline box drawn in window coordinates, e.g. to carry the eye across a match cut
      const s = st.highlight;
      ev(7, start, end, "Panel", `{\\an7\\pos(${o.x},${o.y})\\p1\\bord${s.border_w}\\3c${color(s.color)}\\1a&HFF&\\shad0${fade}}${rr(o.w, o.h, s.radius)}{\\p0}`);
    } else throw new Error(`Unknown overlay type ${o.type}`);
  }
  const panelWrap = st.panel; // libass wraps PanelText inside these margins
  return [
    "[Script Info]", "ScriptType: v4.00+", `PlayResX: ${W}`, `PlayResY: ${H}`, "WrapStyle: 0", "ScaledBorderAndShadow: yes", "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    styleLine("Headline", st.headline).replace(/,0,0,0,1$/, `,${st.margin},${st.margin},0,1`),
    styleLine("Caption", st.caption).replace(/,0,0,0,1$/, `,${st.margin},${st.margin},0,1`),
    styleLine("Kicker", st.kicker).replace(/,0,0,0,1$/, `,${st.margin},${st.margin},0,1`),
    styleLine("Pill", st.pill),
    styleLine("Marker", st.marker),
    styleLine("Panel", { font: st.caption.font, size: 10, color: "#FFFFFF" }),
    styleLine("PanelText", st.panel_text).replace(/,0,0,0,1$/, `,${panelWrap.margin_l},${panelWrap.margin_r},0,1`),
    "", "[Events]", "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text", ...lines, "",
  ].join("\n");
}
