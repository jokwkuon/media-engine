#!/usr/bin/env node
// Renders stills of the brand-agnostic product-panel template from a job spec.
//
//   node production/creative/templates/product-panel/render.mjs <spec.json> [--fonts DIR] [--mark PNG] [--footage FILE] [--out DIR]
//   (run from dashboard/)
//
// The spec names a brand; the look comes from that brand's token file in the art-direction skill.
// Screens: each spec screen names a pinned recording and a source time. When --footage is given, the file's
// sha256 must match the lock the spec names, and the frame is extracted with ffmpeg; otherwise the slot is a
// labelled placeholder and the manifest says so. Nothing here grants publishing: the manifest copies the
// asset's approval state, and an unapproved asset keeps every still review-only.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";

const here = dirname(fileURLToPath(import.meta.url));
const dashboard = resolve(here, "../../../..");
const repo = resolve(dashboard, "..");
const args = process.argv.slice(2);
const flag = name => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined; };
const specPath = resolve(args.find(a => a.endsWith(".json")) || "");
if (!existsSync(specPath)) throw new Error("usage: render.mjs <spec.json> [--fonts DIR] [--mark PNG] [--footage FILE] [--out DIR]");

const spec = JSON.parse(readFileSync(specPath, "utf8"));
const brandFile = join(repo, ".agents/skills/media-engine-art-direction/brands", `${spec.brand}.json`);
const brand = JSON.parse(readFileSync(brandFile, "utf8"));
if (!brand.tokens) throw new Error(`${brandFile} has no "tokens" block`);
const out = resolve(flag("out") || join(dashboard, "production-output/templates/product-panel", basename(specPath, ".json")));
mkdirSync(out, { recursive: true });

const sha = p => createHash("sha256").update(readFileSync(p)).digest("hex");
const fonts = flag("fonts") && resolve(flag("fonts"));
if (fonts) for (const f of [...Object.values(brand.tokens.display_font.files), ...Object.values(brand.tokens.text_font.files)])
  if (!existsSync(join(fonts, f))) throw new Error(`font missing: ${join(fonts, f)}`);
const mark = flag("mark") && resolve(flag("mark"));

// Footage: verify against the pinned lock before any frame is used.
let footage = null;
if (flag("footage")) {
  const lock = JSON.parse(readFileSync(resolve(dashboard, spec.footage.lock), "utf8"));
  const entry = lock.footage[spec.footage.key];
  const file = resolve(flag("footage"));
  const got = sha(file);
  if (got !== entry.sha256) throw new Error(`footage sha256 ${got} != pinned ${entry.sha256}`);
  footage = { file, sha256: got, asset_id: entry.asset_id, approval: entry.bundle_approval };
}
function frame(at, name) {
  const png = join(out, `_screen-${name}-${at}.png`);
  if (!existsSync(png)) execFileSync("ffmpeg", ["-v", "error", "-y", "-ss", String(at), "-i", footage.file, "-frames:v", "1",
    "-vf", "scale=in_color_matrix=bt601:out_color_matrix=bt709", png]);
  return png;
}

const require = createRequire(join(process.cwd(), "noop.js"));
let playwright;
try { playwright = require("playwright"); } catch { playwright = createRequire(import.meta.url)("playwright"); }
const browser = await playwright.chromium.launch();
const manifest = { spec: specPath.replace(repo + "/", ""), brand: spec.brand, brand_sha256: sha(brandFile),
  template_sha256: sha(join(here, "index.html")), fonts: fonts ? "supplied" : "system fallback (not brand type)",
  mark: mark ? sha(mark) : "omitted", footage: footage || "placeholder", stills: [] };

for (const job of spec.jobs) {
  const screens = (job.screens || []).map((s, i) => footage
    ? { src: pathToFileURL(frame(s.at, `${job.name}-${i}`)).href, note: s.note }
    : { src: null, note: s.note });
  const [W, H] = job.size;
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  const SPEC = { ...job, tokens: brand.tokens, screens, fontsDir: fonts ? pathToFileURL(fonts).href : null,
                 mark: mark ? pathToFileURL(mark).href : null };
  await page.addInitScript(s => { window.SPEC = s; }, SPEC);
  await page.goto(pathToFileURL(join(here, "index.html")).href);
  await page.evaluate(() => document.fonts.ready);
  const suffix = footage ? "" : "-placeholder";
  const files = [];
  if (job.layout === "carousel") {
    const n = job.copy.panels.length;
    for (let i = 0; i < n; i++) {
      const f = join(out, `${job.name}-${i + 1}${suffix}.png`);
      await page.screenshot({ path: f, clip: { x: i * job.panel_w, y: 0, width: job.panel_w, height: H } });
      files.push(f);
    }
    const strip = join(out, `${job.name}-strip${suffix}.png`);
    await page.screenshot({ path: strip });
    files.push(strip);
  } else {
    const f = join(out, `${job.name}${suffix}.png`);
    await page.screenshot({ path: f });
    files.push(f);
  }
  await page.close();
  for (const f of files) manifest.stills.push({ job: job.name, layout: job.layout, file: basename(f), sha256: sha(f),
    screens: footage ? "real frames" : "placeholder", use: footage && footage.approval === "approved" ? "eligible for review" : "review only" });
  console.log(files.map(f => f.replace(dashboard + "/", "")).join("\n"));
}
await browser.close();
writeFileSync(join(out, "stills.json"), JSON.stringify(manifest, null, 2) + "\n");
