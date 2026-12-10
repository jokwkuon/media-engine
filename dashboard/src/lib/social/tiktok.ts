import type { SocialAdapter, SocialPost, SocialProfile, SocialPublicationStatus, SocialPublishingAdapter, SocialTokens } from "./adapter";

export const tiktokScopes = ["user.info.basic", "user.info.profile", "user.info.stats", "video.list", "video.upload", "video.publish"];
const apiOrigin = "https://open.tiktokapis.com";

export class SocialError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status = 400, code = "") {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function tiktokConfig() {
  const { TIKTOK_CLIENT_KEY: key, TIKTOK_CLIENT_SECRET: secret, TIKTOK_REDIRECT_URI: redirect, TIKTOK_MODE: mode = "sandbox" } = process.env;
  if (!key || !secret || !redirect || !["sandbox", "production"].includes(mode)) {
    throw new SocialError("Configure TikTok server credentials and the registered HTTPS callback.", 503);
  }
  const uri = URL.parse(redirect);
  if (!uri || uri.protocol !== "https:" || uri.pathname !== "/api/auth/tiktok/callback" || uri.search || uri.hash || uri.username || uri.password) {
    throw new SocialError("Configure an HTTPS TikTok callback without credentials, query parameters or fragments.", 503);
  }
  const scopes = [...new Set(["user.info.basic", ...(process.env.TIKTOK_REQUESTED_SCOPES ?? "").split(",").map(s => s.trim()).filter(s => tiktokScopes.includes(s))])];
  return { key, secret, redirect, origin: uri.origin, mode, scopes };
}

export function grantedScopes(scope: string) {
  return [...new Set(scope.split(",").map(s => s.trim()).filter(s => tiktokScopes.includes(s)))];
}

async function request<T>(path: string, options: RequestInit, wrapped = true): Promise<T> {
  let response: Response;
  try {
    response = await fetch(apiOrigin + path, { ...options, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(12000) });
  } catch {
    throw new SocialError("TikTok did not respond. Check the operation status before trying again.", 502);
  }
  const text = await response.text();
  let payload;
  try {
    payload = text ? JSON.parse(text, (_key, value, context?: { source: string }) =>
      typeof value === "number" && Number.isInteger(value) && !Number.isSafeInteger(value) ? context?.source ?? value : value) : {};
  } catch { throw new SocialError("TikTok returned an invalid response.", 502); }
  const code = typeof payload.error === "string" ? payload.error : payload.error?.code;
  if (response.status === 429 || code === "rate_limit_exceeded") {
    const retry = Number(response.headers.get("retry-after"));
    throw new SocialError(retry > 0 ? `TikTok rate limit reached. Retry in at least ${retry} seconds.` : "TikTok rate limit reached. Retry in a minute.", 429, "rate_limit_exceeded");
  }
  if (!response.ok || (code && code !== "ok")) {
    const known: Record<string, string> = {
      access_token_invalid: "TikTok access expired or was revoked. Reconnect the account.",
      invalid_grant: "TikTok authorization expired or was revoked. Reconnect the account.",
      scope_not_authorized: "Authorize the required TikTok permission before retrying.",
      unaudited_client_can_only_post_to_private_accounts: "TikTok restricts this unaudited app to private creator accounts.",
      url_ownership_unverified: "Verify this media URL prefix in the TikTok Developer Portal.",
      privacy_level_option_mismatch: "The selected privacy setting is unavailable for this creator.",
      spam_risk_too_many_pending_share: "Complete pending uploads in the TikTok inbox first.",
      spam_risk_too_many_posts: "TikTok has reached the creator’s posting limit.",
    };
    const safeCode = code && Object.hasOwn(known, code) ? code : "";
    throw new SocialError(known[safeCode] ?? "TikTok rejected the request. Check the account permissions and app configuration.", response.status >= 500 ? 502 : 422, safeCode);
  }
  return (wrapped ? payload.data : payload) as T;
}

type TikTokCreator = {
  creator_username: string;
  creator_nickname: string;
  privacy_level_options: string[];
  comment_disabled: boolean;
  duet_disabled: boolean;
  stitch_disabled: boolean;
  max_video_post_duration_sec: number;
};

export function tiktok(config = tiktokConfig()): SocialAdapter & SocialPublishingAdapter<TikTokCreator> {
  const form = (path: string, fields: Record<string, string>) => request<SocialTokens>(path, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_key: config.key, client_secret: config.secret, ...fields }),
  }, false);
  const authorization = (token: string) => ({ Authorization: `Bearer ${token}` });
  const post = <T,>(path: string, token: string, data: unknown) => request<T>(path, {
    method: "POST", headers: { ...authorization(token), "Content-Type": "application/json" }, body: JSON.stringify(data),
  });
  const adapter = {
    authorizationUrl(state: string) {
      return "https://www.tiktok.com/v2/auth/authorize/?" + new URLSearchParams({
        client_key: config.key, response_type: "code", scope: config.scopes.join(","), redirect_uri: config.redirect, state,
      });
    },
    exchange: (code: string) => form("/v2/oauth/token/", { grant_type: "authorization_code", code, redirect_uri: config.redirect }),
    refresh: (refresh_token: string) => form("/v2/oauth/token/", { grant_type: "refresh_token", refresh_token }),
    async revoke(token: string) { await form("/v2/oauth/revoke/", { token }); },
    async profile(token: string, scopes: string[]) {
      const fields = ["open_id", "display_name", "avatar_url"];
      if (scopes.includes("user.info.profile")) fields.push("username");
      if (scopes.includes("user.info.stats")) fields.push("follower_count", "following_count", "likes_count", "video_count");
      return (await request<{ user: SocialProfile }>("/v2/user/info/?fields=" + fields.join(","), { headers: authorization(token) })).user;
    },
    posts(token: string, cursor?: number) {
      const fields = "id,title,video_description,create_time,cover_image_url,duration,share_url,view_count,like_count,comment_count,share_count";
      return post<{ videos: SocialPost[]; cursor: number; has_more: boolean }>("/v2/video/list/?fields=" + fields, token, { max_count: 20, cursor });
    },
  } satisfies SocialAdapter;
  return {
    ...adapter,
    creator: (token: string) => post<TikTokCreator>("/v2/post/publish/creator_info/query/", token, {}),
    initializeVideo: (token: string, direct: boolean, source_info: unknown, post_info: unknown) =>
      post<{ publish_id: string; upload_url: string }>(direct ? "/v2/post/publish/video/init/" : "/v2/post/publish/inbox/video/init/", token, { source_info, ...(direct ? { post_info } : {}) }),
    initializePhotos: (token: string, direct: boolean, source_info: unknown, post_info: unknown) =>
      post<{ publish_id: string }>("/v2/post/publish/content/init/", token, { media_type: "PHOTO", post_mode: direct ? "DIRECT_POST" : "MEDIA_UPLOAD", source_info, post_info }),
    async uploadVideo(url: string, data: Uint8Array) {
      const upload = URL.parse(url);
      if (!upload || upload.protocol !== "https:" || upload.port || upload.username || upload.password ||
          !upload.hostname.endsWith(".tiktokapis.com")) throw new SocialError("TikTok returned an unexpected upload host.", 502);
      try {
        const response = await fetch(upload, {
          method: "PUT", redirect: "error", signal: AbortSignal.timeout(20000),
          headers: { "Content-Type": "video/mp4", "Content-Length": String(data.length), "Content-Range": `bytes 0-${data.length - 1}/${data.length}` },
          body: new Uint8Array(data),
        });
        if (response.ok) return;
      } catch { /* Keep transfer details and the signed URL on the server. */ }
      throw new SocialError("TikTok video transfer failed. Check the submission status.", 502);
    },
    status: (token: string, publish_id: string) => post<SocialPublicationStatus>("/v2/post/publish/status/fetch/", token, { publish_id }),
  };
}
