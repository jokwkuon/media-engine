import { NextRequest, NextResponse } from "next/server";
import { stateDigest, validState } from "../../../../../lib/social/security";
import { checked, encryptedTokens, socialDb, withConnection } from "../../../../../lib/social/store";
import { grantedScopes, tiktok, tiktokConfig } from "../../../../../lib/social/tiktok";

export async function GET(request: NextRequest) {
  let config;
  try { config = tiktokConfig(); } catch { return new Response("TikTok callback is unavailable.", { status: 503 }); }
  const returnTo = (status: string, consumeCookie = true) => {
    const response = NextResponse.redirect(new URL("/?tiktok=" + status, config.origin), 303);
    if (consumeCookie) response.cookies.set("__Host-tiktok-state", "", { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 0 });
    response.headers.set("Cache-Control", "no-store");
    response.headers.set("Referrer-Policy", "no-referrer");
    return response;
  };
  if (request.headers.get("host") !== new URL(config.origin).host) return new Response("Invalid callback host.", { status: 400 });
  const query = request.nextUrl.searchParams;
  const state = query.get("state") ?? "";
  if (!validState(state, request.cookies.get("__Host-tiktok-state")?.value ?? "")) return returnTo("invalid-state", false);
  try {
    const db = socialDb();
    const attempt = checked(await db.from("social_oauth_attempts").delete().eq("digest", stateDigest(state))
      .gt("expires_at", new Date().toISOString()).select().maybeSingle());
    if (!attempt) return returnTo("invalid-state");
    const code = query.get("code");
    if (query.has("error") || !code) return returnTo("declined");
    const api = tiktok(config);
    const connect = async (lease?: string) => {
      try {
        const tokens = await api.exchange(code);
        const scopes = grantedScopes(tokens.scope ?? "");
        if (!scopes.includes("user.info.basic")) return "missing-basic";
        const profile = await api.profile(tokens.access_token, scopes);
        if (!profile.open_id || profile.open_id !== tokens.open_id) return "failed";
        checked(await db.rpc("connect_tiktok", {
          actor: attempt.owner_id, brand: attempt.brand_id, target: attempt.account_id, mode: config.mode,
          identity_data: profile, granted: scopes, tokens: encryptedTokens(tokens, config.mode), expected_lease: lease ?? null,
        }));
        return "connected";
      } catch { return "failed"; }
    };
    const status = attempt.account_id
      ? await withConnection(db, attempt.owner_id, attempt.account_id, config.mode, (_connection, _update, lease) => connect(lease))
      : await connect();
    return returnTo(status);
  } catch {
    return returnTo("failed");
  }
}
