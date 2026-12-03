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
  ready: "Technical checks passed", failed: "Render failed. See the local worker log."
};

export function ProductionReview({ token, post, approved }: { token: string; post: string; approved: boolean }) {
  const [state, setState] = useState<ProductionState | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [video, setVideo] = useState("");
  const [poster, setPoster] = useState("");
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
    {video && !state?.reviewed && <button disabled={busy || !approved} onClick={() => void mutate("PATCH")}>Mark preview reviewed</button>}
  </section>;
}
