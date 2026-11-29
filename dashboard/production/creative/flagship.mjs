import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { copyFile, mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { inspectLayout } from "./films/layout.mjs";
import { composition } from "./films/editor.mjs";
import { writeJson } from "./vision.mjs";

const here = fileURLToPath(new URL("./films/", import.meta.url));
const films = JSON.parse(await readFile(join(here, "manifest.json"), "utf8"));
const [destination, plates, id, platform = "reels"] = process.argv.slice(2);
if (!destination || !plates || !Object.hasOwn(films, id) || !["reels", "tiktok"].includes(platform)) {
  throw new Error("Usage: production/creative/run flagship OUTPUT PLATES FILM [reels|tiktok]");
}
const hyperRoot = resolve(process.env.MEDIA_HYPERFRAMES_ROOT || join(here, "../../hyperframes/node_modules/hyperframes"));
const fonts = process.env.MEDIA_FONT_DIR || "/usr/share/fonts/truetype/dejavu";
const exec = promisify(execFile);
const ffTools = process.env.MEDIA_PYTHON || "python3";
const film = films[id];
const serif = ["gymmindset", "walk-it-off"].includes(id);
const sources = new Map([
  ["display.ttf", join(fonts, serif ? "DejaVuSerif.ttf" : "DejaVuSans-Bold.ttf")],
  ["text.ttf", join(fonts, "DejaVuSans.ttf")],
  ["mono.ttf", join(fonts, "DejaVuSansMono.ttf")],
  ["gsap.min.js", join(hyperRoot, "dist/vendor/npm/gsap@3.15.0/dist/gsap.min.js")],
  ...film.media.map(file => [file, resolve(plates, file)])
]);
const movement = film.movement ? JSON.parse(await readFile(resolve(plates, film.movement), "utf8")) : null;
const html = composition(id, film, serif ? "serif" : "sans", platform);
const manifest = { ...film, platform, fps: 30, resolution: [1080, 1920], movement, publishing: "disabled" };

async function checksum(path) {
  const hash = createHash("sha256");
  for await (const part of createReadStream(path)) hash.update(part);
  return hash.digest("hex");
}

const input = await Promise.all([...sources.values(), join(here, "design.css"), join(here, "deliver.py"), join(here, "layout.mjs"),
  fileURLToPath(import.meta.url), resolve(here, "../../render.py"), join(hyperRoot, "package.json")].map(checksum));
const revision = createHash("sha256").update(JSON.stringify({ manifest, html, input })).digest("hex").slice(0, 16);
const output = resolve(destination, id, revision);
await mkdir(join(output, "assets"), { recursive: true, mode: 0o700 });

const final = join(output, "video.mp4");
const quality = join(output, "quality.json");
const saved = await readFile(quality, "utf8").then(JSON.parse).catch(error => {
  if (error.code !== "ENOENT") throw error;
  return null;
});
if (saved?.technical.status === "pass" && saved.sha256 === await checksum(final).catch(error => {
  if (error.code !== "ENOENT") throw error;
  return null;
})) {
  console.log(JSON.stringify({ film: id, revision, output, checkpoint: "reused" }));
} else {
  const start = performance.now();
  for (const [file, source] of sources) {
    const to = join(output, "assets", file);
    await mkdir(dirname(to), { recursive: true });
    await copyFile(source, to);
  }
  await copyFile(join(here, "design.css"), join(output, "design.css"));
  await writeFile(join(output, "index.html"), html);
  const manifestPath = join(output, "manifest.json");
  await writeJson(manifestPath, manifest);
  const deliver = (...args) => exec(ffTools, [join(here, "deliver.py"), ...args], { timeout: 180000 });
  await deliver("audio", manifestPath, join(output, "assets", "mix.wav"), id);
  const layout = await inspectLayout(join(output, "index.html"), platform, film.scenes);
  await writeJson(join(output, "layout.json"), layout);
  if (layout.findings.length) throw new Error("Layout failed title-safe and overlap checks: " + JSON.stringify(layout.findings));
  const pending = join(output, "video.pending.mp4");
  const graphics = movement ? join(output, "graphics.mp4") : pending;
  const { stdout, stderr } = await exec(join(hyperRoot, "bin/hyperframes.mjs"), [
    "render", output, "--workers", "1", "--no-browser-gpu", "--no-best-effort", "--output", graphics
  ], {
    timeout: 360000, maxBuffer: 8 * 1024 * 1024,
    env: { ...process.env, HYPERFRAMES_NO_TELEMETRY: "1" }
  });
  await writeFile(join(output, "render.log"), stdout + stderr);
  if (movement) await deliver("composite", manifestPath, graphics, pending);
  const result = JSON.parse((await deliver("review", manifestPath, pending, output)).stdout);
  const technicalPass = result.findings.length === 0;
  const wallSeconds = (performance.now() - start) / 1000;
  const report = {
    technical: { status: technicalPass ? "pass" : "fail", ...result },
    creative: { status: "pending-editorial-playback-review", layout },
    scientific: film.source ? { status: "primary-source-linked", source: film.source } : { status: "no-study-claim" },
    movement: movement ? { status: "pending-specialist-review", geometry: movement } : { status: "not-applicable" },
    publishing: "disabled", sha256: await checksum(pending), bytes: (await stat(pending)).size, wallSeconds, paidApiUsd: 0
  };
  if (technicalPass) {
    await deliver("stills", manifestPath, pending, output);
    await rename(pending, final);
  }
  await writeJson(quality, report);
  console.log(JSON.stringify({ film: id, revision, output, ...report }));
  if (!technicalPass) process.exitCode = 1;
}
