import { SocialError } from "./tiktok";
import { checked, type Connection, type SocialDb, type TikTokClient } from "./store";

export async function syncTikTok(db: SocialDb, api: TikTokClient, connection: Connection, token: string, update: (fields: object) => Promise<void>, full = false) {
  const account = connection.account_id;
  const owner = connection.owner_id;
  const observed = connection.sync_observed_at ?? new Date().toISOString();
  const base = { owner_id: owner, account_id: account };
  const canList = connection.scopes.includes("video.list");
  const canReadStats = connection.scopes.includes("user.info.stats");
  if (!canList && !canReadStats) throw new SocialError("Authorize video.list or user.info.stats to synchronize.", 403);

  const since = connection.sync_observed_at ? connection.sync_since
    : !full && connection.last_sync_at ? new Date(+new Date(connection.last_sync_at) - 30 * 86400000).toISOString() : null;
  if (!connection.sync_observed_at) await update({ sync_observed_at: observed, sync_since: since });

  if (canReadStats && !connection.sync_cursor) {
    const profile = await api.profile(token, connection.scopes);
    if (profile.open_id !== connection.platform_account_id) throw new SocialError("TikTok returned a different account.", 409);
    checked(await db.from("account_snapshots").upsert({
      ...base, observed_at: observed, source: "TikTok Display API", followers: profile.follower_count ?? null,
      following: profile.following_count ?? null, total_likes: profile.likes_count ?? null, published_count: profile.video_count ?? null,
    }, { onConflict: "account_id,observed_at,source" }));
  }

  let cursor = connection.sync_cursor ?? undefined;
  let count = 0;
  let more = false;
  // Checkpoint short batches so a later call can resume without a long-lived worker.
  for (let page = 0; canList && page < 2; page++) {
    const result = await api.posts(token, cursor);
    const videos = [...new Map((result.videos ?? []).map(video => [video.id, video])).values()];
    const cutoff = since ? +new Date(since) / 1000 : 0;
    const records = videos.filter(video => video.create_time >= cutoff).map(video => ({
      ...base, platform_content_id: video.id, title: (video.title?.trim() || video.video_description?.trim() || "TikTok video").slice(0, 200),
      format: "short_video", status: "published", published_at: new Date(video.create_time * 1000).toISOString(),
      caption: video.video_description ?? null, cover_url: video.cover_image_url ?? null,
      duration_seconds: video.duration ?? null, post_url: video.share_url ?? null,
      views: video.view_count ?? null, likes: video.like_count ?? null, comments: video.comment_count ?? null,
      shares: video.share_count ?? null, metrics_observed_at: observed, metrics_source: "TikTok Display API",
    }));
    if (records.length) {
      const posts = checked(await db.from("marketing_posts").upsert(records, { onConflict: "account_id,platform_content_id", defaultToNull: false })
        .select("id,views,likes,comments,shares"));
      checked(await db.from("post_metric_snapshots").upsert((posts ?? []).map(({ id, ...metrics }) => ({
        ...base, post_id: id, observed_at: observed, ...metrics,
      })), { onConflict: "post_id,observed_at" }));
    }
    count += records.length;
    more = result.has_more && !videos.some(video => video.create_time < cutoff);
    if (more && (!Number.isSafeInteger(result.cursor) || result.cursor === cursor)) {
      throw new SocialError("TikTok returned an invalid pagination cursor.", 502);
    }
    cursor = result.cursor;
    if (!more) break;
    await update({ sync_cursor: cursor, sync_observed_at: observed });
  }
  await update(more ? { last_error: null } : {
    sync_cursor: null, sync_observed_at: null, sync_since: null, last_sync_at: new Date().toISOString(), last_error: null,
  });
  return { count, more };
}
