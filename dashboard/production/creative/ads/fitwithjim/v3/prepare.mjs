#!/usr/bin/env node
// Links the private, pinned inputs of the v3 FitWithJim compositions into each concept's assets/ folder.
// Nothing here is committed: assets/ is git-ignored. Every input is checked against its sha256 first.
//
//   node production/creative/ads/fitwithjim/v3/prepare.mjs            (from dashboard/)
//
// Env (defaults in brackets):
//   MEDIA_ENGINE_PRODUCT_VAULT, MEDIA_ENGINE_PRODUCT_OWNER  private product vault (footage resolves by asset ID + sha256)
//   FWJ_LOGO     official J mark PNG      [required; sha256 pinned in inputs.lock.json]
//   FWJ_FONTS    Inter 4.1 extras/ttf dir [production-output/creative-overhaul-2026-12-07/_work/fonts]
//   FWJ_WORK     derived-file folder      [production-output/creative-overhaul-2026-12-07/_work]
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync, copyFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { homedir } from "node:os";
import { authorizeRenderAsset } from "../../../assets/product-library.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const dashboard = resolve(here, "../../../../..");
const lock = JSON.parse(readFileSync(join(here, "inputs.lock.json"), "utf8"));
const work = resolve(process.env.FWJ_WORK || join(dashboard, "production-output/creative-overhaul-2026-12-07/_work"));
if (!process.env.FWJ_LOGO) throw new Error("set FWJ_LOGO to the official FitWithJim J mark PNG (sha256 pinned in inputs.lock.json)");
const logo = resolve(process.env.FWJ_LOGO);
const fonts = resolve(process.env.FWJ_FONTS || join(work, "fonts"));
const hfVendor = [join(dashboard, "production/hyperframes/node_modules/hyperframes/dist/vendor/npm/gsap@3.14.2/dist/gsap.min.js"),
  join(homedir(), "projects/media-engine/dashboard/production/hyperframes/node_modules/hyperframes/dist/vendor/npm/gsap@3.14.2/dist/gsap.min.js")].find(existsSync);

const sha = p => createHash("sha256").update(readFileSync(p)).digest("hex");
function pinned(path, want, label) {
  if (!existsSync(path)) throw new Error(`${label}: missing ${path}`);
  const got = sha(path);
  if (got !== want) throw new Error(`${label}: sha256 ${got} != pinned ${want} (${path})`);
  return path;
}
const ff = args => execFileSync("ffmpeg", ["-v", "error", "-y", ...args], { stdio: "inherit" });

mkdirSync(join(work, "footage"), { recursive: true });
mkdirSync(join(work, "brand"), { recursive: true });

// 1. Footage: the bundle's Siri recording, re-encoded all-intra (frame-accurate seeking) with the
//    BT.601 -> BT.709 matrix conversion the source tag (bt470bg) calls for. Pixels are not otherwise changed.
// Resolved from the private product vault (authorized for a private test render), never from a USB or inbox path.
const src = (await authorizeRenderAsset({ assetId: lock.footage.siri_bench_220.asset_id, sha256: lock.footage.siri_bench_220.sha256,
  use: "test", productId: "fitwithjim" })).path;
const siri = join(work, "footage/siri_bench_220.allintra.mp4");
if (!existsSync(siri)) ff(["-i", src, "-an", "-vf", "scale=in_color_matrix=bt601:out_color_matrix=bt709:in_range=tv:out_range=tv,format=yuv420p",
  "-c:v", "libx264", "-preset", "slow", "-crf", "12", "-g", "1", "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", siri]);

// 2. Brand: the official J mark, cropped to its bounds and turned into white-on-alpha. Shape is untouched.
pinned(logo, lock.brand.j_mark_png.sha256, "J mark");
const jmark = join(work, "brand/j-mark-alpha.png");
if (!existsSync(jmark)) ff(["-i", logo, "-filter_complex", `[0]crop=${lock.brand.j_mark_png.crop},format=gray,split[m][w];[w]lutyuv=y=255[white];[white][m]alphamerge,format=ya8`, jmark]);

// 3. Fonts: Inter 4.1 (SIL OFL 1.1), pinned files only.
for (const [file, want] of Object.entries(lock.fonts.files)) pinned(join(fonts, file), want, `font ${file}`);
if (!hfVendor) throw new Error("HyperFrames vendored GSAP not found; install production/hyperframes");

// 4. Link into every concept project (assets/ is git-ignored).
for (const concept of readdirSync(join(here, "concepts"))) {
  const a = join(here, "concepts", concept, "assets");
  rmSync(a, { recursive: true, force: true });
  for (const d of ["footage", "brand", "fonts", "vendor"]) mkdirSync(join(a, d), { recursive: true });
  symlinkSync(siri, join(a, "footage/siri.mp4"));
  copyFileSync(jmark, join(a, "brand/j-mark.png"));
  for (const file of Object.keys(lock.fonts.files)) copyFileSync(join(fonts, file), join(a, "fonts", file));
  copyFileSync(hfVendor, join(a, "vendor/gsap.min.js"));
  console.log(`prepared concepts/${concept}/assets`);
}
