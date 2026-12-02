import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import type { SocialTokens } from "./adapter";
import { seal, unseal } from "./security";
import { grantedScopes, SocialError, tiktok } from "./tiktok";

export function socialDb() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new SocialError("Configure SUPABASE_SERVICE_ROLE_KEY on the dashboard server.", 503);
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export async function actor(request: Request) {
  const token = request.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) throw new SocialError("Sign in to continue.", 401);
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new SocialError("Configure Supabase on the dashboard server.", 503);
  const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user || data.user.is_anonymous) throw new SocialError("Sign in to continue.", 401);
  return data.user.id;
}

export function checked<T>(result: { data: T; error: unknown }) {
  if (result.error) throw new SocialError("Could not save or load TikTok data. Check the database migration and configuration.", 503);
  return result.data;
}

export type SocialDb = ReturnType<typeof socialDb>;
export type TikTokClient = ReturnType<typeof tiktok>;
export type Connection = {
  account_id: string; owner_id: string; brand_id: string; platform_account_id: string;
  environment: string; scopes: string[]; status: string; sync_cursor: number | null;
  sync_observed_at: string | null; sync_since: string | null; last_sync_at: string | null;
};
export const credentialContext = (mode: string, openId: string) => `tiktok:${mode}:${openId}`;

export function encryptedTokens(tokens: SocialTokens, mode: string) {
  if (!tokens.open_id || !tokens.access_token || !tokens.refresh_token ||
      !Number.isSafeInteger(tokens.expires_in) || tokens.expires_in <= 0 ||
      !Number.isSafeInteger(tokens.refresh_expires_in) || tokens.refresh_expires_in <= 0 ||
      typeof tokens.scope !== "string") throw new SocialError("TikTok returned incomplete authorization.", 502);
  const context = credentialContext(mode, tokens.open_id);
  return {
    access_token: seal(tokens.access_token, context + ":access"),
    refresh_token: seal(tokens.refresh_token, context + ":refresh"),
    access_expires_at: new Date(Date.now() + tokens.expires_in * 1000).toISOString(),
    refresh_expires_at: new Date(Date.now() + tokens.refresh_expires_in * 1000).toISOString(),
  };
}

export async function withConnection<T>(db: SocialDb, owner: string, account: string, mode: string,
  operation: (connection: Connection, update: (fields: object) => Promise<void>, lease: string) => Promise<T>) {
  const lease = randomUUID();
  const stamp = new Date().toISOString();
  const connection = checked(await db.from("social_connections").update({ lock_id: lease, lock_until: new Date(Date.now() + 90000).toISOString() })
    .eq("owner_id", owner).eq("account_id", account).eq("platform", "tiktok").eq("environment", mode)
    .or(`lock_until.is.null,lock_until.lt.${stamp}`).select().maybeSingle()) as Connection | null;
  if (!connection) throw new SocialError("Connection is unavailable or another operation is in progress.", 409);
  const update = async (fields: object) => {
    const row = checked(await db.from("social_connections").update(fields).eq("account_id", account).eq("lock_id", lease).select("account_id").maybeSingle());
    if (!row) throw new SocialError("Connection changed during the operation.", 409);
  };
  try {
    return await operation(connection, update, lease);
  } catch (error) {
    if (error instanceof SocialError) {
      const revoked = ["invalid_grant", "access_token_invalid", "refresh_expired"].includes(error.code);
      await update({ last_error: error.message, ...(revoked ? { status: "reconnect_required" } : {}) });
    }
    throw error;
  } finally {
    checked(await db.from("social_connections").update({ lock_id: null, lock_until: null })
      .eq("account_id", account).eq("lock_id", lease));
  }
}

export async function accessToken(db: SocialDb, api: TikTokClient, connection: Connection, lease: string) {
  if (connection.status !== "connected") throw new SocialError("Reconnect this TikTok account first.", 409);
  const stored = checked(await db.from("social_credentials").select("*").eq("account_id", connection.account_id).maybeSingle());
  if (!stored) throw new SocialError("Reconnect this TikTok account first.", 409, "refresh_expired");
  const context = credentialContext(connection.environment, connection.platform_account_id);
  if (+new Date(stored.access_expires_at) > Date.now() + 60000) return unseal(stored.access_token, context + ":access");
  if (+new Date(stored.refresh_expires_at) <= Date.now()) throw new SocialError("TikTok authorization expired. Reconnect the account.", 409, "refresh_expired");

  const renewed = checked(await db.from("social_connections").update({ lock_until: new Date(Date.now() + 90000).toISOString() })
    .eq("account_id", connection.account_id).eq("lock_id", lease).gt("lock_until", new Date().toISOString())
    .select("account_id").maybeSingle());
  if (!renewed) throw new SocialError("Connection changed before token refresh.", 409);
  const refreshed = await api.refresh(unseal(stored.refresh_token, context + ":refresh"));
  if (refreshed.open_id !== connection.platform_account_id) throw new SocialError("TikTok returned a different account. Reconnect the account.", 409, "refresh_expired");
  const scopes = grantedScopes(refreshed.scope ?? "");
  const saved = checked(await db.rpc("store_tiktok_credentials", {
    target: connection.account_id, lease, granted: scopes, tokens: encryptedTokens(refreshed, connection.environment),
  }));
  if (!saved) throw new SocialError("Connection changed during token refresh. Reconnect if needed.", 409);
  connection.scopes = scopes;
  return refreshed.access_token;
}

export function requireScope(connection: Connection, scope: string) {
  if (!connection.scopes.includes(scope)) throw new SocialError(`Authorize ${scope} in TikTok to use this feature.`, 403);
}

export function socialResponse(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export function socialFailure(error: unknown) {
  return error instanceof SocialError ? socialResponse({ error: error.message }, error.status)
    : socialResponse({ error: "TikTok operation failed. Check server configuration." }, 500);
}
