"use client";

import { useEffect, useState, type FormEvent } from "react";

type ProductionState = {
  stage: "idle" | "queued" | "validating" | "rendering" | "assembling" | "ready" | "failed";
  completed?: number;
  total?: number;
  reviewed?: boolean;
};

const labels: Record<ProductionState["stage"], string> = {
  idle: "Ready to queue", queued: "Waiting for the local worker", validating: "Validating scene and assets",
  rendering: "Rendering shots", assembling: "Assembling and checking export",
  ready: "Technical checks passed", failed: "Render failed. Open Production Inspector for details."
};

type TimelineEvent = {
  id: string;
  timestamp: string;
  type: string;
  severity: string;
  details: Record<string, unknown>;
};

export function ProductionReview({ token, post, approved }: { token: string; post: string; approved: boolean }) {
  const [state, setState] = useState<ProductionState | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [video, setVideo] = useState("");
  const [poster, setPoster] = useState("");
  const [history, setHistory] = useState<{ events: TimelineEvent[]; nextCursor: string | null } | null>(null);
  const [historyBusy, setHistoryBusy] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const endpoint = "/api/production?post=" + encodeURIComponent(post);
  const authorization = "Bearer " + token;

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const response = await fetch(endpoint, { headers: { Authorization: authorization }, signal: controller.signal });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error);
        setState(result);
      } catch (error) {
        if (!controller.signal.aborted) setError(error instanceof Error ? error.message : "Could not load production status.");
      }
      if (!controller.signal.aborted) timer = setTimeout(poll, 3000);
    };
    void poll();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [endpoint, authorization]);

  const ready = state?.stage === "ready";
  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    const urls: string[] = [];
    const load = async (media: string, update: (url: string) => void) => {
      const response = await fetch(endpoint + "&media=" + media, {
        headers: { Authorization: authorization }, signal: controller.signal
      });
      if (!response.ok) throw new Error("Could not load the rendered preview.");
      const blob = await response.blob();
      if (controller.signal.aborted) return;
      const url = URL.createObjectURL(blob);
      urls.push(url);
      update(url);
    };
    void Promise.all([load("video", setVideo), load("poster", setPoster)]).catch(error => {
      if (!controller.signal.aborted) setError(error.message);
    });
    return () => {
      controller.abort();
      urls.forEach(url => URL.revokeObjectURL(url));
    };
  }, [endpoint, authorization, ready]);

  async function mutate(method: "POST" | "PATCH", body?: File) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(endpoint, { method, headers: { Authorization: authorization }, body });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      setState(method === "POST" ? { stage: "queued" } : { stage: "ready", reviewed: true });
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not update production.");
    } finally {
      setBusy(false);
    }
  }

  async function loadHistory(cursor?: string) {
    setHistoryBusy(true);
    setHistoryError("");
    try {
      const query = cursor ? "&cursor=" + encodeURIComponent(cursor) : "";
      const response = await fetch(endpoint + "&view=events" + query, { headers: { Authorization: authorization } });
      if (!response.ok) throw new Error("Could not load production history.");
      const page: { events: TimelineEvent[]; nextCursor: string | null } = await response.json();
      setHistory(current => ({ ...page, events: cursor ? [...(current?.events ?? []), ...page.events] : page.events }));
    } catch (error) {
      setHistoryError(error instanceof Error ? error.message : "Could not load production history.");
    } finally {
      setHistoryBusy(false);
    }
  }

  async function downloadHistory() {
    setHistoryError("");
    try {
      const response = await fetch(endpoint + "&view=jsonl", { headers: { Authorization: authorization } });
      if (!response.ok) throw new Error("Could not download production history.");
      const href = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = href;
      link.download = "production-events.jsonl";
      link.click();
      setTimeout(() => URL.revokeObjectURL(href), 1000);
    } catch {
      setHistoryError("Could not download production history.");
    }
  }

  function queue(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const manifest = new FormData(event.currentTarget).get("manifest");
    if (manifest instanceof File && manifest.size) void mutate("POST", manifest);
  }

  return <section className="panel production-review">
    <h3>Production review</h3>
    {error && <p role="alert">{error}</p>}
    {state && <p role="status">{labels[state.stage]}{state.total ? ` · ${state.completed} / ${state.total} shots` : ""}</p>}
    {state?.stage === "idle" && approved && <form onSubmit={queue}>
      <label>Reviewed V2.2 scene manifest<input name="manifest" type="file" accept=".json,application/json" required /></label>
      <button className="primary" disabled={busy}>Queue local render</button>
    </form>}
    {state?.total && !ready ? <progress aria-label="Shots completed" value={state.completed ?? 0} max={state.total} /> : null}
    {video && <video controls preload="metadata" src={video} poster={poster || undefined} />}
    {video && state?.reviewed && <p>Reviewed for this calendar draft</p>}
    {state && state.stage !== "idle" && <details onToggle={event => {
      if (event.currentTarget.open) void loadHistory();
    }}>
      <summary>Production Inspector</summary>
      <button disabled={historyBusy} onClick={() => void loadHistory()}>Refresh timeline</button>
      <button onClick={() => void downloadHistory()}>Download JSONL</button>
      {historyError && <p role="alert">{historyError}</p>}
      {historyBusy && <p role="status">Loading production history</p>}
      {history?.events.length === 0 && <p>No production events recorded.</p>}
      <ol>{history?.events.map(event => <li key={event.id}><details>
        <summary><time dateTime={event.timestamp}>{new Date(event.timestamp).toLocaleTimeString()}</time>
          {" · " + event.type.replaceAll("_", " ")}
          {event.details.shot ? " · Shot " + String(event.details.shot) : ""}
          {event.severity === "error" ? " · Error" : ""}
        </summary>
        <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{JSON.stringify(event.details, null, 2)}</pre>
      </details></li>)}</ol>
      {history?.nextCursor && <button disabled={historyBusy}
        onClick={() => void loadHistory(history.nextCursor ?? undefined)}>Load more</button>}
    </details>}
    {video && !state?.reviewed && <button disabled={busy || !approved} onClick={() => void mutate("PATCH")}>Mark preview reviewed</button>}
  </section>;
}

type DurableRun = {
  id: string;
  revision_id: string;
  stage: string;
  status: string;
  progress: number;
  generation: number;
  failure_code: string | null;
  created_at: string;
  export_artifact_id: string | null;
};
type DurableEvent = {
  event_id: string;
  sequence: number;
  operation: string;
  stage: string;
  generation: number;
  recorded_at: string;
};
type ReadRows = (table: string, query: URLSearchParams) => Promise<unknown>;
const eventPageSize = 25;
const words = (value: string) => value.replaceAll("_", " ");

export function DurableProductionHistory({ token, content, revision, current, read }: {
  token: string; content: string; revision: string; current: boolean; read: ReadRows;
}) {
  const [open, setOpen] = useState(false);
  const [runs, setRuns] = useState<DurableRun[]>();
  const [selection, setSelection] = useState("");
  const [error, setError] = useState("");
  const run = runs?.find(item => item.id === selection) ?? runs?.[0];

  useEffect(() => {
    if (!open) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const rows = await read("production_jobs", new URLSearchParams({
          content_id: "eq." + content, revision_id: "not.is.null", limit: "25", order: "created_at.desc,id.desc",
          select: "id,revision_id,stage,status,progress,generation,failure_code,created_at,export_artifact_id",
        })) as DurableRun[];
        if (active) { setRuns(rows); setError(""); }
      } catch {
        if (active) setError("Durable production history is unavailable.");
      } finally {
        if (active) timer = setTimeout(refresh, 5000);
      }
    }
    void refresh();
    return () => { active = false; clearTimeout(timer); };
  }, [open, content, read]);

  return <details onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>Production Inspector</summary>
    {error && <p role="alert">{error}</p>}
    {runs?.length === 0 && <p>No durable production runs for this content.</p>}
    {open && run && <>
      <label>Production run<select value={run.id} onChange={event => setSelection(event.target.value)}>
        {runs?.map(item => <option key={item.id} value={item.id}>
          {new Date(item.created_at).toLocaleString()} · {words(item.status)}
          {item.revision_id !== revision ? " · Earlier revision" : ""}
        </option>)}
      </select></label>
      <p>{words(run.stage)} · {run.progress}%{run.generation > 0 && ` · Attempt ${run.generation}`}</p>
      {run.failure_code && <p role="alert">{words(run.failure_code)}</p>}
      <DurableRunTimeline key={run.id} run={run} read={read} />
      {run.export_artifact_id && <ExactArtifactReview key={run.export_artifact_id}
        token={token} artifact={run.export_artifact_id} read={read} reviewable={current && run.revision_id === revision} />}
    </>}
  </details>;
}

function DurableRunTimeline({ run, read }: { run: DurableRun; read: ReadRows }) {
  const [events, setEvents] = useState<DurableEvent[]>([]);
  const [older, setOlder] = useState<DurableEvent[]>([]);
  const [hasOlder, setHasOlder] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const rows = await read("production_events", new URLSearchParams({
          job_id: "eq." + run.id, order: "sequence.desc", limit: String(eventPageSize),
          select: "event_id,sequence,operation,stage,generation,recorded_at",
        })) as DurableEvent[];
        if (active) {
          setEvents(prior => {
            const received = new Map(rows.map(row => [row.sequence, row]));
            return [...rows, ...prior.filter(row => !received.has(row.sequence))];
          });
          if (rows.length === eventPageSize) setHasOlder(true);
          setError("");
        }
      } catch {
        if (active) setError("Could not load production events.");
      } finally {
        if (active && ["queued", "running"].includes(run.status)) timer = setTimeout(refresh, 3000);
      }
    }
    void refresh();
    return () => { active = false; clearTimeout(timer); };
  }, [run.id, run.status, read]);

  const timeline = [...new Map([...events, ...older].map(event => [event.sequence, event])).values()]
    .sort((a, b) => b.sequence - a.sequence);

  async function loadOlder() {
    const last = timeline.at(-1);
    if (!last) return;
    try {
      const page = await read("production_events", new URLSearchParams({
        job_id: "eq." + run.id, sequence: "lt." + last.sequence, order: "sequence.desc", limit: String(eventPageSize),
        select: "event_id,sequence,operation,stage,generation,recorded_at",
      })) as DurableEvent[];
      setOlder(prior => [...prior, ...page]);
      setHasOlder(page.length === eventPageSize);
    } catch {
      setError("Could not load earlier production events.");
    }
  }

  return <section aria-label="Production timeline">
    {error && <p role="alert">{error}</p>}
    <ol>{timeline.map(event => <li key={event.event_id}>
      <time dateTime={event.recorded_at}>{new Date(event.recorded_at).toLocaleTimeString()}</time>
      {" · " + words(event.operation) + " · " + words(event.stage)}
    </li>)}</ol>
    {hasOlder && <button onClick={() => void loadOlder()}>Load earlier events</button>}
  </section>;
}

type ArtifactReview = { id: string; decision: string; notes: string; created_at: string };

function ExactArtifactReview({ token, artifact, reviewable, read }: {
  token: string; artifact: string; reviewable: boolean; read: ReadRows;
}) {
  const [preview, setPreview] = useState<{ url: string; sha256: string; type: string }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [reviews, setReviews] = useState<ArtifactReview[]>([]);
  const endpoint = "/api/production/artifact";
  const authorization = "Bearer " + token;

  useEffect(() => {
    const controller = new AbortController();
    let url: string | undefined;
    async function load() {
      const response = await fetch(endpoint + "?id=" + encodeURIComponent(artifact), {
        headers: { Authorization: authorization }, signal: controller.signal,
      });
      const sha256 = response.headers.get("X-Artifact-Sha256");
      if (!response.ok || response.headers.get("X-Artifact-Id") !== artifact || !sha256) {
        throw new Error("Could not load this exact export.");
      }
      const file = await response.blob();
      const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
      const actual = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
      if (actual !== sha256) throw new Error("The artifact bytes failed integrity verification.");
      if (controller.signal.aborted) return;
      url = URL.createObjectURL(file);
      setPreview({ url, sha256, type: file.type });
    }
    void load().catch(failure => {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "Could not load this exact export.");
    });
    return () => { controller.abort(); if (url) URL.revokeObjectURL(url); };
  }, [artifact, authorization]);

  useEffect(() => {
    let active = true;
    void read("production_reviews", new URLSearchParams({
      artifact_id: "eq." + artifact, select: "id,decision,notes,created_at", limit: "30", order: "created_at.desc,id.desc",
    })).then(rows => { if (active) setReviews(rows as ArtifactReview[]); })
      .catch(() => { if (active) setError("Could not load review history."); });
    return () => { active = false; };
  }, [artifact, read, saved]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!preview || !reviewable) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    setSaved(false);
    try {
      const response = await fetch(endpoint, {
        method: "POST", headers: { Authorization: authorization, "Content-Type": "application/json" },
        body: JSON.stringify({ id: artifact, sha256: preview.sha256, decision: form.get("decision"), notes: form.get("notes") }),
      });
      if (!response.ok) {
        const result = await response.json();
        throw new Error(result.error);
      }
      setSaved(true);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not save the review.");
    } finally {
      setBusy(false);
    }
  }

  return <section aria-label="Exact export review">
    {error && <p role="alert">{error}</p>}
    {preview && <>
      {preview.type === "video/mp4"
        ? <video controls preload="metadata" src={preview.url} style={{ display: "block", maxWidth: "100%", maxHeight: "72vh", background: "#000" }} />
        : <a href={preview.url} target="_blank" rel="noreferrer">View export image</a>}
      <details><summary>Artifact identity</summary><p>{artifact}</p><p>SHA-256 {preview.sha256}</p></details>
      {reviewable && <form onSubmit={submit}>
        <label>Creative decision<select name="decision" defaultValue="" required>
          <option value="" disabled>Select a decision</option>
          <option value="approve">Approve</option><option value="reject">Reject</option><option value="revise">Request revision</option>
        </select></label>
        <label>Feedback<textarea name="notes" maxLength={4000} /></label>
        <button className="primary" disabled={busy}>Save creative review</button>
        {saved && <p role="status">Creative review saved.</p>}
      </form>}
      {reviews.length > 0 && <details>
        <summary>Creative review history</summary>
        <ul>{reviews.map(review => <li key={review.id}>
          <time dateTime={review.created_at}>{new Date(review.created_at).toLocaleString()}</time>
          {" · " + words(review.decision)}
          {review.notes && <p>{review.notes}</p>}
        </li>)}</ul>
      </details>}
    </>}
  </section>;
}
