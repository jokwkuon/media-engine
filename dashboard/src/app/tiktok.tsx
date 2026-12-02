"use client";

import { useEffect, useState, type FormEvent } from "react";
import { api, type Account, type Brand, type Snapshot } from "../lib/workspace-client";

type Connection = {
  account_id: string;
  brand_id: string;
  username: string | null;
  display_name: string | null;
  avatar_url: string | null;
  scopes: string[];
  status: string;
  environment: string;
  last_sync_at: string | null;
  last_error: string | null;
};

const connectionFields = "account_id,brand_id,username,display_name,avatar_url,scopes,status,environment,last_sync_at,last_error";

async function command<T>(token: string, payload: object | FormData): Promise<T> {
  const form = payload instanceof FormData;
  const response = await fetch("/api/social/tiktok", {
    method: "POST",
    headers: { Authorization: "Bearer " + token, ...(form ? {} : { "Content-Type": "application/json" }) },
    body: form ? payload : JSON.stringify(payload),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "TikTok request failed.");
  return result;
}
function brandLabel(brand: Brand) {
  const workspace = brand.name.toLowerCase().replace(/[^a-z0-9]/g, "") === "fitwithjim" ? "FitWithJim" : "Media Network";
  return workspace === brand.name ? workspace : workspace + " · " + brand.name;
}

const oauthMessages: Record<string, string> = {
  connected: "TikTok account connected.",
  declined: "TikTok authorization was declined or cancelled.",
  "invalid-state": "The TikTok connection request expired. Start again from this dashboard.",
  "missing-basic": "Authorize basic profile access to connect a TikTok account.",
  failed: "Could not connect. Check that you authorized the intended TikTok account and that the server and database are configured.",
};

export function TikTokAccounts({ token, brands, accounts, snapshots, refresh }: {
  token: string; brands: Brand[]; accounts: Account[]; snapshots: Snapshot[]; refresh: () => Promise<void>;
}) {
  const [connections, setConnections] = useState<Connection[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [brandId, setBrandId] = useState("");
  useEffect(() => {
    let active = true;
    api("/rest/v1/social_connections?platform=eq.tiktok&select=" + connectionFields, token).then(rows => {
      if (active) setConnections(rows);
    }).catch(() => { if (active) setMessage("TikTok connection data is unavailable. Check that the database migration has been applied."); });
    return () => { active = false; };
  }, [token]);

  const selectedBrand = brands.find(brand => brand.id === brandId)?.id ?? brands[0]?.id ?? "";
  const visible = connections.filter(connection => brands.some(brand => brand.id === connection.brand_id));
  async function work(action: string, accountId?: string, destination = selectedBrand) {
    setBusy(true);
    setMessage("");
    try {
      if (action === "connect") {
        const result = await command<{ url: string }>(token, { action, accountId, brandId: destination });
        window.location.assign(result.url);
        return;
      }
      if (action === "disconnect" && !window.confirm("Disconnect TikTok and remove stored authorization? Imported history will remain.")) return;
      const result = await command<{ count?: number; more?: boolean }>(token, { action, accountId });
      setMessage(action === "sync" ? `${result.count} TikTok records synchronized.${result.more ? " Select Synchronize content again to continue." : ""}` : "TikTok disconnected.");
      await refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "TikTok request failed.");
    } finally {
      setBusy(false);
      try { setConnections(await api("/rest/v1/social_connections?platform=eq.tiktok&select=" + connectionFields, token)); } catch { /* Keep the visible error. */ }
    }
  }

  return <section className="panel tiktok-accounts">
    <h2>TikTok connections</h2>
    <form className="toolbar-actions tiktok-connect-form" onSubmit={event => {
      event.preventDefault();
      void work("connect");
    }}>
      <label>Workspace and brand<select value={selectedBrand} onChange={event => setBrandId(event.target.value)}>
        {brands.map(brand => <option key={brand.id} value={brand.id}>{brandLabel(brand)}</option>)}
      </select></label>
      <button className="primary" disabled={busy || !selectedBrand}>Connect TikTok</button>
    </form>
    {message && <p role="status" className="notice">{message}</p>}
    {visible.map(connection => {
      const account = accounts.find(row => row.id === connection.account_id);
      const brand = brands.find(row => row.id === connection.brand_id)!;
      const stats = snapshots.find(row => row.account_id === connection.account_id && row.source === "TikTok Display API");
      return <article className="brand tiktok-account" key={connection.account_id}>
        <div className="toolbar-actions tiktok-account-heading">
          {/* eslint-disable-next-line @next/next/no-img-element -- Short-lived URLs are issued by TikTok. */}
          {connection.avatar_url?.startsWith("https://") && <img src={connection.avatar_url} alt="" width={40} height={40} referrerPolicy="no-referrer" style={{ borderRadius: "50%" }} />}
          <div><strong>{connection.display_name || "TikTok account"}</strong>
            <small>{connection.username || account?.handle ? "@" + (connection.username || account?.handle) : "Username unavailable"} · {brandLabel(brand)}</small>
          </div>
        </div>
        <p>{connection.environment} · {connection.status.replaceAll("_", " ")} · {connection.last_sync_at ? "Synced " + new Date(connection.last_sync_at).toLocaleString() : "Awaiting first sync"}</p>
        {connection.scopes.includes("user.info.stats") && <p className="muted">
          Followers {stats?.followers?.toLocaleString() ?? "—"} · Following {stats?.following?.toLocaleString() ?? "—"} · Total likes {stats?.total_likes?.toLocaleString() ?? "—"} · Videos {stats?.published_count?.toLocaleString() ?? "—"}
        </p>}
        <p className="muted">{connection.scopes.join(", ") || "No active permissions"}</p>
        {connection.last_error && <p className="notice">{connection.last_error}</p>}
        <div className="toolbar-actions">
          <button disabled={busy} onClick={() => void work("connect", connection.account_id, connection.brand_id)}>Reconnect</button>
          <button disabled={busy || connection.status === "disconnected"} onClick={() => void work("disconnect", connection.account_id)}>Disconnect</button>
          <button disabled={busy || connection.status !== "connected"} onClick={() => void work("sync", connection.account_id)}>Synchronize content</button>
        </div>
      </article>;
    })}
  </section>;
}

export function readTikTokRedirect() {
  const url = new URL(window.location.href);
  const status = url.searchParams.get("tiktok");
  if (!status || !Object.hasOwn(oauthMessages, status)) return null;
  url.searchParams.delete("tiktok");
  window.history.replaceState(window.history.state, "", url);
  return oauthMessages[status];
}

type Options = {
  inbox: boolean; direct: boolean; photo: boolean;
  creator: null | {
    creator_nickname: string; creator_username: string; comment_disabled: boolean; duet_disabled: boolean; stitch_disabled: boolean;
    max_video_post_duration_sec: number;
  };
};
const publicationLabels: Record<string, string> = {
  initializing: "Waiting for TikTok submission",
  processing: "Processing at TikTok",
  inbox: "Open the TikTok inbox to finish. Keep the post private during sandbox testing.",
  published: "TikTok confirmed publication",
  failed: "TikTok reported a failure",
  needs_review: "Delivery could not be confirmed. Check TikTok before trying again.",
  unknown: "TikTok returned an unrecognized status",
};

export function TikTokPublish({ token, post, accountLabel, reload }: {
  token: string; post: { id: string; account_id: string; format: string; status: string; caption?: string | null };
  accountLabel: string; reload: () => Promise<void>;
}) {
  const [job, setJob] = useState<{ status: string; last_error?: string | null } | null>(null);
  const [options, setOptions] = useState<Options | null>(null);
  const [mode, setMode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState("");
  const [photoUrls, setPhotoUrls] = useState("");
  const [commercial, setCommercial] = useState("none");
  const [retry, setRetry] = useState(false);
  const photos = post.format !== "short_video";

  function readJob() {
    return api("/rest/v1/social_publications?select=status,last_error&post_id=eq." + post.id, token);
  }
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  async function work(action: string, event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    setBusy(true);
    setError("");
    try {
      const payload = { action, accountId: post.account_id, postId: post.id };
      if (action === "options") {
        const rows = await readJob();
        if (rows.length && (rows[0].status !== "failed" || !retry)) setJob(rows[0]);
        else {
          setOptions(await command<Options>(token, payload));
          setJob(null);
        }
      } else {
        const body = event ? new FormData(event.currentTarget) : null;
        if (body) Object.entries(payload).forEach(([key, value]) => body.set(key, value));
        setJob(await command<{ status: string }>(token, body ?? payload));
        await reload();
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "TikTok operation failed.");
      try { const rows = await readJob(); if (rows.length) setJob(rows[0]); } catch { /* Keep the visible error. */ }
    } finally { setBusy(false); }
  }

  return <section className="panel tiktok-delivery">
    <h3>TikTok delivery</h3>
    <p>{accountLabel}</p>
    {!options && !job && <button disabled={busy} onClick={() => void work("options")}>Review TikTok delivery</button>}
    {error && <p className="notice" role="alert">{error}</p>}
    {job && <>
      <p role="status">{publicationLabels[job.status] ?? "Status unavailable"}</p>
      {job.last_error && <p className="notice">{job.last_error}</p>}
      {job.status === "failed" && <button disabled={busy} onClick={() => {
        setRetry(true);
        setJob(null);
        setOptions(null);
        setMode("");
      }}>Review retry</button>}
      <button disabled={busy || ["published", "failed"].includes(job.status)} onClick={() => void work("status")}>Check TikTok status</button>
    </>}
    {options && !job && (post.status === "draft" || post.status === "scheduled") && <>
      {photos && !options.photo ? <p>Export your images from Slideshows for manual posting. API delivery requires a verified HTTPS media prefix.</p>
        : !(options.inbox || options.direct) ? <p>No sandbox publishing permission is available. Use manual posting.</p>
        : <form onSubmit={event => void work("publish", event)} onChange={event => {
          const consent = event.currentTarget.elements.namedItem("consent");
          if (consent instanceof HTMLInputElement && event.nativeEvent.target !== consent) consent.checked = false;
        }}>
          {retry && <input type="hidden" name="retry" value="yes" />}
          <label>Delivery method<select name="mode" required value={mode} onChange={event => setMode(event.target.value)}>
            <option value="">Select a method</option>
            {options.inbox && <option value="inbox">Send to TikTok inbox</option>}
            {options.direct && <option value="direct">Private Direct Post</option>}
          </select></label>
          {photos ? <>
            <label>Ordered JPEG or WebP URLs, one per line<textarea name="photos" required maxLength={15000} value={photoUrls} onChange={event => setPhotoUrls(event.target.value)} /></label>
            {photoUrls.split(/\r?\n/).filter(url => url.trim().startsWith("https://")).slice(0, 35).map((url, index) =>
              // eslint-disable-next-line @next/next/no-img-element -- URLs are entered by the operator for preview.
              <img key={index} src={url.trim()} alt={`Slide ${index + 1}`} width={80} referrerPolicy="no-referrer" />)}
            <label>Cover image number<input name="cover" type="number" min={1} max={35} defaultValue={1} required /></label>
          </> : <>
            <label>Rendered MP4 up to 32 MiB<input name="video" type="file" accept=".mp4,video/mp4" required onChange={event => {
              const file = event.target.files?.[0];
              setPreview(file ? URL.createObjectURL(file) : "");
            }} /></label>
            {preview && <video controls src={preview} style={{ width: "100%", maxHeight: 380 }} />}
          </>}
          <label>Caption and hashtags<textarea name="caption" maxLength={2200} defaultValue={post.caption ?? ""} /></label>
          {mode === "inbox" && <p>Finish the post in TikTok. Set visibility to Only me for sandbox testing and review the disclosures. For video, copy the caption into TikTok.</p>}
          {mode === "direct" && options.creator && <>
            <p>{options.creator.creator_nickname} · @{options.creator.creator_username}</p>
            {!photos && <p>Maximum video duration {options.creator.max_video_post_duration_sec} seconds</p>}
            <label>Visibility<select name="privacy" required defaultValue=""><option value="">Select visibility</option><option value="SELF_ONLY">Only me</option></select></label>
            <label className="tiktok-check"><input type="checkbox" name="comments" value="yes" disabled={options.creator.comment_disabled} /> Allow comments</label>
            {!photos && <>
              <label className="tiktok-check"><input type="checkbox" name="duet" value="yes" disabled={options.creator.duet_disabled} /> Allow Duet</label>
              <label className="tiktok-check"><input type="checkbox" name="stitch" value="yes" disabled={options.creator.stitch_disabled} /> Allow Stitch</label>
              <label className="tiktok-check"><input type="checkbox" name="ai" value="yes" /> AI-generated video</label>
            </>}
            <label>Commercial disclosure<select name="commercial" value={commercial} onChange={event => setCommercial(event.target.value)}>
              <option value="none">No commercial content</option><option value="own">Promotes my own brand</option>
              <option value="partner">Paid partnership</option>
            </select></label>
            {commercial === "own" && <p>TikTok will label the post as promotional content.</p>}
            {commercial === "partner" && <p>Private Direct Post is unavailable for paid partnerships. Use manual posting.</p>}
            <p>By posting, you agree to TikTok’s <a href="https://www.tiktok.com/legal/page/global/music-usage-confirmation/en" target="_blank" rel="noreferrer">Music Usage Confirmation</a>{commercial === "own" && <> and <a href="https://www.tiktok.com/legal/page/global/bc-policy/en" target="_blank" rel="noreferrer">Branded Content Policy</a></>}.</p>
          </>}
          <label className="tiktok-check"><input type="checkbox" name="consent" value="yes" required /> I reviewed the media, account and settings and approve this TikTok submission.</label>
          <button className="primary" disabled={busy || !mode || (mode === "direct" && commercial === "partner")}>{mode === "direct" ? "Approve private post" : "Approve inbox upload"}</button>
        </form>}
    </>}
  </section>;
}
