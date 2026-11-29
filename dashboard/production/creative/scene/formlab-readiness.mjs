import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { readFile, realpath, stat } from "node:fs/promises";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { jobs } from "../../catalog.mjs";
import { manifestSchema, registrySchema, validateScene } from "./manifest.mjs";

const required = {
  "formlab-training-floor": "environment", "formlab-cool-window": "lighting",
  "formlab-athlete-charcoal": "character", "formlab-athlete-teal": "character",
  "formlab-approved-bench": "prop", "formlab-approved-barbell": "prop",
  "formlab-bench-finish-rack": "action", "formlab-bench-prep-and-press": "action",
  "formlab-quiet-rest": "action"
};
export function auditFormLabPlan(scene, registry) {
  const findings = [];
  const requiredAssets = new Map(Object.entries(required));
  const add = (id, kind) => requiredAssets.set(id, kind);
  for (const shot of scene.shots) {
    if (shot.renderer === "blender") {
      add(shot.environment, "environment"); add(shot.lighting, "lighting");
      for (const actor of shot.actors) { add(actor.asset, "character"); add(actor.action, "action"); }
      for (const prop of shot.props) add(prop.asset, "prop");
    } else add(shot.asset, shot.renderer);
    if (shot.ambience) add(shot.ambience, "sound");
    for (const cue of shot.sound) add(cue.asset, "sound");
  }
  for (const [id, kind] of requiredAssets) {
    const asset = registry.assets[id];
    if (!asset || asset.kind !== kind || !asset.permittedUses.includes("production")) {
      findings.push({ code: "asset-not-production-ready", id, kind });
    }
  }
  for (const id of ["matched-rack", "resume"]) {
    const shot = scene.shots.find(item => item.id === id && item.renderer === "blender");
    if (!shot || shot.actors.length !== 2 || new Set(shot.actors.map(actor => actor.asset)).size !== 2) {
      findings.push({ code: "two-athletes-required", shot: id });
      continue;
    }
    const bars = shot.props.filter(prop => prop.asset === "formlab-approved-barbell" && prop.motion && !prop.attachment);
    if (bars.length !== 2) findings.push({ code: "two-independent-moving-bars-required", shot: id });
    const assignments = new Set();
    for (const actor of shot.actors) {
      const valid = bars.find(bar => {
        if (assignments.has(bar.id) || (bar.contacts || []).some(contact => contact.actor !== actor.id)) return false;
        const contacts = (bar.contacts || []).filter(contact => contact.actor === actor.id);
        const controls = registry.assets[actor.asset]?.contactControls || {};
        return contacts.some((left, i) => contacts.slice(i + 1).some(right =>
          left.control !== right.control && controls[left.control] && controls[right.control] &&
          controls[left.control].effectorBone !== controls[right.control].effectorBone &&
          Math.max(left.start, right.start) < Math.min(left.end, right.end)));
      });
      if (!valid) findings.push({ code: "two-hand-contact-missing", shot: id, actor: actor.id });
      else assignments.add(valid.id);
    }
    if (!shot.phases.length) findings.push({ code: "authored-motion-markers-required", shot: id });
  }
  return { requiredAssets: Object.fromEntries(requiredAssets), findings };
}

async function hash(path) {
  const digest = createHash("sha256");
  for await (const part of createReadStream(path)) digest.update(part);
  return digest.digest("hex");
}
export async function preflight(scene, registry, assetRoot, review = {}) {
  scene = manifestSchema.parse(scene);
  registry = registrySchema.parse(registry);
  const report = auditFormLabPlan(scene, registry);
  const findings = report.findings;
  const root = await realpath(assetRoot);
  const verified = [];
  for (const [id, kind] of Object.entries(report.requiredAssets)) {
    const entry = registry.assets[id];
    if (!entry || entry.kind !== kind || !entry.permittedUses.includes("production")) continue;
    try {
      const path = await realpath(resolve(root, entry.location));
      const local = relative(root, path);
      if (isAbsolute(entry.location) || !local || isAbsolute(local) || local === ".." || local.startsWith(".." + sep) ||
          !(await stat(path)).isFile() || await hash(path) !== entry.sha256) throw Error("path or hash mismatch");
      verified.push(id);
    } catch (error) {
      findings.push({ code: "asset-integrity", id, reason: error.message });
    }
    const signoff = review.assets?.[id];
    if (signoff?.sha256 !== entry.sha256 || signoff?.decision !== "approved" ||
        typeof signoff.reviewer !== "string" || !signoff.reviewer.trim() ||
        typeof signoff.evidence !== "string" || !signoff.evidence.trim()) {
      findings.push({ code: "asset-review-required", id });
    }
  }
  if (review.styleDirection !== "training-floor" || review.styleDecision !== "approved" ||
      typeof review.styleReviewer !== "string" || !review.styleReviewer.trim() ||
      typeof review.styleEvidence !== "string" || !review.styleEvidence.trim()) {
    findings.push({ code: "style-review-required" });
  }
  try {
    validateScene(scene, registry, "production", new Set(jobs.flatMap(job => job.evidence ? [job.evidence.url] : [])));
  } catch (error) {
    findings.push({ code: "invalid-production-manifest", reason: error.message });
  }
  return { ...report, verified, status: findings.length ? "blocked" : "ready-for-movement-test",
    publication: "disabled", note: "Local operator attestations are recorded, not independently verified. Loaded movement still requires a rendered test and specialist review." };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [manifest, registry, root, review] = process.argv.slice(2);
  if (!manifest || !registry || !root) throw Error("Usage: node formLab-readiness.mjs MANIFEST REGISTRY ASSET_ROOT [REVIEW_JSON]");
  const read = async path => JSON.parse(await readFile(path, "utf8"));
  const result = await preflight(await read(manifest), await read(registry), root, review ? await read(review) : {});
  console.log(JSON.stringify(result, null, 2));
  if (result.status === "blocked") process.exitCode = 1;
}
