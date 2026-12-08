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

