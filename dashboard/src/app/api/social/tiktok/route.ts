import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { encryptionKey, stateDigest, unseal } from "../../../../lib/social/security";
import { actor, accessToken, checked, credentialContext, socialDb, socialFailure, socialResponse, withConnection } from "../../../../lib/social/store";
import { SocialError, tiktok, tiktokConfig } from "../../../../lib/social/tiktok";
import { syncTikTok } from "../../../../lib/social/sync";
import { checkPublication, publish, publishingOptions } from "../../../../lib/social/publish";

const command = z.object({
  action: z.enum(["connect", "sync", "disconnect", "options", "publish", "status"]),
  brandId: z.uuid().optional(),
  accountId: z.uuid().optional(),
  postId: z.uuid().optional(),
});

export async function POST(request: Request) {
  try {
    const owner = await actor(request);
    const config = tiktokConfig();
    const db = socialDb();
    const api = tiktok(config);
    const multipart = request.headers.get("content-type")?.startsWith("multipart/form-data");
    const length = Number(request.headers.get("content-length"));
    if (multipart && (!length || length > 33 * 1024 * 1024)) throw new SocialError("Upload an MP4 up to 32 MiB.", 413);
    const form = multipart ? await request.formData() : null;
    const input = command.safeParse(form ? Object.fromEntries(form) : await request.json());
    if (!input.success) throw new SocialError("Invalid TikTok operation.");
    const { action, accountId, brandId, postId } = input.data;

    if (action === "connect") {
      if (request.headers.get("origin") !== config.origin) throw new SocialError("Open the dashboard at the registered HTTPS callback origin to connect TikTok.", 409);
      if (!brandId) throw new SocialError("Select a brand.");
      encryptionKey();
      const brand = checked(await db.from("brands").select("id").eq("owner_id", owner).eq("id", brandId).maybeSingle());
      if (!brand) throw new SocialError("Brand is unavailable.", 404);
      if (accountId) {
        const existing = checked(await db.from("social_connections").select("account_id").eq("owner_id", owner)
          .eq("brand_id", brandId).eq("account_id", accountId).eq("platform","tiktok").eq("environment", config.mode).maybeSingle());
        if (!existing) throw new SocialError("TikTok account is unavailable.", 404);
      }
      const state = randomBytes(32).toString("base64url");
      checked(await db.from("social_oauth_attempts").delete().lt("expires_at", new Date().toISOString()));
      checked(await db.from("social_oauth_attempts").insert({ digest: stateDigest(state), owner_id: owner,
        brand_id: brandId, account_id: accountId ?? null, expires_at: new Date(Date.now() + 600000).toISOString() }));
      const response = NextResponse.json({ url: api.authorizationUrl(state) }, { headers: { "Cache-Control": "no-store" } });
      response.cookies.set("__Host-tiktok-state", state, { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 600 });
      return response;
    }
    if (!accountId) throw new SocialError("Select a TikTok account.");
    const result = await withConnection(db, owner, accountId, config.mode, async (connection, update, lease) => {
      if (action === "disconnect") {
        const stored = checked(await db.from("social_credentials").select("access_token").eq("account_id", accountId).maybeSingle());
        if (stored) {
          const context = credentialContext(connection.environment, connection.platform_account_id);
          try { await api.revoke(unseal(stored.access_token, context + ":access")); }
          catch (error) {
            if (!(error instanceof SocialError && error.code === "access_token_invalid")) throw error;
            if (connection.status === "connected") {
              try {
                const fresh = await accessToken(db, api, connection, lease);
                await api.revoke(fresh);
              } catch (refreshError) {
                if (!(refreshError instanceof SocialError && ["invalid_grant", "access_token_invalid", "refresh_expired"].includes(refreshError.code))) throw refreshError;
              }
            }
          }
        }
        const disconnected = checked(await db.rpc("disconnect_tiktok", { target: accountId, lease }));
        if (!disconnected) throw new SocialError("Connection changed during disconnection.", 409);
        return { status: "disconnected" };
      }
      const token = await accessToken(db, api, connection, lease);
      if (action === "sync") return syncTikTok(db, api, connection, token, update);
      if (action === "options") return publishingOptions(api, token, connection);
      if (action === "status" && postId) return checkPublication(db, api, connection, token, postId);
      if (action === "publish" && postId && form) return publish(db, api, connection, token, postId, form);
      throw new SocialError("Invalid TikTok operation.");
    });
    return socialResponse(result);
  } catch (error) {
    return socialFailure(error);
  }
}
