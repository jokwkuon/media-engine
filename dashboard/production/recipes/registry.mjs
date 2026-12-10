// Production recipes the durable worker can execute. A recipe is a versioned adapter around an existing renderer:
// the planner and the job specification supply structured inputs only; no job carries renderer code.
//
// Job specification (production_jobs.specification), version 1:
//   { version: 1,
//     recipe:  { id, version },
//     product: { productId, appVersions },
//     brief:   { briefId, title, format, objective, hook, outline, cta, audienceEvidenceIds, creativeReferenceIds,
//                claims: [{ featureId, text, evidenceAssetIds }] },
//     inputs:  recipe-specific (see each recipe's schema),
//     assets:  [{ asset_id, sha256 }]          every product asset the inputs reference, pinned by version
//     use:     "test" | "production"           distribution is never executed by the worker
//     export:  { width, height, fps }
//     budget:  { paidUsd }                     0 <= paidUsd <= the recipe's capUsd (OpenRouter spend rules) }
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { productPanelCarousel, productPanelVideo } from "./product-panel.mjs";
import { dataCarousel, motivationalMotion, showcaseCarousel } from "./fwj-content.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const template = join(here, "../creative/templates/product-panel");
const digest = files => createHash("sha256").update(files.map(f => readFileSync(join(template, f))).join("\0")).digest("hex");
const digestOf = (dir, files) => createHash("sha256").update(files.map(f => readFileSync(join(here, "../creative/templates", dir, f))).join("\0")).digest("hex");

const assetRef = z.strictObject({ asset_id: z.string().regex(/^[a-z0-9][a-z0-9_-]*$/), sha256: z.string().regex(/^[0-9a-f]{64}$/) });
export const specificationSchema = z.object({
  version: z.literal(1),
  recipe: z.strictObject({ id: z.string(), version: z.string() }),
  product: z.object({ productId: z.string().regex(/^[a-z0-9][a-z0-9_-]*$/) }).passthrough(),
  brief: z.object({ briefId: z.string().min(1), title: z.string().min(1),
    claims: z.array(z.object({ featureId: z.string(), text: z.string(), evidenceAssetIds: z.array(z.string()).min(1) })).min(1) }).passthrough(),
  inputs: z.record(z.string(), z.unknown()),
  assets: z.array(assetRef).min(1).max(12),
  use: z.enum(["test", "production"]),
  export: z.object({ width: z.number().int(), height: z.number().int(), fps: z.number().int().optional() }),
  budget: z.object({ paidUsd: z.number().min(0).max(6) }),
});

export const recipes = {
  "product-panel": {
    version: "1", kind: "video", resource: "cpu", capUsd: 0, run: productPanelVideo,
    implementation: () => digest(["index.html", "animate.mjs", "screens.mjs", "sound.py", "../../audio/voice.py", "../../contact-sound.mjs", "../../audio-cue-audit.mjs"]),
  },
  "product-panel-carousel": {
    version: "1", kind: "carousel", resource: "cpu", capUsd: 0, run: productPanelCarousel,
    implementation: () => digest(["index.html", "render.mjs", "screens.mjs"]),
  },
  // Real-screen FitWithJim formats (templates/showcase-carousel, data-carousel, motivation). Showcase may buy hand plates
  // (OpenRouter images); motivation may buy script variants (text). Data carousels never spend.
  "showcase-carousel": {
    version: "1", kind: "carousel", resource: "cpu", capUsd: 1, run: showcaseCarousel,
    implementation: () => digestOf("showcase-carousel", ["index.html", "render.mjs", "plates.py"]),
  },
  "data-carousel": {
    version: "1", kind: "carousel", resource: "cpu", capUsd: 0, run: dataCarousel,
    implementation: () => digestOf("data-carousel", ["index.html", "render.mjs"]),
  },
  "motivational-motion": {
    version: "1", kind: "video", resource: "cpu", capUsd: 0.1, run: motivationalMotion,
    implementation: () => digestOf("motivation", ["index.html", "render.mjs", "vo.py", "align.py", "score.py"]),
  },
};

/** Validate a specification against the registry. Throws with a specific message. */
export function resolveRecipe(specification) {
  const spec = specificationSchema.parse(specification);
  const recipe = Object.hasOwn(recipes, spec.recipe.id) ? recipes[spec.recipe.id] : null;
  if (!recipe) throw Object.assign(new Error(`Unknown recipe ${spec.recipe.id}`), { code: "UNKNOWN_RECIPE" });
  if (recipe.version !== spec.recipe.version) {
    throw Object.assign(new Error(`Recipe ${spec.recipe.id} is version ${recipe.version}, not ${spec.recipe.version}`), { code: "RECIPE_VERSION" });
  }
  if (spec.budget.paidUsd > recipe.capUsd) {
    throw Object.assign(new Error(`Budget $${spec.budget.paidUsd} exceeds recipe ${spec.recipe.id} cap $${recipe.capUsd}`), { code: "BUDGET_EXCEEDED" });
  }
  const claimed = new Set(spec.assets.map(a => a.asset_id));
  for (const claim of spec.brief.claims) for (const id of claim.evidenceAssetIds) {
    if (!claimed.has(id)) throw Object.assign(new Error(`Claim evidence ${id} is not a pinned asset`), { code: "UNPINNED_EVIDENCE" });
  }
  return { spec, recipe };
}
