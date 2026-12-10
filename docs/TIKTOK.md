# TikTok sandbox setup for Media Engine

TikTok connects through **Analytics → Accounts**. Each connection uses TikTok’s stable `open_id`, the configured environment, and the existing owner and brand IDs. Media Engine currently groups brands into the FitWithJim and Media Network workspace areas. Choose FitWithJim for `@getfitwithjim` and GymScience under Media Network for `@gymscience8`. Legacy records and imported history stand independently until identity can be reconciled with evidence.

## Local dashboard and database

From the repository root:

```sh
cd dashboard
npm ci
npm run dev -- --hostname 127.0.0.1 --port 3000
```

The local dashboard is **http://127.0.0.1:3000/**. For OAuth use the HTTPS dashboard origin throughout the flow so that the browser can return the secure, host-only state cookie. Supabase sign-in is required. Blender, a GPU and Ollama are unnecessary for TikTok operations.

`supabase/migrations/20261202000000_tiktok_connections.sql` is additive. Apply it to a disposable Supabase environment first, then apply through your normal reviewed migration workflow using the intended project. It adds owner-scoped connection metadata, server-only credentials and OAuth attempts, historical post snapshots, publishing reservations, and service-only functions. Browser roles have no access to the credential table or raw platform identifiers. Reverting the app can leave the additive schema in place. Export connection, snapshot, and delivery records before considering any schema rollback.

## Server environment

Open `dashboard/.env.local` in a local editor, using [dashboard/.env.example](../dashboard/.env.example) for the variable names. Next.js loads this file from the dashboard directory. Keep it ignored and private. Restart the dashboard after edits.

| Variable | Value |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Existing dashboard Supabase URL and publishable key |
| `SUPABASE_SERVICE_ROLE_KEY` | In the same Supabase project, open **Settings → API Keys** and copy the server-only service-role key into this line |
| `TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET` | In TikTok Developer Portal, open **fitwithjim → Sandbox → media engine**, then copy the corresponding sandbox credentials locally |
| `TIKTOK_REDIRECT_URI` | Exact registered HTTPS URI, including `/api/auth/tiktok/callback` |
| `TIKTOK_MODE` | `sandbox` for these credentials. Production credentials are a separate deployment configuration and all API publishing is disabled there |
| `TIKTOK_TOKEN_ENCRYPTION_KEY` | Base64-encoded 32 bytes. Generate once with `openssl rand -base64 32`, store in the local file and back up in a secret manager. Changing the key requires reauthorization or re-encryption |
| `TIKTOK_REQUESTED_SCOPES` | Comma-separated optional scopes enabled in the sandbox. Start with `user.info.profile,user.info.stats,video.list` wherever they are enabled. Add `video.upload,video.publish` only once enabled and needed. Basic identity is requested automatically |
| `TIKTOK_MEDIA_BASE_URL` | Optional verified HTTPS media path ending at the photo prefix |
| `TIKTOK_MAINTENANCE_SECRET` | Optional independent random secret of at least 32 characters for n8n or local maintenance |

## Stable HTTPS callback

The DNS lookup for `media.fitwithjim.com` returned NXDOMAIN on December 2, 2026. The public FitWithJim site is served by Vercel and its DNS uses the existing dns-parking.com nameservers. The repository does not declare a deployed dashboard URL. The intended permanent URI after provisioning is:

```text
https://media.fitwithjim.com/api/auth/tiktok/callback
```

For Mac sandbox work, use a stable ngrok development domain from the operator’s ngrok account if the TikTok sandbox accepts that hostname. The assigned hostname persists across agent restarts. Install the macOS agent, add your account’s authtoken using ngrok’s local setup instructions, and save this local traffic policy with your authorized sign-in email substituted:

```yaml
on_http_request:
  - actions:
      - type: oauth
        config:
          provider: google
  - expressions:
      - "!(actions.ngrok.oauth.identity.email in ['operator@example.com'])"
    actions:
      - type: deny
        config:
          status_code: 403
```

With the dashboard bound to loopback, replace `<assigned-ngrok-host>` with the hostname shown in your ngrok account:

```sh
ngrok http http://127.0.0.1:3000 --url https://<assigned-ngrok-host> --traffic-policy-file tiktok-access.yml --inspect=false
```

Register `https://<assigned-ngrok-host>/api/auth/tiktok/callback` after confirming the exact hostname and OAuth access. Keep the original Host header and keep request capture and query logging disabled for the callback. Supabase sign-in continues to apply inside the gateway. [ngrok development domains](https://ngrok.com/docs/gateway/domains/index) · [ngrok OAuth access policy](https://ngrok.com/docs/gateway/traffic-policy/examples/oauth-protection)

For the permanent domain, provision a separately access-protected Vercel dashboard deployment, or map the subdomain to an access-protected tunnel when you have the relevant hosting and DNS permissions. Keep the existing public site deployment separate. The hosted smoke workflow can validate the dashboard URL once provisioned. A locally tunneled build can use `npm run start -- --hostname 127.0.0.1 --port 3000` after `npm run build` to avoid exposing development tooling.

Verify DNS, the certificate, Access enforcement, and a dashboard sign-in on the HTTPS origin before registering the URL. A GET to the callback on that origin without state should return to the dashboard with an invalid-state message once the server is configured. If another persistent HTTPS host is used, register its exact origin plus `/api/auth/tiktok/callback`. Register the same byte-for-byte value under Web Login Kit redirect URI in the sandbox. Confirm the two accounts are sandbox target users and that the requested products and scopes are enabled. [TikTok Login Kit Web](https://developers.tiktok.com/docs/en/login-kit-web)

## Read-only sandbox verification

1. Sign in to the HTTPS dashboard. In **Analytics → Accounts**, select the appropriate brand and choose **Connect TikTok**. Use the intended TikTok login. Confirm the displayed identity and granted scopes.
2. Select **Synchronize content**. Continue when the control reports more pages. Confirm imported records in **Analytics → Posts**, the account measurements where authorized, and the absence of unavailable values.
3. Repeat with the second account under GymScience. Verify both appear only in their matching brand view. Do this verification before requesting any posting approval.

Initial synchronization fetches visible historical video pages in two-page batches. Later synchronizations cover new posts and revisit a rolling 30-day overlap relative to the last successful sync. Continue to the end of a batch sequence to advance the sync timestamp. Private posts and their metrics are outside Display API coverage. Cover URLs may expire and are refreshed when the associated post is read again. Historical snapshots are stored in the database. [TikTok Display API](https://developers.tiktok.com/docs/en/display-api-overview)

## Review and sandbox publishing

Open a video or photo draft in the existing content calendar or post tracker. Its account determines the destination. Select **Review TikTok delivery**, choose a method, preview the media, enter the caption and settings, and approve the submission explicitly. For inbox delivery, finish in the TikTok app and keep the sandbox post private. TikTok can accept a video upload without accepting its caption, so copy the caption into the in-app editor. Private Direct Post requires the creator to offer **Only me**. Paid partnerships require a compatible visibility and cannot use this private test path. Production Direct Post is disabled for this internal integration. [TikTok Content Sharing Guidelines](https://developers.tiktok.com/docs/en/content-sharing-guidelines)

For a local rendered MP4, install `ffprobe` or point `MEDIA_FFPROBE` at the repository’s installed binary. The current integration accepts one upload chunk up to 32 MiB. Video limits are 23–60 fps, H.264 or H.265, 360–4096 pixels per side, and the applicable TikTok or creator duration limit. Posting is initiated from the review screen. Calendar dates remain planning dates. Use **Check TikTok status** to distinguish inbox delivery, processing, failure and confirmed publication. An unclear result is held for review to prevent duplicate submissions. [TikTok Media Transfer Guide](https://developers.tiktok.com/docs/en/content-posting-api-media-transfer-guide)

For photos, use **Manage URL properties** in TikTok Developer Portal to verify ownership of a dedicated domain or path prefix. Host only the images selected for delivery under it. They must be publicly fetchable by TikTok without cookies, authentication, redirects or query tokens. Use immutable JPEG/WebP URLs. The current Supabase `media-engine-assets` bucket is private and should remain private. Verification for fitwithjim.com does not extend to the Supabase storage hostname. Until a verified host is available, use **Ready to post ZIP** in Slideshows and publish manually. The slideshow crop, order and export features remain available. [TikTok Photo Posts](https://developers.tiktok.com/docs/en/content-posting-api-reference-photo-post)

## Optional n8n job

Use a loopback HTTP Request node to POST to `http://127.0.0.1:3000/api/social/tiktok/maintenance` with bearer authentication using `TIKTOK_MAINTENANCE_SECRET`. Store the secret in n8n credentials. The JSON body accepts the internal `accountId` and `action` of `refresh`, `sync`, `full-sync` or `status`. A status check also needs `postId`, the calendar record ID. On `more: true`, continue the same synchronization. Use `full-sync` for occasional refreshes of older engagement. Retry transient 409, 429 and 5xx failures with backoff, using any delay specified in the response. Stop automatic retries on a revoked or missing grant until an operator resolves it. Keep the maintenance endpoint behind the dashboard access gateway and run n8n locally. This job can check status and import data. Publishing always starts from explicit dashboard approval. Polling handles the current status requirements without a public webhook endpoint. [TikTok Get Post Status](https://developers.tiktok.com/docs/en/content-posting-api-reference-get-video-status)
