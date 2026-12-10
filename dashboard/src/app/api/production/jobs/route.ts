// Queue a render of an approved creative revision on the durable production queue.
// The owner's own token proves access to the revision; the service role only performs the insert the queue
// contract reserves for it. Every pinned product asset is authorized for the requested use before queuing, and
// the worker authorizes again when it executes.
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { actor, socialDb } from "@/lib/social/store";
import { SocialError } from "@/lib/social/tiktok";
import { loadProductLibrary, ProductAssetError, productKnowledge, resolveProductAsset, unrecordedQuotes } from "../../../../../production/creative/assets/product-library.mjs";
import { resolveRecipe } from "../../../../../production/recipes/registry.mjs";

const headers = { "Cache-Control": "private, no-store" };
const body = z.object({ revisionId: z.uuid(), submissionId: z.uuid(), specification: z.record(z.string(), z.unknown()) });

export async function POST(request: Request) {
  try {
    const owner = await actor(request);
    const parsed = body.safeParse(await request.json().catch(() => null));
    if (!parsed.success) throw new SocialError("A revision, a submission ID and a specification are required.", 400);
    const user = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
      global: { headers: { Authorization: request.headers.get("authorization")! } }, auth: { persistSession: false, autoRefreshToken: false } });
    const { data: revision } = await user.from("creative_revisions")
      .select("id,brand_id,content_id,brief,creative_epoch,calendar_post_id,marketing_posts(status,approved_at,creative_epoch)")
      .eq("id", parsed.data.revisionId).eq("owner_id", owner).maybeSingle();
    if (!revision) throw new SocialError("Creative revision not found.", 404);
    const post = revision.marketing_posts as unknown as { status: string; approved_at: string | null; creative_epoch: number } | null;
    if (!post || post.status !== "draft" || !post.approved_at || post.creative_epoch !== revision.creative_epoch) {
      throw new SocialError("Only the current approved concept can be rendered.", 409);
    }
    const { data: brand } = await user.from("brands").select("name").eq("id", revision.brand_id).eq("owner_id", owner).maybeSingle();
    if (!brand) throw new SocialError("Brand not accessible.", 404);

    // The stored revision is authoritative for the concept text; the specification adds product evidence and inputs.
    const stored = revision.brief as Record<string, unknown>;
    const proposed = parsed.data.specification as { brief?: Record<string, unknown> };
    const specification = { ...proposed, brief: { ...(proposed.brief ?? {}), revisionId: revision.id,
      title: stored.title, format: stored.format, hook: stored.hook, outline: stored.outline, cta: stored.cta } };
    let checked;
    try { checked = resolveRecipe(specification); }
    catch (error) { throw new SocialError("Invalid production specification: " + (error instanceof Error ? error.message.slice(0, 300) : "unknown"), 400); }
    const { spec, recipe } = checked;
    if ((recipe.kind === "carousel") !== (stored.format === "carousel")) throw new SocialError(`Recipe ${spec.recipe.id} does not produce a ${stored.format}.`, 409);

    const { library } = await loadProductLibrary({ productId: spec.product.productId, owner, brand: brand.name });
    for (const claim of spec.brief.claims) {
      const feature = library.features[claim.featureId];
      if (!feature || feature.status !== "verified") throw new SocialError(`Claim feature ${claim.featureId} is not verified product evidence.`, 422);
    }
    for (const asset of spec.assets) {
      await resolveProductAsset({ productId: spec.product.productId, owner, brand: brand.name, assetId: asset.asset_id, use: spec.use, expectSha256: asset.sha256 });
    }

    // A recreated assistant voice may only say what the recordings show the assistant saying.
    const voice = (spec.inputs as { voice?: { lines: { id: string; text: string; role?: string }[] } }).voice;
    const assistant = voice?.lines.filter(line => line.role === "assistant") ?? [];
    if (assistant.length) {
      const knowledge = await productKnowledge({ owner, brand: brand.name, query: "" });
      for (const line of assistant) {
        if (!knowledge || unrecordedQuotes(`"${line.text}"`, knowledge.recordedText).length) {
          throw new SocialError(`Assistant line ${line.id} is not text the recordings show.`, 422);
        }
      }
    }

    const service = socialDb();
    const row = { owner_id: owner, brand_id: revision.brand_id, content_id: revision.content_id, revision_id: revision.id,
      kind: recipe.kind, submission_id: parsed.data.submissionId, specification: spec, resource_class: recipe.resource };
    const inserted = await service.from("production_jobs").insert(row).select("id,status,generation").single();
    if (inserted.error?.code === "23505") {
      const existing = await service.from("production_jobs").select("id,status,generation,revision_id")
        .eq("owner_id", owner).eq("submission_id", parsed.data.submissionId).single();
      if (existing.data?.revision_id !== revision.id) throw new SocialError("That submission ID was used for another revision.", 409);
      return Response.json({ job: existing.data, duplicate: true }, { status: 200, headers });
    }
    if (inserted.error) throw new SocialError("Could not queue the render.", 503);
    return Response.json({ job: inserted.data, duplicate: false }, { status: 201, headers });
  } catch (error) {
    if (error instanceof ProductAssetError) {
      const status = ["FORBIDDEN_OWNER", "FORBIDDEN_BRAND"].includes(error.code) ? 403 : ["UNKNOWN_ASSET", "UNKNOWN_PRODUCT"].includes(error.code) ? 404 : 422;
      return Response.json({ error: error.message, code: error.code }, { status, headers });
    }
    if (error instanceof SocialError) return Response.json({ error: error.message }, { status: error.status, headers });
    return Response.json({ error: "Production queue unavailable." }, { status: 503, headers });
  }
}
