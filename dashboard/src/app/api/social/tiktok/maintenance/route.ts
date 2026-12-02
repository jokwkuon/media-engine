import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { accessToken, checked, socialDb, socialFailure, socialResponse, withConnection } from "../../../../../lib/social/store";
import { syncTikTok } from "../../../../../lib/social/sync";
import { checkPublication } from "../../../../../lib/social/publish";
import { tiktok, tiktokConfig } from "../../../../../lib/social/tiktok";

const input = z.discriminatedUnion("action", [
  z.object({ action: z.literal("refresh"), accountId: z.uuid() }),
  z.object({ action: z.enum(["sync", "full-sync"]), accountId: z.uuid() }),
  z.object({ action: z.literal("status"), accountId: z.uuid(), postId: z.uuid() }),
]);

export async function POST(request: Request) {
  const secret = process.env.TIKTOK_MAINTENANCE_SECRET ?? "";
  const expected = Buffer.from("Bearer " + secret);
  const actual = Buffer.from(request.headers.get("authorization") ?? "");
  if (secret.length < 32 || expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    return socialResponse({ error: "Maintenance authorization required." }, 401);
  }
  try {
    const parsed = input.safeParse(await request.json());
    if (!parsed.success) return socialResponse({ error: "Invalid maintenance operation." }, 400);
    const command = parsed.data;
    const config = tiktokConfig();
    const db = socialDb();
    const row = checked(await db.from("social_connections").select("owner_id").eq("account_id", command.accountId)
      .eq("environment", config.mode).eq("platform", "tiktok").maybeSingle());
    if (!row) return socialResponse({ error: "Account unavailable." }, 404);
    const api = tiktok(config);
    const result = await withConnection(db, row.owner_id, command.accountId, config.mode, async (connection, update, lease) => {
      const token = await accessToken(db, api, connection, lease);
      switch (command.action) {
        case "refresh": return { status: "connected" };
        case "sync":
        case "full-sync": return syncTikTok(db, api, connection, token, update, command.action === "full-sync");
        case "status": return checkPublication(db, api, connection, token, command.postId);
      }
    });
    return socialResponse(result);
  } catch (error) {
    return socialFailure(error);
  }
}
