// Render a data-carousel spec to PNG slides (+ optional story variant) from real, cleaned screens.
//   node render.mjs <spec.json> --screens <screen library dir> --fonts <Inter ttf dir> --mark <J png> --out <dir> [--story]
// Every screen_id must exist in the library and its clean file must still match its checksum. Writes slides-NN.png,
// strip.jpg and render.json (template/spec checksums, screens with source + clean checksums, slide checksums).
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
const lib = resolve(arg("screens")), fonts = resolve(arg("fonts")), mark = resolve(arg("mark")), out = resolve(arg("out"));
const sha = p => createHash("sha256").update(readFileSync(p)).digest("hex");
mkdirSync(out, { recursive: true });

const ids = new Set();
for (const s of spec.slides) { if (s.screen) ids.add(s.screen); for (const st of s.stages ?? []) if (st.screen) ids.add(st.screen); }
const index = JSON.parse(readFileSync(join(lib, "index.json"), "utf8"));
const screens = {}, inputs = [];
for (const id of ids) {
  const s = index.find(x => x.screen_id === id);
  if (!s) throw new Error(`Screen ${id} is not in the library`);
  if (s.clean_status === "manual") throw new Error(`Screen ${id} needs a manual status-bar clean first`);
  if (sha(s.clean_path) !== s.clean_checksum) throw new Error(`Screen ${id} changed since the library was built`);
  screens[id] = pathToFileURL(s.clean_path).href;
  inputs.push({ screen_id: id, source_checksum: s.source_checksum, clean_checksum: s.clean_checksum, synthetic_data: s.synthetic_data });
}
const face = (fam, w, file) => `@font-face{font-family:'${fam}';font-weight:${w};src:url(${pathToFileURL(join(fonts, file)).href})}`;
const css = [face("Inter", 500, "Inter-Medium.ttf"), face("Inter", 600, "Inter-SemiBold.ttf"), face("Inter", 700, "Inter-SemiBold.ttf"),
  face("Inter Display", 300, "InterDisplay-Light.ttf"), face("Inter Display", 700, "InterDisplay-Bold.ttf"), face("Inter Display", "800 900", "InterDisplay-Black.ttf")].join("\n");
const LIBS = process.env.CHROME_LIBS || join(process.env.HOME, ".local/share/media-engine-chrome-libs/root/usr/lib/x86_64-linux-gnu");
const browser = await chromium.launch({ args: ["--font-render-hinting=none", "--disable-gpu"],
  env: { ...process.env, LD_LIBRARY_PATH: [LIBS, process.env.LD_LIBRARY_PATH].filter(Boolean).join(":") } });
const [W, H] = spec.size ?? [1080, 1350];
const page = await browser.newPage({ viewport: { width: W, height: H } });
await page.addInitScript(d => { window.__DATA = d; }, { spec, W, H, screens, mark: pathToFileURL(mark).href });
await page.goto(pathToFileURL(join(here, "index.html")).href);
await page.addStyleTag({ content: css });
await page.evaluate(() => document.fonts.ready);
const files = [];
for (let i = 0; i < spec.slides.length; i++) {
  await page.evaluate(k => window.slide(k), i);
  await page.evaluate(() => Promise.all([...document.images].map(m => m.complete ? 0 : new Promise(r => { m.onload = m.onerror = r; }))));
  const f = join(out, `${spec.id}-${String(i + 1).padStart(2, "0")}.png`);
  await page.screenshot({ path: f });
  files.push({ file: f, sha256: sha(f) });
}
await browser.close();
const strip = join(out, `${spec.id}-strip.jpg`);
execFileSync("ffmpeg", ["-v", "error", "-y", ...files.flatMap(f => ["-i", f.file]), "-filter_complex",
  files.map((_, i) => `[${i}]scale=270:-1[v${i}]`).join(";") + ";" + files.map((_, i) => `[v${i}]`).join("") + `hstack=${files.length}`, strip]);
writeFileSync(join(out, `${spec.id}-render.json`), JSON.stringify({ template: "data-carousel", spec: spec.id, spec_sha256: sha(specPath),
  template_sha256: sha(join(here, "index.html")), mark_sha256: sha(mark), size: [W, H], screens: inputs, slides: files }, null, 1));
console.log(spec.id, files.length, "slides");
