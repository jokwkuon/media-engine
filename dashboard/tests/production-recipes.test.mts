import assert from "node:assert/strict";
import test from "node:test";
import { recordedText, unrecordedQuotes } from "../production/creative/assets/product-library.mjs";
import { resolveRecipe } from "../production/recipes/registry.mjs";

const H = "a".repeat(64);
const spec = (over: Record<string, unknown> = {}) => ({
  version: 1, recipe: { id: "product-panel", version: "1" }, product: { productId: "demo" },
  brief: { briefId: "b1", title: "t", claims: [{ featureId: "feat_voice", text: "Log by voice", evidenceAssetIds: ["clip"] }] },
  inputs: {}, assets: [{ asset_id: "clip", sha256: H }], use: "test", export: { width: 1080, height: 1920 }, budget: { paidUsd: 0 }, ...over,
});

test("the registry accepts a pinned, zero-budget specification", () => {
  const { recipe } = resolveRecipe(spec());
  assert.equal(recipe.kind, "video");
  assert.match(recipe.implementation(), /^[0-9a-f]{64}$/);
});

test("the registry refuses unknown recipes, stale versions, unpinned evidence, spending and distribution", () => {
  assert.throws(() => resolveRecipe(spec({ recipe: { id: "nope", version: "1" } })), { code: "UNKNOWN_RECIPE" });
  assert.throws(() => resolveRecipe(spec({ recipe: { id: "product-panel", version: "0" } })), { code: "RECIPE_VERSION" });
  assert.throws(() => resolveRecipe(spec({ assets: [{ asset_id: "other", sha256: H }] })), { code: "UNPINNED_EVIDENCE" });
  assert.throws(() => resolveRecipe(spec({ budget: { paidUsd: 5 } })));
  assert.throws(() => resolveRecipe(spec({ use: "distribution" })));
  assert.throws(() => resolveRecipe(spec({ assets: [{ asset_id: "clip", sha256: "short" }] })));
});

test("only text the recordings contain may be quoted", () => {
  const recorded = recordedText({ interactions: [{ app_response: "Siri says 'Logged 5 reps at bodyweight. Rest 180 seconds.'", final_state: "shortcut 'Log my set in fitwithjim'" }] });
  assert.deepEqual(unrecordedQuotes("A voice says 'Logged 5 reps at bodyweight.'", recorded), []);
  assert.deepEqual(unrecordedQuotes("They say “Log my set”", recorded), []);
  assert.deepEqual(unrecordedQuotes("Siri says 'Set 1 logged. Rest 90 seconds.'", recorded), ["Set 1 logged. Rest 90 seconds."]);
  assert.deepEqual(unrecordedQuotes("No quotes here", recorded), []);
});
