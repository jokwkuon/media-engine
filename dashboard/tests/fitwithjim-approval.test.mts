import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { bundleApprovals, isPermissionError, ownerAssetUses } from "../production/creative/ads/fitwithjim/scripts/asset-approval.mjs";
import { validateScene } from "../production/creative/scene/manifest.mjs";

const hf = join(import.meta.dirname, "..", "production", "creative", "ads", "fitwithjim");
const sha = (path: string) => createHash("sha256").update(readFileSync(path)).digest("hex");
const hashA = "a".repeat(64);
const hashB = "b".repeat(64);

test("owner assets are test-only unless every approval source says approved", () => {
  assert.deepEqual(ownerAssetUses({ id: "clip", sha256: hashA, selection: undefined }).permittedUses, ["test"]);
  assert.deepEqual(ownerAssetUses({ id: "clip", sha256: hashA, selection: { approval: "review_required" } }).permittedUses, ["test"]);
  assert.deepEqual(ownerAssetUses({ id: "clip", sha256: hashA, selection: { approval: "approved" } }).permittedUses, ["test", "production"]);
  assert.deepEqual(ownerAssetUses({ id: "clip", sha256: hashA, selection: { approval: "review_required" }, distribution: true }).permittedUses, ["test"]);
  assert.deepEqual(ownerAssetUses({ id: "clip", sha256: hashA, selection: { approval: "approved" }, distribution: true }).permittedUses,
    ["test", "production", "distribution"]);
  const bundle = bundleApprovals({ assets: [
    { id: "a", sha256: hashA, approval: "review_required" }, { id: "b", sha256: hashB, approval: "approved" }
  ] });
  const blocked = ownerAssetUses({ id: "clip", sha256: hashA, selection: { approval: "approved" }, bundle });
  assert.deepEqual(blocked.permittedUses, ["test"]);
  assert.match(blocked.reasons.join(), /capture bundle marks clip review_required/);
  assert.deepEqual(ownerAssetUses({ id: "clip", sha256: hashB, selection: { approval: "approved" }, bundle }).permittedUses, ["test", "production"]);
  assert.throws(() => ownerAssetUses({ id: "clip", sha256: hashA, selection: { approval: "yes" } }), /approval must be one of/);
  assert.equal(bundleApprovals({ assets: [
    { id: "a", sha256: hashA, approval: "approved" }, { id: "a2", sha256: hashA, approval: "review_required" }
  ] }).get(hashA), "review_required");
  assert.ok(isPermissionError(new Error("Asset fwj-speak-a is unavailable for licensed-footage/production"), "production"));
  assert.ok(!isPermissionError(new Error("Clip range exceeds registry duration"), "production"));
});

function assetRoot() {
  const root = mkdtempSync(join(tmpdir(), "fwj-approval-"));
  for (const dir of ["conformed", "audio", "compositions"]) mkdirSync(join(root, dir));
  const clip = join(root, "base.mp4");
  execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "testsrc=size=64x112:rate=30:duration=20",
    "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", clip]);
  const tone = join(root, "base.wav");
  execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo", "-t", "1", tone]);
  const sources = JSON.parse(readFileSync(join(hf, "assets.sources.json"), "utf8")).assets;
  const selections: Record<string, { file?: string; inFrame?: number; approval?: string }> = {};
  for (const [index, asset] of sources.entries()) {
    if (asset.kind === "licensed-footage") {
      const file = `conformed/${asset.id}.mp4`;
      // Re-encode per asset with a distinct metadata tag so every clip has its own hash.
      execFileSync("ffmpeg", ["-v", "error", "-i", clip, "-c", "copy", "-metadata", `comment=${index}`, join(root, file)]);
      selections[asset.id] = { file, inFrame: 0 };
    } else if (asset.kind === "hyperframes") {
      copyFileSync(join(hf, asset.location), join(root, asset.location));
    } else {
      execFileSync("ffmpeg", ["-v", "error", "-i", tone, "-metadata", `comment=${index}`, join(root, asset.location)]);
      if (asset.owner_recorded) selections[asset.id] = {};
    }
  }
  return { root, selections, sources };
}

function build(root: string, selections: object, extra: string[] = []) {
  writeFileSync(join(root, "selections.json"), JSON.stringify(selections));
  const run = spawnSync(process.execPath, [join(hf, "scripts", "build-registry.mjs"), root, ...extra], { encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
  const registry = JSON.parse(readFileSync(join(root, "registry.json"), "utf8"));
  const manifests = Object.fromEntries(readdirSync(join(root, "manifests"))
    .map(name => [name, JSON.parse(readFileSync(join(root, "manifests", name), "utf8"))]));
  return { registry, manifests, log: run.stdout + run.stderr };
}

test("build-registry keeps unapproved owner footage out of production renders", { timeout: 120000 }, () => {
  const { root, selections, sources } = assetRoot();
  try {
    const owner = sources.filter((a: { kind: string; owner_recorded?: boolean }) => a.kind === "licensed-footage" || a.owner_recorded)
      .map((a: { id: string }) => a.id);

    // Nothing approved: owner assets are test-only, generated cards and sounds keep production.
    const pending = build(root, selections);
    for (const id of owner) assert.deepEqual(pending.registry.assets[id].permittedUses, ["test"], id);
    assert.deepEqual(pending.registry.assets["fwj-card-ad1-end"].permittedUses, ["test", "production"]);
    assert.equal(Object.keys(pending.manifests).length, 5);
    for (const [name, manifest] of Object.entries(pending.manifests)) {
      assert.match(pending.log, new RegExp(`manifest TEST ONLY ${name}`));
      assert.throws(() => validateScene(manifest, pending.registry, "production"),
        /^Error: Asset fwj-[a-z0-9-]+ is unavailable for (licensed-footage|sound)\/production$/);
      assert.doesNotThrow(() => validateScene(manifest, pending.registry, "test"));
    }

    // --distribution never upgrades unapproved footage.
    const distributed = build(root, selections, ["--distribution"]);
    for (const id of owner) assert.deepEqual(distributed.registry.assets[id].permittedUses, ["test"], id);

    // Owner approves every take: production resolves.
    const approved = Object.fromEntries(Object.entries(selections).map(([id, entry]) => [id, { ...entry, approval: "approved" }]));
    const cleared = build(root, approved);
    for (const id of owner) assert.deepEqual(cleared.registry.assets[id].permittedUses, ["test", "production"], id);
    for (const manifest of Object.values(cleared.manifests)) assert.doesNotThrow(() => validateScene(manifest, cleared.registry, "production"));
    assert.doesNotMatch(cleared.log, /TEST ONLY/);

    // A capture bundle that still marks one clip review_required wins over selections.json.
    const held = "fwj-speak-a";
    const bundle = join(root, "bundle.json");
    writeFileSync(bundle, JSON.stringify({ assets: [
      { id: "speak", sha256: sha(join(root, selections[held].file!)), approval: "review_required" },
      { id: "edit", sha256: sha(join(root, selections["fwj-screen-edit"].file!)), approval: "approved" }
    ] }));
    const bundled = build(root, approved, ["--bundle", bundle]);
    assert.deepEqual(bundled.registry.assets[held].permittedUses, ["test"]);
    assert.deepEqual(bundled.registry.assets["fwj-screen-edit"].permittedUses, ["test", "production"]);
    for (const [name, manifest] of Object.entries(bundled.manifests)) {
      const usesHeld = (manifest as { shots: { asset: string }[] }).shots.some(shot => shot.asset === held);
      if (usesHeld) {
        assert.throws(() => validateScene(manifest, bundled.registry, "production"), new RegExp(`Asset ${held} is unavailable`));
        assert.match(bundled.log, new RegExp(`manifest TEST ONLY ${name}: not approved for production: ${held}`));
      } else assert.doesNotThrow(() => validateScene(manifest, bundled.registry, "production"), name);
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
