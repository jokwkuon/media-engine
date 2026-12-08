import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { dataCarousel } from "../production/recipes/fwj-content.mjs";
import { resolveRecipe } from "../production/recipes/registry.mjs";

const H = "b".repeat(64);
const spec = (id: string, over: Record<string, unknown> = {}) => ({
  version: 1, recipe: { id, version: "1" }, product: { productId: "fitwithjim" },
  brief: { briefId: "b1", title: "t", claims: [{ featureId: "f26_workout_history", text: "History calendar", evidenceAssetIds: ["cal_nov"] }] },
  inputs: { template: { id: "t1", slides: [{ layout: "screen", screen: "cal_nov" }, { layout: "end" }] } },
  assets: [{ asset_id: "cal_nov", sha256: H }], use: "test", export: { width: 1080, height: 1350 }, budget: { paidUsd: 0 }, ...over,
});

test("the real-screen recipes are registered with their spend caps", () => {
  for (const id of ["showcase-carousel", "data-carousel", "motivational-motion"]) {
    const { recipe } = resolveRecipe(spec(id));
    assert.match(recipe.implementation(), /^[0-9a-f]{64}$/);
  }
  assert.throws(() => resolveRecipe(spec("data-carousel", { budget: { paidUsd: 0.01 } })), { code: "BUDGET_EXCEEDED" });
  assert.throws(() => resolveRecipe(spec("showcase-carousel", { budget: { paidUsd: 1.5 } })), { code: "BUDGET_EXCEEDED" });
  assert.doesNotThrow(() => resolveRecipe(spec("showcase-carousel", { budget: { paidUsd: 1 } })));
});

test("a data carousel refuses screens that are unpinned or no longer match the library", async () => {
  const lib = mkdtempSync(join(tmpdir(), "screens-"));
  const clean = join(lib, "cal.png"); writeFileSync(clean, "png");
  writeFileSync(join(lib, "index.json"), JSON.stringify([{ screen_id: "cal_nov", asset_id: "cal_nov", asset_sha256: "c".repeat(64),
    clean_path: clean, clean_checksum: "d".repeat(64) }]));
  Object.assign(process.env, { FWJ_SCREEN_LIBRARY: lib, FWJ_FONTS: lib, FWJ_MARK: lib });
  const dir = mkdtempSync(join(tmpdir(), "job-"));
  await assert.rejects(dataCarousel({ spec: spec("data-carousel"), dir }), { code: "ASSET_CHANGED" });
  await assert.rejects(dataCarousel({ spec: spec("data-carousel", { assets: [{ asset_id: "other", sha256: H }] }), dir }), { code: "UNPINNED_ASSET" });
  const bad = spec("data-carousel", { inputs: { template: { id: "t1", slides: [{ layout: "screen", screen: "missing" }, { layout: "end" }] } },
    assets: [{ asset_id: "missing", sha256: H }] });
  await assert.rejects(dataCarousel({ spec: bad, dir }), { code: "UNKNOWN_SCREEN" });
});
