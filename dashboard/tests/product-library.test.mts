import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { checkProductReferences, productKnowledge, resolveProductAsset } from "../production/creative/assets/product-library.mjs";

const OWNER = "00000000-0000-4000-8000-0000000000aa";
const sha = (data: string) => createHash("sha256").update(data).digest("hex");

// Synthetic vault: no real capture data.
function vault(overrides: Record<string, object> = {}, approvals: object = {}) {
  const root = mkdtempSync(join(tmpdir(), "product-vault-"));
  const assets: Record<string, object> = {};
  for (const [id, body] of [["clip", "synthetic clip"], ["shot", "synthetic shot"], ["private_rec", "synthetic owner rec"]]) {
    const digest = sha(body);
    mkdirSync(join(root, "blobs/sha256", digest.slice(0, 2)), { recursive: true });
    writeFileSync(join(root, "blobs/sha256", digest.slice(0, 2), digest + ".bin"), body);
    assets[id] = { asset_id: id, feature_id: "feat_voice", kind: id === "shot" ? "screenshot" : "video", class: "recorded_footage",
      origin: "original", sha256: digest, blob: `blobs/sha256/${digest.slice(0, 2)}/${digest}.bin`, privacy: "reviewed",
      approval: "review_required", allowed_uses: ["test"], synthetic_data: true, ...(overrides[id] ?? {}) };
  }
  const library = { version: 1, product_id: "demo", brand: "demobrand", owner: OWNER, captures: { c1: { app_version: "1.0" } },
    features: {
      feat_voice: { feature_id: "feat_voice", name: "Voice set logging", status: "verified", claim: null, evidence: ["clip"] },
      feat_watch: { feature_id: "feat_watch", name: "Watch logging", status: "pending", claim: null, evidence: [] },
    }, assets, personas: {}, findings: {}, sources: {} };
  mkdirSync(join(root, "products/demo"), { recursive: true });
  writeFileSync(join(root, "products/demo/library.json"), JSON.stringify(library));
  writeFileSync(join(root, "products/demo/approvals.json"), JSON.stringify(approvals));
  return { root, library };
}
const base = (root: string) => ({ vault: root, productId: "demo", owner: OWNER, brand: "DemoBrand" });

test("review-required assets render privately but never for production or distribution", async () => {
  const { root } = vault();
  const ok = await resolveProductAsset({ ...base(root), assetId: "clip", use: "test" });
  assert.equal(ok.sha256, sha("synthetic clip"));
  await assert.rejects(resolveProductAsset({ ...base(root), assetId: "clip", use: "production" }), { code: "NOT_AUTHORIZED" });
  await assert.rejects(resolveProductAsset({ ...base(root), assetId: "clip", use: "distribution" }), { code: "NOT_AUTHORIZED" });
});

test("a conflicting owner approval cannot upgrade a review-required bundle asset", async () => {
  const { root } = vault({}, { clip: { sha256: sha("synthetic clip"), approval: "approved", uses: ["test", "production", "distribution"] } });
  await assert.rejects(resolveProductAsset({ ...base(root), assetId: "clip", use: "production" }), /review_required/);
});

test("production needs every source approved; distribution also needs an explicit decision", async () => {
  const digest = sha("synthetic clip");
  const { root } = vault({ clip: { approval: "approved" } }, { clip: { sha256: digest, approval: "approved", uses: ["test", "production"] } });
  assert.ok(await resolveProductAsset({ ...base(root), assetId: "clip", use: "production" }));
  await assert.rejects(resolveProductAsset({ ...base(root), assetId: "clip", use: "distribution" }), { code: "NOT_AUTHORIZED" });
});

test("a changed file hash invalidates the previous authorization", async () => {
  const digest = sha("synthetic clip");
  const { root, library } = vault({ clip: { approval: "approved" } }, { clip: { sha256: digest, approval: "approved", uses: ["test", "production"] } });
  const record = library.assets.clip as { blob: string };
  writeFileSync(join(root, record.blob), "tampered bytes");
  await assert.rejects(resolveProductAsset({ ...base(root), assetId: "clip", use: "production" }), { code: "HASH_MISMATCH" });
  // An owner decision bound to other bytes does not apply.
  const stale = vault({ clip: { approval: "approved" } }, { clip: { sha256: "f".repeat(64), approval: "approved", uses: ["test", "production"] } });
  await assert.rejects(resolveProductAsset({ ...base(stale.root), assetId: "clip", use: "production" }), /different bytes/);
});

test("withdrawn, personal-data and missing assets fail with specific errors", async () => {
  const { root, library } = vault({ shot: { status: "withdrawn" }, private_rec: { privacy: "personal_data_visible" } });
  await assert.rejects(resolveProductAsset({ ...base(root), assetId: "shot", use: "test" }), /withdrawn/);
  await assert.rejects(resolveProductAsset({ ...base(root), assetId: "private_rec", use: "test" }), /personal data/);
  await assert.rejects(resolveProductAsset({ ...base(root), assetId: "nope", use: "test" }), { code: "UNKNOWN_ASSET" });
  const { rmSync } = await import("node:fs");
  rmSync(join(root, (library.assets.clip as { blob: string }).blob));
  await assert.rejects(resolveProductAsset({ ...base(root), assetId: "clip", use: "test" }), { code: "MISSING_FILE" });
  await assert.rejects(resolveProductAsset({ ...base(root), assetId: "clip", use: "publish" }), { code: "INVALID_USE" });
});

test("other owners and other brands cannot read the library", async () => {
  const { root } = vault();
  await assert.rejects(resolveProductAsset({ ...base(root), owner: "someone-else", assetId: "clip", use: "test" }), { code: "FORBIDDEN_OWNER" });
  await assert.rejects(resolveProductAsset({ ...base(root), brand: "GymScience", assetId: "clip", use: "test" }), { code: "FORBIDDEN_BRAND" });
  assert.equal(await productKnowledge({ vault: root, owner: OWNER, brand: "GymScience" }), null);
  assert.equal(await productKnowledge({ vault: root, owner: "someone-else", brand: "DemoBrand" }), null);
});

test("planner references must name retrieved, verified evidence", async () => {
  const { root } = vault();
  const knowledge = await productKnowledge({ vault: root, owner: OWNER, brand: "DemoBrand", query: "log a set by voice" });
  assert.ok(knowledge);
  assert.equal(knowledge.features[0].featureId, "feat_voice");
  assert.deepEqual(checkProductReferences({ featureIds: ["feat_voice"], assetIds: ["clip"] }, knowledge), []);
  assert.match(checkProductReferences({ featureIds: ["feat_auto_rep_counting"] }, knowledge).join(), /Unknown feature/);
  assert.match(checkProductReferences({ featureIds: ["feat_watch"] }, knowledge).join(), /pending, not verified/);
  assert.match(checkProductReferences({ featureIds: ["feat_voice"], assetIds: ["made_up_clip"] }, knowledge).join(), /not retrieved/);
  assert.match(checkProductReferences({ featureIds: ["feat_voice"] }, null).join(), /No product knowledge/);
});
