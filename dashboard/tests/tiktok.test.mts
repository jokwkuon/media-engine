import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { encryptionKey, seal, stateDigest, unseal, validState } from "../src/lib/social/security.ts";
import { verifiedPhotoUrl, publishingStatus, sandboxPostingAllowed } from "../src/lib/social/media-rules.ts";
import { grantedScopes, tiktok } from "../src/lib/social/tiktok.ts";

const fixtureConfig = {
  key: "fixture-key", secret: "fixture-secret", redirect: "https://media.example.com/api/auth/tiktok/callback",
  origin: "https://media.example.com", mode: "sandbox", scopes: ["user.info.basic", "video.list"],
};

test("matches unpredictable OAuth state with its browser cookie", () => {
  const state = randomBytes(32).toString("base64url");
  assert.equal(validState(state, state), true);
  assert.equal(validState(state, randomBytes(32).toString("base64url")), false);
  assert.equal(validState(state, ""), false);
  assert.equal(validState("invalid", "invalid"), false);
  assert.notEqual(stateDigest(state), state);
});

test("encrypts tokens with randomized authenticated envelopes bound to the account and token kind", () => {
  const key = encryptionKey(randomBytes(32).toString("base64"));
  assert.throws(() => encryptionKey("small"));
  const token = "fixture-access-token";
  const first = seal(token, "sandbox:account-one:access", key);
  assert.notEqual(first, seal(token, "sandbox:account-one:access", key));
  assert.equal(unseal(first, "sandbox:account-one:access", key), token);
  assert.throws(() => unseal(first, "sandbox:account-two:access", key));
  assert.throws(() => unseal(first, "sandbox:account-one:refresh", key));
  const parts = first.split(".");
  parts[2] = randomBytes(16).toString("base64url");
  assert.throws(() => unseal(parts.join("."), "sandbox:account-one:access", key));
});

test("uses TikTok OAuth v2 forms, rotated tokens, and response-derived scopes", async t => {
  const requests: { path: string; body: URLSearchParams }[] = [];
  t.mock.method(globalThis, "fetch", async (path: string, init: RequestInit) => {
    requests.push({ path, body: init.body as URLSearchParams });
    if (path.endsWith("/revoke/")) return new Response(null, { status: 200 });
    return Response.json({ open_id: "stable", access_token: "access", refresh_token: "new-refresh", scope: "user.info.basic" });
  });
  const client = tiktok(fixtureConfig);
  const authorize = new URL(client.authorizationUrl("fixture-state"));
  assert.equal(authorize.searchParams.get("state"), "fixture-state");
  assert.equal(authorize.searchParams.get("scope"), "user.info.basic,video.list");
  assert.equal(authorize.searchParams.has("client_secret"), false);
  const tokens = await client.exchange("special+%code");
  assert.equal(requests[0].path, "https://open.tiktokapis.com/v2/oauth/token/");
  assert.equal(requests[0].body.get("code"), "special+%code");
  assert.equal(requests[0].body.get("redirect_uri"), fixtureConfig.redirect);
  assert.deepEqual(grantedScopes(tokens.scope), ["user.info.basic"]);
  assert.equal((await client.refresh("old-refresh")).refresh_token, "new-refresh");
  assert.equal(requests[1].body.get("refresh_token"), "old-refresh");
  await client.revoke("access");
  assert.equal(requests[2].body.get("token"), "access");
});

test("requests granted profile fields only and transmits a historical pagination cursor", async t => {
  const requests: [string, RequestInit][] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    requests.push([url, init]);
    const data = url.includes("user/info") ? { user: { open_id: "identity" } } : { videos: [], cursor: 1700000000000, has_more: true };
    return Response.json({ data, error: { code: "ok" } });
  });
  const client = tiktok(fixtureConfig);
  await client.profile("token", ["user.info.basic"]);
  assert.doesNotMatch(requests[0][0], /username|follower_count/);
  await client.profile("token", ["user.info.basic", "user.info.profile", "user.info.stats"]);
  assert.match(requests[1][0], /username/);
  assert.match(requests[1][0], /follower_count/);
  const page = await client.posts("token");
  await client.posts("token", page.cursor);
  assert.deepEqual(JSON.parse(String(requests[3][1].body)), { max_count: 20, cursor: 1700000000000 });
});

test("reports revocation, rate limits and TikTok upload rejection without returning provider error text", async t => {
  const fetchMock = t.mock.method(globalThis, "fetch", async () => Response.json({ error: "invalid_grant", error_description: "private" }, { status: 400 }));
  const api = tiktok(fixtureConfig);
  await assert.rejects(api.refresh("old"), { code: "invalid_grant" });
  fetchMock.mock.mockImplementationOnce(async () => Response.json({ error: { code: "rate_limit_exceeded" } }, { status: 429, headers: { "Retry-After": "30" } }));
  await assert.rejects(api.posts("token"), { status: 429, message: /30 seconds/ });
  fetchMock.mock.mockImplementationOnce(async () => Response.json({ error: { code: "scope_not_authorized", message: "private" } }, { status: 403 }));
  await assert.rejects(api.initializeVideo("token", false, {}, {}), { code: "scope_not_authorized", message: /Authorize/ });
});

test("only a TikTok publication confirmation marks media published", () => {
  assert.equal(publishingStatus("SEND_TO_USER_INBOX"), "inbox");
  assert.equal(publishingStatus("PROCESSING_UPLOAD"), "processing");
  assert.equal(publishingStatus("PUBLISH_COMPLETE"), "published");
  assert.equal(publishingStatus("FAILED"), "failed");
  assert.equal(publishingStatus("UNKNOWN"), "unknown");
});

test("accepts only HTTPS photo URLs within the exact configured prefix", () => {
  const root = "https://assets.example.com/photos";
  assert.equal(verifiedPhotoUrl(root + "/01.webp", root), root + "/01.webp");
  for (const candidate of [
    "http://assets.example.com/photos/01.jpg", "https://assets.example.com.evil.test/photos/01.jpg",
    "https://assets.example.com/photos-backup/01.jpg", root + "/../01.jpg", root + "/%252e%252e/01.jpg",
    root + "/01.jpg?token=private", root + "/01.jpg#slide", "https://private@assets.example.com/photos/01.jpg",
  ]) assert.equal(verifiedPhotoUrl(candidate, root), null);
});


test("sandbox capabilities require the scope for each delivery method", () => {
  assert.equal(sandboxPostingAllowed("production", ["video.publish", "video.upload"], "direct"), false);
  assert.equal(sandboxPostingAllowed("production", ["video.publish", "video.upload"], "inbox"), false);
  assert.equal(sandboxPostingAllowed("sandbox", ["video.upload"], "direct"), false);
  assert.equal(sandboxPostingAllowed("sandbox", ["video.publish"], "inbox"), false);
  assert.equal(sandboxPostingAllowed("sandbox", ["video.publish"], "direct"), true);
});

test("video transfer sends a bounded byte range and keeps ambiguous failures separate from publication", async t => {
  const requests: RequestInit[] = [];
  t.mock.method(globalThis, "fetch", async (_url: URL, init: RequestInit) => {
    requests.push(init);
    return new Response(null, { status: 503 });
  });
  const api = tiktok(fixtureConfig);
  const bytes = Uint8Array.of(1, 2, 3, 4);
  await assert.rejects(api.uploadVideo("https://upload.us.tiktokapis.com.evil.test/video", bytes), { status: 502 });
  assert.equal(requests.length, 0);
  await assert.rejects(api.uploadVideo("https://upload.us.tiktokapis.com/video/?upload_token=fixture", bytes), { message: /transfer failed/ });
  assert.equal(requests[0].method, "PUT");
  assert.equal(requests[0].redirect, "error");
  assert.equal(new Headers(requests[0].headers).get("Content-Range"), "bytes 0-3/4");
  assert.equal(new Headers(requests[0].headers).has("Authorization"), false);
  assert.deepEqual(requests[0].body, bytes);
});
