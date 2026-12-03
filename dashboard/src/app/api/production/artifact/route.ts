import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { actor, socialDb } from "@/lib/social/store";
import { SocialError } from "@/lib/social/tiktok";

const reviewInput = z.object({
  id: z.uuid(),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  decision: z.enum(["approve", "reject", "revise"]),
  notes: z.string().trim().max(4000),
});
const privateHeaders = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

async function ownerDb(request: Request) {
  const owner = await actor(request);
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    global: { headers: { Authorization: request.headers.get("authorization")! } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return { db, owner };
}

function failure(error: unknown) {
  return Response.json({
    error: error instanceof SocialError ? error.message : "Production artifacts are unavailable.",
  }, { status: error instanceof SocialError ? error.status : 503, headers: privateHeaders });
}

export async function GET(request: Request) {
  try {
    const id = z.uuid().safeParse(new URL(request.url).searchParams.get("id"));
    if (!id.success) throw new SocialError("Select an artifact to preview.", 400);
    const { db, owner } = await ownerDb(request);
    const { data: artifact, error } = await db.from("production_artifacts")
      .select("id,object_path,sha256,byte_count,mime_type")
      .eq("id", id.data).eq("owner_id", owner).in("artifact_type", ["preview", "export"])
      .not("verified_at", "is", null).maybeSingle();
    if (error) throw new SocialError("Could not look up the verified artifact.", 503);
    if (!artifact || !["video/mp4", "image/png", "image/jpeg"].includes(artifact.mime_type)) {
      throw new SocialError("This artifact preview is unavailable.", 404);
    }
    const file = await socialDb().storage.from("media-engine-production").download(artifact.object_path).asStream();
    if (file.error || !file.data) throw new SocialError("The private artifact could not be read.", 503);
    return new Response(file.data, { headers: {
      ...privateHeaders,
      "Content-Type": artifact.mime_type,
      "Content-Length": String(artifact.byte_count),
      "X-Artifact-Id": artifact.id,
      "X-Artifact-Sha256": artifact.sha256,
    } });
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: Request) {
  try {
    const { db } = await ownerDb(request);
    const parsed = reviewInput.safeParse(await request.json().catch(() => null));
    if (!parsed.success) throw new SocialError("An exact artifact and a review decision are required.", 400);
    const result = await db.rpc("review_production_artifact", {
      artifact: parsed.data.id, checksum: parsed.data.sha256, verdict: parsed.data.decision, feedback: parsed.data.notes,
    });
    if (result.error?.code === "23514") throw new SocialError("The artifact or creative revision changed. Reopen the current export.", 409);
    if (result.error) throw new SocialError("Could not save the creative review.", 503);
    return Response.json({ id: result.data }, { status: 201, headers: privateHeaders });
  } catch (error) {
    return failure(error);
  }
}
