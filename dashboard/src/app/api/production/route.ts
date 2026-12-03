import { artifactDigest, readWorkspaceEvents, recordWorkspaceEvent } from "../../../../production/workspace-events.mjs";
import { actor } from "@/lib/social/store";
import { SocialError } from "@/lib/social/tiktok";
import { createReadStream } from "node:fs";
import { link, mkdir, readFile, rename, stat, unlink, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { Readable } from "node:stream";
import { z } from "zod";


async function job(request: Request, checkCreativeRevision = false) {
  const root = process.env.MEDIA_WORKSPACE_ROOT;
  if (!root) throw new SocialError("Local production is disabled on this dashboard.", 503);
  const owner = await actor(request);
  const query = new URL(request.url).searchParams;
  const post = z.uuid().safeParse(query.get("post"));
  if (!post.success) throw new SocialError("Select a calendar draft.", 400);
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
  const params = new URLSearchParams({
    id: "eq." + post.data, owner_id: "eq." + owner,
    select: checkCreativeRevision ? "format,status,approved_at,creative_revisions(id)" : "format,status,approved_at"
  });
  const response = await fetch(process.env.NEXT_PUBLIC_SUPABASE_URL + "/rest/v1/marketing_posts?" + params, {
    headers: { apikey: key, Authorization: request.headers.get("authorization")! },
    signal: AbortSignal.timeout(10000), cache: "no-store"
  });
  if (!response.ok) throw new SocialError("Could not verify access to this draft.", 502);
  const [draft] = await response.json();
  if (!draft) throw new SocialError("Draft not found.", 404);
  return { directory: join(root, owner, post.data), query, draft };
}

async function readData(path: string) {
  try {
    return JSON.parse(await readFile(path, "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return null;
  }
}

function failure(error: unknown) {
  return error instanceof SocialError
    ? Response.json({ error: error.message }, { status: error.status })
    : Response.json({ error: "Local production storage is unavailable." }, { status: 500 });
}

export async function POST(request: Request) {
  try {
    const { directory, draft } = await job(request, true);
    if (draft.status !== "draft" || draft.format !== "short_video" || !draft.approved_at) {
      throw new SocialError("Approve a short-video concept before queuing a render.", 409);
    }
    if (draft.creative_revisions?.length) {
      throw new SocialError("This creative revision requires an approved production specification.", 409);
    }
    const reader = request.body?.getReader();
    if (!reader) throw new SocialError("Upload a scene manifest.", 400);
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 128 * 1024) {
        await reader.cancel();
        throw new SocialError("The manifest exceeds 128 KB.", 413);
      }
      chunks.push(value);
    }
    const manifest = z.object({
      version: z.literal("2.2"), shots: z.array(z.unknown()).min(1).max(8)
    }).safeParse(await new Response(Buffer.concat(chunks)).json().catch(() => null));
    if (!manifest.success) throw new SocialError("Use a V2.2 scene manifest with up to eight shots.", 400);
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const temporary = join(directory, randomUUID() + ".tmp");
    const runId = randomUUID();
    await writeFile(temporary, JSON.stringify({ runId, manifest: JSON.parse(Buffer.concat(chunks).toString("utf8")) }), { mode: 0o600 });
    let created = false;
    try {
      await link(temporary, join(directory, "request.json"));
      created = true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    } finally {
      await unlink(temporary);
    }
    if (created) await recordWorkspaceEvent(directory, runId, "queued", "render_queued");
    return Response.json({ accepted: true }, { status: 202, headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return failure(error);
  }
}

export async function GET(request: Request) {
  try {
    const { directory, query } = await job(request);
    if (query.get("view") === "jsonl") {
      const encoder = new TextEncoder();
      let cursor: string | null | undefined;
      const body = new ReadableStream<Uint8Array>({
        async pull(controller) {
          try {
            const page = await readWorkspaceEvents(directory, { cursor: cursor ?? undefined });
            for (const event of page.events) controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
            cursor = page.nextCursor;
            if (!cursor) controller.close();
          } catch {
            controller.error(new Error("Production history could not be exported."));
          }
        }
      });
      return new Response(body, { headers: {
        "Cache-Control": "private, no-store", "Content-Type": "application/x-ndjson",
        "Content-Disposition": 'attachment; filename="production-events.jsonl"'
      } });
    }
    if (query.get("view") === "events") {
      const filters = z.object({
        cursor: z.string().regex(/^\d{13}-[a-f0-9-]{36}\.json$/).optional(),
        stage: z.enum(["queued", "validating", "rendering", "assembling", "review"]).optional(),
        severity: z.enum(["info", "warning", "error"]).optional()
      }).safeParse({ cursor: query.get("cursor") ?? undefined, stage: query.get("stage") ?? undefined,
        severity: query.get("severity") ?? undefined });
      if (!filters.success) throw new SocialError("Invalid production history filter.", 400);
      return Response.json(await readWorkspaceEvents(directory, filters.data), {
        headers: { "Cache-Control": "private, no-store" }
      });
    }
    const state = await readData(join(directory, "state.json")) ??
      { stage: await readData(join(directory, "request.json")) ? "queued" : "idle" };
    const media = query.get("media");
    if (!media) return Response.json({ ...state, reviewed: !!await readData(join(directory, "review.json")) });
    if (state.stage !== "ready" || !["video", "poster"].includes(media)) throw new SocialError("Preview unavailable.", 404);
    const video = media === "video";
    const file = join(directory, video ? "video.mp4" : "poster.jpg");
    const { size } = await stat(file);
    return new Response(Readable.toWeb(createReadStream(file)) as ReadableStream, { headers: {
      "Content-Type": video ? "video/mp4" : "image/jpeg",
      "Content-Length": String(size), "Cache-Control": "private, no-store"
    } });
  } catch (error) {
    return failure(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const { directory, draft } = await job(request);
    const state = await readData(join(directory, "state.json"));
    if (state?.stage !== "ready" || draft.status !== "draft") throw new SocialError("A rendered draft is required.", 409);
    const temporary = join(directory, randomUUID() + ".tmp");
    const videoSha256 = await artifactDigest(join(directory, "video.mp4"));
    await writeFile(temporary, JSON.stringify({ reviewedAt: new Date().toISOString(), videoSha256, runId: state.runId }), { mode: 0o600 });
    await rename(temporary, join(directory, "review.json"));
    if (state.runId) await recordWorkspaceEvent(directory, state.runId, "review", "preview_review_acknowledged", { videoSha256 });
    return Response.json({ reviewed: true });
  } catch (error) {
    return failure(error);
  }
}
