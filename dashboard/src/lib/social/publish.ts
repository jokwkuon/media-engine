import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { maxPhotoBytes, maxVideoBytes, publishingStatus, sandboxPostingAllowed, verifiedPhotoUrl } from "./media-rules";
import { checked, requireScope, type Connection, type SocialDb, type TikTokClient } from "./store";
import { SocialError } from "./tiktok";

async function probe(bytes: Buffer, filename: string) {
  const directory = await mkdtemp(join(tmpdir(), "media-engine-tiktok-"));
  try {
    const path = join(directory, filename);
    await writeFile(path, bytes, { mode: 0o600 });
    const { stdout } = await promisify(execFile)(process.env.MEDIA_FFPROBE || "ffprobe",
      ["-v", "error", "-protocol_whitelist", "file", "-show_format", "-show_streams", "-of", "json", path],
      { timeout: 8000, maxBuffer: 1024 * 1024 });
    return JSON.parse(stdout);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") throw new SocialError("Install ffprobe or set MEDIA_FFPROBE on the dashboard server.", 503);
    throw new SocialError("The media file could not be validated.", 422);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

async function videoBytes(file: FormDataEntryValue | null, maximum: number) {
  if (!(file instanceof File) || !file.name.toLowerCase().endsWith(".mp4") || !file.size || file.size > maxVideoBytes) {
    throw new SocialError("Select an MP4 file up to 32 MiB.");
  }
  const bytes = Buffer.from(await file.arrayBuffer());
  if (bytes.subarray(4, 8).toString() !== "ftyp") throw new SocialError("Select a valid MP4 container.");
  const metadata = await probe(bytes, "video.mp4");
  const stream = metadata.streams?.find((entry: { codec_type: string }) => entry.codec_type === "video");
  const [num, den] = String(stream?.avg_frame_rate).split("/").map(Number);
  const fps = num / den;
  const duration = Number(metadata.format?.duration);
  if (!stream || !["h264", "hevc"].includes(stream.codec_name) || !(fps >= 23 && fps <= 60) ||
      ![stream.width, stream.height].every(x => x >= 360 && x <= 4096) || !(duration > 0 && duration <= maximum)) {
    throw new SocialError(`Use H.264 or H.265 MP4, 23–60 fps, 360–4096 pixels per side and at most ${maximum} seconds.`);
  }
  return bytes;
}

async function photoAsset(url: string) {
  let response: Response;
  try { response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(3000), cache: "no-store" }); }
  catch { throw new SocialError("A photo is unavailable at its verified URL.", 422); }
  const mime = response.headers.get("content-type")?.split(";")[0];
  if (!response.ok || !response.body || !["image/jpeg", "image/webp"].includes(mime ?? "")) throw new SocialError("Serve each photo publicly as JPEG or WebP.");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const next = await reader.read();
      if (next.done) break;
      total += next.value.byteLength;
      if (total > maxPhotoBytes) throw new SocialError("Each photo must be at most 20 MiB.");
      chunks.push(next.value);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  const bytes = Buffer.concat(chunks);
  const jpeg = mime === "image/jpeg";
  if (bytes.length < 12 || (jpeg ? bytes.readUIntBE(0, 3) !== 0xffd8ff :
    bytes.subarray(0, 4).toString() !== "RIFF" || bytes.subarray(8, 12).toString() !== "WEBP")) {
    throw new SocialError("Photo bytes do not match the declared image type.");
  }
  const data = await probe(bytes, jpeg ? "photo.jpg" : "photo.webp");
  const image = data.streams?.[0];
  if (!image || image.codec_name !== (jpeg ? "mjpeg" : "webp") ||
      !(Math.min(image.width, image.height) > 0 && Math.min(image.width, image.height) <= 1080 &&
        Math.max(image.width, image.height) <= 1920)) throw new SocialError("Use JPEG or WebP photos up to 1080p.");
  return createHash("sha256").update(bytes).digest("hex");
}

export async function publishingOptions(api: TikTokClient, token: string, connection: Connection) {
  const direct = sandboxPostingAllowed(connection.environment, connection.scopes, "direct");
  const creator = direct ? await api.creator(token) : null;
  return {
    inbox: sandboxPostingAllowed(connection.environment, connection.scopes, "inbox"),
    direct: creator?.privacy_level_options.includes("SELF_ONLY") ?? false,
    creator,
    photo: Boolean(process.env.TIKTOK_MEDIA_BASE_URL),
  };
}

export async function publish(db: SocialDb, api: TikTokClient, connection: Connection, token: string, postId: string, form: FormData) {
  if (connection.environment !== "sandbox") throw new SocialError("TikTok API publishing is limited to the sandbox.", 403);
  const direct = form.get("mode") === "direct";
  if (!direct && form.get("mode") !== "inbox") throw new SocialError("Select a TikTok publishing mode.");
  requireScope(connection, direct ? "video.publish" : "video.upload");
  if (form.get("consent") !== "yes") throw new SocialError("Explicit approval is required.");
  const caption = form.get("caption");
  if (typeof caption !== "string" || caption.length > 2200) throw new SocialError("Limit the caption to 2,200 characters.");
  const owner = connection.owner_id;
  const account = connection.account_id;
  const post = checked(await db.from("marketing_posts").select("id,format,status")
    .eq("id", postId).eq("owner_id", owner).eq("account_id", account).maybeSingle());
  if (!post || !["draft", "scheduled"].includes(post.status)) throw new SocialError("Select a calendar draft for this TikTok account.", 409);
  const photos = post.format === "carousel" || post.format === "image";
  if (!photos && post.format !== "short_video") throw new SocialError("Select a video or photo calendar record.");
  const previous = checked(await db.from("social_publications").select("status,publish_id,previous_publish_ids").eq("post_id", postId).maybeSingle());
  if (previous && (previous.status !== "failed" || form.get("retry") !== "yes")) throw new SocialError("This record already has a TikTok submission. Check its status.", 409);

  const creator = direct ? await api.creator(token) : null;
  const commercial = form.get("commercial");
  if (direct && (!creator?.privacy_level_options.includes("SELF_ONLY") ||
      form.get("privacy") !== "SELF_ONLY" || !["none", "own"].includes(String(commercial)))) {
    throw new SocialError("Private Direct Post requires explicit private visibility and a compatible disclosure.", 403);
  }
  const settings = {
    privacy_level: "SELF_ONLY",
    disable_comment: creator?.comment_disabled || form.get("comments") !== "yes",
    disable_duet: creator?.duet_disabled || form.get("duet") !== "yes",
    disable_stitch: creator?.stitch_disabled || form.get("stitch") !== "yes",
    brand_organic_toggle: commercial === "own",
    brand_content_toggle: false,
  };
  let source: object;
  let postInfo: object;
  let data: Buffer | undefined;
  let fingerprint: string;
  if (photos) {
    const prefix = process.env.TIKTOK_MEDIA_BASE_URL;
    if (!prefix) throw new SocialError("Configure a TikTok-verified photo URL prefix or export the slideshow for manual posting.", 503);
    const urls = String(form.get("photos") ?? "").trim().split(/\r?\n/).map(value => verifiedPhotoUrl(value.trim(), prefix));
    const cover = Number(form.get("cover")) - 1;
    if (urls.length < 1 || urls.length > 35 || urls.some(url => !url) || !Number.isInteger(cover) || cover < 0 || cover >= urls.length) {
      throw new SocialError("Provide 1–35 verified photo URLs in order and select a valid cover number.");
    }
    const hashes: string[] = [];
    const deadline = Date.now() + 30000;
    for (const url of urls) {
      if (Date.now() > deadline) throw new SocialError("Photo validation timed out. Check your media host.", 422);
      hashes.push(await photoAsset(url!));
    }
    fingerprint = createHash("sha256").update(hashes.join(":")).digest("hex");
    source = { source: "PULL_FROM_URL", photo_images: urls, photo_cover_index: cover };
    postInfo = direct ? {
      description: caption, auto_add_music: false, privacy_level: settings.privacy_level,
      disable_comment: settings.disable_comment, brand_organic_toggle: settings.brand_organic_toggle, brand_content_toggle: false,
    } : { description: caption };
  } else {
    if (direct && (!creator?.max_video_post_duration_sec || creator.max_video_post_duration_sec < 1)) {
      throw new SocialError("TikTok did not return the creator’s video duration limit.", 502);
    }
    data = await videoBytes(form.get("video"), creator?.max_video_post_duration_sec ?? 600);
    fingerprint = createHash("sha256").update(data).digest("hex");
    source = { source: "FILE_UPLOAD", video_size: data.length, chunk_size: data.length, total_chunk_count: 1 };
    postInfo = { ...settings, title: caption, is_aigc: form.get("ai") === "yes" };
  }
  const reservation = { mode: direct ? "direct" : "inbox", fingerprint, caption, approval_settings: postInfo };
  const reserved = previous
    ? await db.from("social_publications").update({
      ...reservation, status: "initializing", last_error: null, publish_id: null,
      approved_at: new Date().toISOString(), updated_at: new Date().toISOString(),
      previous_publish_ids: [...previous.previous_publish_ids, previous.publish_id].filter(Boolean),
    }).eq("post_id", postId).eq("status", "failed").select("post_id").maybeSingle()
    : await db.from("social_publications").insert({ ...reservation, post_id: postId, owner_id: owner, account_id: account }).select("post_id").single();
  if (reserved.error?.code === "23505") throw new SocialError("This media already has a submission for this TikTok account.", 409);
  if (!checked(reserved)) throw new SocialError("This submission was already claimed. Check its status.", 409);
  const update = async (fields: object) => checked(await db.from("social_publications").update({ ...fields, updated_at: new Date().toISOString() }).eq("post_id", postId));
  let initializedRemotely = false;
  try {
    const initialized = photos ? await api.initializePhotos(token, direct, source, postInfo)
      : await api.initializeVideo(token, direct, source, postInfo);
    initializedRemotely = true;
    if (!initialized.publish_id) throw new SocialError("TikTok did not return a submission ID.", 502);
    await update({ publish_id: initialized.publish_id, status: "processing" });
    if (data) {
      const upload = new URL("upload_url" in initialized ? String(initialized.upload_url) : "");
      if (upload.protocol !== "https:" || upload.username || upload.password ||
          !upload.hostname.endsWith(".tiktokapis.com")) throw new SocialError("TikTok returned an unexpected upload host.", 502);
      const response = await fetch(upload, {
        method: "PUT", redirect: "error", signal: AbortSignal.timeout(20000),
        headers: { "Content-Type": "video/mp4", "Content-Length": String(data.length), "Content-Range": `bytes 0-${data.length - 1}/${data.length}` },
        body: new Uint8Array(data),
      });
      if (!response.ok) throw new SocialError("TikTok video transfer failed. Check the submission status.", 502);
    }
  } catch (error) {
    const rejected = error instanceof SocialError && [
      "rate_limit_exceeded", "access_token_invalid", "scope_not_authorized", "url_ownership_unverified",
      "privacy_level_option_mismatch", "unaudited_client_can_only_post_to_private_accounts",
      "spam_risk_too_many_pending_share", "spam_risk_too_many_posts",
    ].includes(error.code);
    if (!initializedRemotely && rejected) {
      if (previous) await update({ status: "failed", publish_id: previous.publish_id, previous_publish_ids: previous.previous_publish_ids, last_error: error.message });
      else checked(await db.from("social_publications").delete().eq("post_id", postId).is("publish_id", null));
      throw error;
    }
    await update({ status: "needs_review", last_error: error instanceof SocialError ? error.message : "TikTok delivery could not be confirmed." });
    if (error instanceof SocialError) throw error;
    throw new SocialError("TikTok delivery could not be confirmed. Check the submission status.", 502);
  }
  return { status: "processing" };
}

export async function checkPublication(db: SocialDb, api: TikTokClient, connection: Connection, token: string, postId: string) {
  const job = checked(await db.from("social_publications").select("publish_id,status,caption,updated_at")
    .eq("post_id", postId).eq("owner_id", connection.owner_id).eq("account_id", connection.account_id).maybeSingle());
  if (!job) throw new SocialError("TikTok submission was not found.", 404);
  if (!job.publish_id) return { status: job.status };
  if (Date.now() - +new Date(job.updated_at) < 5000) throw new SocialError("Wait five seconds before checking again.", 429);
  const result = await api.status(token, job.publish_id);
  const status = publishingStatus(result.status);
  const explanations: Record<string, string> = {
    picture_size_check_failed: "TikTok rejected the photo dimensions.",
    video_pull_failed: "TikTok could not retrieve the video.",
    photo_pull_failed: "TikTok could not retrieve a photo.",
    auth_removed: "The creator revoked TikTok authorization.",
  };
  if (status === "published") {
    const videoId = (result.publicaly_available_post_id ?? result.publicly_available_post_id)?.[0];
    const record = checked(await db.from("marketing_posts").select("published_at").eq("id", postId).single());
    checked(await db.from("marketing_posts").update({
      status: "published", published_at: record?.published_at ?? new Date().toISOString(), caption: job.caption,
    }).eq("id", postId).eq("account_id", connection.account_id));
    if ((typeof videoId === "string" && /^\d+$/.test(videoId)) || (typeof videoId === "number" && Number.isSafeInteger(videoId))) {
      const linked = await db.from("marketing_posts").update({ platform_content_id: String(videoId) }).eq("id", postId).eq("account_id", connection.account_id);
      if (linked.error?.code !== "23505") checked(linked);
    }
  }
  checked(await db.from("social_publications").update({
    status, updated_at: new Date().toISOString(), last_error: status === "failed"
      ? Object.hasOwn(explanations, result.fail_reason ?? "") ? explanations[result.fail_reason!] : "TikTok reported a publishing failure. Review the creator account before retrying."
      : null,
  }).eq("post_id", postId));
  return { status };
}
