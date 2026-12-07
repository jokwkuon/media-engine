// Validate the FitWithJim ads handoff without any footage. Usage (from dashboard/): node production/creative/ads/fitwithjim/scripts/validate-handoff.mjs
import { readFile, readdir } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { manifestSchema } from "../../../scene/manifest.mjs";
const here = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = async p => JSON.parse(await readFile(join(here, p), "utf8"));
const fail = m => { console.error("FAIL", m); process.exitCode = 1; };
const handoff = await read("ads_handoff.json");
const sources = new Set((await read("assets.sources.json")).assets.map(a => a.id));
const checklist = await readFile(join(here, "FILMING_CHECKLIST.md"), "utf8");
const names = await readdir(join(here, "manifests"));
for (const ad of handoff.ads) {
  for (const path of [ad.manifest, ...Object.values(ad.manifest_variants)]) {
    const name = path.split("/").pop();
    if (!names.includes(name)) { fail("missing manifest " + name); continue; }
    const m = manifestSchema.parse(await read("manifests/" + name));
    const frames = m.shots.reduce((t, s) => t + s.frames, 0);
    if (frames < 300 || frames > 600) fail(`${name}: ${frames} frames is outside 10-20 s`);
    if (m.evidence.length) fail(name + ": evidence must be []");
    for (const s of m.shots) {
      if (!sources.has(s.asset)) fail(`${name}: asset ${s.asset} not in assets.sources.json`);
      for (const o of s.overlays) if (o.anchor !== "top") fail(`${name}: overlay not anchored top`);
      if (s.frames % 15) fail(`${name}: ${s.id} length not a multiple of 15 frames (bed pulse alignment)`);
    }
  }
}
for (const f of handoff.inputs_from_jim) {
  const stem = f.filename_pattern.replace("{n}", "");
  const probe = stem.replace(/t\.(mov|mp4)$/, "t").replace(/\.(mov|mp4|m4a)$/, "");
  if (!checklist.includes(probe)) fail("filename pattern not in checklist: " + f.filename_pattern);
}
for (const a of handoff.ads) for (const c of a.claims_used) if (c.status !== "verified") fail(a.id + " uses non-verified claim " + c.id);
if (!process.exitCode) console.log(`handoff ok: ${handoff.ads.length} ads, ${names.length} manifests, ${handoff.inputs_from_jim.length} input patterns`);
