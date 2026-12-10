// Render the motivation template: frames from index.html (render(t)) piped to ffmpeg, then the score + VO mix.
//   node render.mjs <spec.json> --vo <dir with vo.wav + aligned vo.json> --screens <screen library dir (index.json)>
//        --fonts <Inter ttf dir> --mark <J png> --out <dir> [--fps 30] [--stills] [--only 1080x1920]
// Writes <out>/<id>-<W>x<H>.mp4, <id>-<W>x<H>.silent.mp4, <id>.srt, <id>-vo.wav and render.json (checksums, inputs).
import { spawn, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(join(here, "../../../../package.json"));
const { chromium } = require("playwright");
const argv = process.argv.slice(2);
const arg = (k, d) => { const i = argv.indexOf("--" + k); return i < 0 ? d : argv[i + 1]; };
const specPath = resolve(argv[0]);
const spec = JSON.parse(readFileSync(specPath, "utf8"));
const voDir = resolve(arg("vo")), lib = resolve(arg("screens")), fonts = resolve(arg("fonts")), mark = resolve(arg("mark"));
const out = resolve(arg("out")), fps = Number(arg("fps", 30));
const sha = p => createHash("sha256").update(readFileSync(p)).digest("hex");
mkdirSync(out, { recursive: true });

const vo = JSON.parse(readFileSync(join(voDir, "vo.json"), "utf8"));
if (!vo.lines?.[0]?.words) throw new Error("vo.json has no word timings: run align.py first");
const index = JSON.parse(readFileSync(join(lib, "index.json"), "utf8"));
const screens = {}, inputs = [];
for (const m of spec.finale.months) {
  const s = index.find(x => x.screen_id === spec.finale.screen_prefix + m);
  if (!s) throw new Error(`Screen ${spec.finale.screen_prefix + m} is not in the library`);
  if (sha(s.clean_path) !== s.clean_checksum) throw new Error(`Screen ${s.screen_id} changed since the library was built`);
  screens[m] = pathToFileURL(s.clean_path).href;
  inputs.push({ screen_id: s.screen_id, source_checksum: s.source_checksum, clean_checksum: s.clean_checksum });
}
const face = (fam, w, file, style = "normal") => `@font-face{font-family:'${fam}';font-weight:${w};font-style:${style};src:url(${pathToFileURL(join(fonts, file)).href})}`;
const fontCss = [face("Inter", 500, "Inter-Medium.ttf"), face("Inter", 600, "Inter-SemiBold.ttf"), face("Inter Display", 300, "InterDisplay-Light.ttf"),
  face("Inter Display", 700, "InterDisplay-Bold.ttf"), face("Inter Display", "800 900", "InterDisplay-Black.ttf")].join("\n");

const LIBS = process.env.CHROME_LIBS || join(process.env.HOME, ".local/share/media-engine-chrome-libs/root/usr/lib/x86_64-linux-gnu");
const browser = await chromium.launch({ args: ["--font-render-hinting=none", "--disable-gpu"],
  env: { ...process.env, LD_LIBRARY_PATH: [LIBS, process.env.LD_LIBRARY_PATH].filter(Boolean).join(":") } });
const formats = (arg("only") ? [arg("only").split("x").map(Number)] : spec.formats);
const record = { template: "motivation", spec: spec.id, spec_sha256: sha(specPath), template_sha256: sha(join(here, "index.html")),
  vo: { voice: vo.voice, sha256: sha(join(voDir, "vo.wav")), alignment: vo.alignment }, mark_sha256: sha(mark), screens: inputs, outputs: [] };

for (const [W, H] of formats) {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  await page.addInitScript(d => { window.__DATA = d; }, { spec, vo, W, H, screens, mark: pathToFileURL(mark).href });
  await page.goto(pathToFileURL(join(here, "index.html")).href);
  await page.addStyleTag({ content: fontCss });
  await page.evaluate(() => document.fonts.ready);
  const dur = await page.evaluate(() => window.__duration);
  const shot = async t => {
    await page.evaluate(x => window.render(x), t);
    await page.evaluate(() => Promise.all([...document.images].map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; }))));
    return page.screenshot({ type: "jpeg", quality: 92 });
  };
  const base = join(out, `${spec.id}-${W}x${H}`);
  if (argv.includes("--stills")) {
    const lines = vo.lines.map(l => l.start + (spec.lead ?? .6) + .9);
    for (const [i, t] of [...lines, dur - 6.5, dur - 4, dur - 1].entries()) writeFileSync(`${base}-still-${String(i).padStart(2, "0")}.jpg`, await shot(t));
    console.log("stills", W, H); await page.close(); continue;
  }
  const ff = spawn("ffmpeg", ["-v", "error", "-y", "-f", "image2pipe", "-framerate", String(fps), "-c:v", "mjpeg", "-i", "-",
    "-vf", "scale=out_range=tv,format=yuv420p", "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", "-color_range", "tv", "-movflags", "+faststart", `${base}.silent.mp4`], { stdio: ["pipe", "inherit", "inherit"] });
  const n = Math.round(dur * fps);
  for (let f = 0; f < n; f++) { if (!ff.stdin.write(await shot(f / fps))) await new Promise(r => ff.stdin.once("drain", r)); }
  ff.stdin.end(); await new Promise((r, j) => ff.on("close", c => c ? j(new Error("ffmpeg " + c)) : r()));
  await page.close();
  record.outputs.push({ size: [W, H], seconds: dur, silent: `${base}.silent.mp4` });
  console.log("video", W, H, dur.toFixed(2), "s");
}
await browser.close();
if (record.outputs.length) {
  // score + mix (Python, voice venv: numpy/scipy), VO stem and SRT copied next to the videos
  const py = process.env.VOICE_PYTHON || join(process.env.HOME, ".local/share/media-engine-voice/bin/python");
  execFileSync(py, [join(here, "score.py"), specPath, join(voDir, "vo.json"), join(voDir, "vo.wav"), out, ...record.outputs.map(o => o.silent)], { stdio: "inherit" });
  copyFileSync(join(voDir, "vo.wav"), join(out, `${spec.id}-vo.wav`));
  const lead = spec.lead ?? .6, ts = s => new Date(s * 1000).toISOString().slice(11, 23).replace(".", ",");
  writeFileSync(join(out, `${spec.id}.srt`), vo.lines.map((l, i) => `${i + 1}\n${ts(l.start + lead)} --> ${ts(l.end + lead)}\n${l.text}\n`).join("\n"));
  for (const o of record.outputs) { o.file = o.silent.replace(".silent.mp4", ".mp4"); o.sha256 = sha(o.file); }
  writeFileSync(join(out, "render.json"), JSON.stringify(record, null, 1));
}
