"use client";

import { useEffect, useState, type FormEvent } from "react";

export type ReadRows = (table: string, query: URLSearchParams) => Promise<unknown>;
export const words = (value: string) => value.replaceAll("_", " ");

type ArtifactReview = { id: string; decision: string; notes: string; created_at: string };

export function ExactArtifactReview({ token, artifact, reviewable, read }: {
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
