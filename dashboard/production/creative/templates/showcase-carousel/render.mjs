// Render the showcase carousel: composite hero plates (plates.py), then slides at 1080x1350 and the 1080x1920 story.
//   node render.mjs <spec.json> --screens <library dir> --plates <dir with plate PNGs> --fonts <Inter dir> --mark <J png> --out <dir>
// Writes <id>-NN.png, <id>-story-NN.png, hero composites, strip.jpg and <id>-render.json (all inputs pinned by sha256).
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const { chromium } = createRequire(join(here, "../../../../package.json"))("playwright");
const argv = process.argv.slice(2);
const arg = k => { const i = argv.indexOf("--" + k); return i < 0 ? undefined : argv[i + 1]; };
const specPath = resolve(argv[0]), spec = JSON.parse(readFileSync(specPath, "utf8"));
const lib = resolve(arg("screens")), plates = resolve(arg("plates")), fonts = resolve(arg("fonts")), mark = resolve(arg("mark")), out = resolve(arg("out"));
const py = process.env.PLATES_PYTHON || join(process.env.HOME, "projects/media-engine/dashboard/production-output/v21-tools/comfy-venv/bin/python");
const sha = p => createHash("sha256").update(readFileSync(p)).digest("hex");
mkdirSync(out, { recursive: true });

const index = JSON.parse(readFileSync(join(lib, "index.json"), "utf8"));
const screens = {}, inputs = [];
const resolveScreen = id => {
  if (screens[id]) return index.find(x => x.screen_id === id).clean_path;
  const s = index.find(x => x.screen_id === id);
  if (!s) throw new Error(`Screen ${id} is not in the library`);
  if (s.clean_status === "manual") throw new Error(`Screen ${id} needs a manual status-bar clean first`);
  if (sha(s.clean_path) !== s.clean_checksum) throw new Error(`Screen ${id} changed since the library was built`);
  screens[id] = pathToFileURL(s.clean_path).href;
  inputs.push({ screen_id: id, source_checksum: s.source_checksum, clean_checksum: s.clean_checksum, synthetic_data: s.synthetic_data });
  return s.clean_path;
};
const heroes = {}, heroInputs = [];
spec.slides.forEach((sl, i) => {
  for (const id of sl.screens ?? []) resolveScreen(id);
  if (sl.layout !== "hero") return;
  const plate = join(plates, sl.plate), dst = join(out, `${spec.id}-hero-${i + 1}.png`);
  const info = JSON.parse(execFileSync(py, [join(here, "plates.py"), "composite", plate, resolveScreen(sl.screen), dst]).toString());
  heroes[i] = pathToFileURL(dst).href;
  heroInputs.push({ slide: i + 1, plate: sl.plate, plate_sha256: sha(plate), screen_id: sl.screen, quad: info.quad, composite_sha256: sha(dst), ai_realistic_people: true });
});

const face = (fam, w, file) => `@font-face{font-family:'${fam}';font-weight:${w};src:url(${pathToFileURL(join(fonts, file)).href})}`;
const css = [face("Inter", 500, "Inter-Medium.ttf"), face("Inter", 600, "Inter-SemiBold.ttf"), face("Inter Display", 300, "InterDisplay-Light.ttf"),
  face("Inter Display", 700, "InterDisplay-Bold.ttf"), face("Inter Display", "800 900", "InterDisplay-Black.ttf")].join("\n");
const LIBS = process.env.CHROME_LIBS || join(process.env.HOME, ".local/share/media-engine-chrome-libs/root/usr/lib/x86_64-linux-gnu");
const browser = await chromium.launch({ args: ["--font-render-hinting=none", "--disable-gpu"],
  env: { ...process.env, LD_LIBRARY_PATH: [LIBS, process.env.LD_LIBRARY_PATH].filter(Boolean).join(":") } });
const files = [];
for (const [W, H, tag] of [[1080, 1350, ""], [1080, 1920, "story-"]]) {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  await page.addInitScript(d => { window.__DATA = d; }, { spec, W, H, screens, heroes, mark: pathToFileURL(mark).href });
  await page.goto(pathToFileURL(join(here, "index.html")).href);
  await page.addStyleTag({ content: css });
  await page.evaluate(() => document.fonts.ready);
  for (let i = 0; i < spec.slides.length; i++) {
    await page.evaluate(k => window.slide(k), i);
    await page.evaluate(() => Promise.all([...document.images].map(m => m.complete ? 0 : new Promise(r => { m.onload = m.onerror = r; }))));
    const f = join(out, `${spec.id}-${tag}${String(i + 1).padStart(2, "0")}.png`);
    await page.screenshot({ path: f });
    files.push({ file: f, size: [W, H], sha256: sha(f) });
  }
  await page.close();
}
await browser.close();
const feed = files.filter(f => f.size[1] === 1350);
execFileSync("ffmpeg", ["-v", "error", "-y", ...feed.flatMap(f => ["-i", f.file]), "-filter_complex",
  feed.map((_, i) => `[${i}]scale=270:-1[v${i}]`).join(";") + ";" + feed.map((_, i) => `[v${i}]`).join("") + `hstack=${feed.length}`, join(out, `${spec.id}-strip.jpg`)]);
writeFileSync(join(out, `${spec.id}-render.json`), JSON.stringify({ template: "showcase-carousel", spec: spec.id, spec_sha256: sha(specPath),
  template_sha256: sha(join(here, "index.html")), plates_py_sha256: sha(join(here, "plates.py")), mark_sha256: sha(mark),
  screens: inputs, heroes: heroInputs, ai_realistic_people: heroInputs.length > 0, slides: files }, null, 1));
console.log(spec.id, files.length, "images");
