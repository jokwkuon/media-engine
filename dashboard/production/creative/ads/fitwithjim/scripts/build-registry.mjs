// Build the local asset registry and patched manifests for the FitWithJim ads.
// Usage (from dashboard/): node production/creative/ads/fitwithjim/scripts/build-registry.mjs ASSET_ROOT [--selections FILE] [--distribution]
//   ASSET_ROOT/ must contain raw/ (Jim's files), conformed/ (conform.sh), audio/ (make-audio.sh) and compositions/ (copied HTML).
// Reads  ads/fitwithjim/assets.sources.json  (what each asset id is) and the selections file (best take + in-point per clip asset).
// Writes ASSET_ROOT/registry.json (validated by registrySchema) and ASSET_ROOT/manifests/*.json (inFrame patched, validated).
// "distribution" use is added only with --distribution, after Jim signs off (see ads_handoff.json approvals).
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { registrySchema, manifestSchema, validateScene } from "../../../scene/manifest.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const root = args.find(a => !a.startsWith("--") && args[args.indexOf(a) - 1] !== "--selections");
const selFile = args.includes("--selections") ? args[args.indexOf("--selections") + 1] : join(root ?? ".", "selections.json");
if (!root) throw new Error("Usage: build-registry.mjs ASSET_ROOT [--selections FILE] [--distribution]");
const read = async p => JSON.parse(await readFile(p, "utf8"));
const sources = await read(join(here, "..", "assets.sources.json"));
const selections = await read(selFile);
const sha = async p => createHash("sha256").update(await readFile(p)).digest("hex");
const ffprobe = process.env.MEDIA_FFPROBE || "ffprobe";
const frames = p => Number(execFileSync(ffprobe, ["-v", "error", "-select_streams", "v:0", "-count_frames",
  "-show_entries", "stream=nb_read_frames", "-of", "csv=p=0", p]).toString().trim());
const uses = args.includes("--distribution") ? ["test", "production", "distribution"] : ["test", "production"];
const common = { origin: "https://fitwithjim.com", author: "Jim (FitWithJim, Two20 Software Development Ltd)",
  license: "Owner-recorded original material, all rights reserved", licenseUrl: "https://fitwithjim.com/terms",
  attribution: "", version: "1", permittedUses: uses, redistribution: "Owner use only; no redistribution of raw files" };
const generated = { ...common, author: "Media Engine contributors", license: "CC0-1.0",
  licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/", origin: "https://github.com/jokwkuon/media-engine",
  redistribution: "Generated in-house; no samples" };

const assets = {};
const missing = new Set();
for (const a of sources.assets) {
  const sel = selections[a.id];
  const location = a.location ?? sel?.file;
  const path = location && join(root, location);
  if (!location || !existsSync(path)) {
    missing.add(a.id); console.warn(`skip ${a.id}: no file (${location ?? "not in selections.json"})`); continue;
  }
  const base = { description: a.description, location, sha256: await sha(path) };
  if (a.kind === "licensed-footage") {
    assets[a.id] = { ...common, ...base, kind: a.kind, availableFrames: frames(path) };
  } else if (a.kind === "hyperframes") {
    assets[a.id] = { ...generated, ...base, kind: a.kind, format: "html" };
  } else if (a.kind === "sound") {
    assets[a.id] = { ...(a.owner_recorded ? common : generated), ...base, kind: "sound" };
  } else throw new Error("Unsupported asset kind " + a.kind);
}
const registry = registrySchema.parse({ version: 1, assets });
await writeFile(join(root, "registry.json"), JSON.stringify(registry, null, 2) + "\n");

const manifestDir = join(here, "..", "manifests");
await mkdir(join(root, "manifests"), { recursive: true });
for (const name of (await readdir(manifestDir)).filter(n => n.endsWith(".json"))) {
  const m = await read(join(manifestDir, name));
  const lacking = m.shots.filter(s => missing.has(s.asset)).map(s => s.asset);
  if (lacking.length) { console.warn(`manifest skipped ${name}: missing ${lacking.join(", ")}`); continue; }
  for (const shot of m.shots) {
    if (shot.renderer === "licensed-footage") shot.inFrame = selections[shot.asset]?.inFrame ?? shot.inFrame;
  }
  manifestSchema.parse(m);
  try {
    validateScene(m, registry, "production", new Set());
  } catch (e) { throw new Error(`${name}: ${e.message}`); }
  await writeFile(join(root, "manifests", name), JSON.stringify(m, null, 2) + "\n");
  console.log("manifest ok", name);
}
console.log("registry ok:", Object.keys(assets).length, "assets, uses", uses.join("/"));
