"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type FormEvent } from "react";

const entities: Record<string, string> = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">" };
function displayText(value: string) {
  return value.replace(/&(amp|quot|apos|lt|gt|#(?:x[0-9a-f]+|[0-9]+));/gi, (original, entity: string) => {
    if (entity[0] !== "#") return entities[entity.toLowerCase()] ?? original;
    const hex = entity[1]?.toLowerCase() === "x";
    const codePoint = Number.parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10);
    return codePoint > 0 && codePoint <= 0x10ffff ? String.fromCodePoint(codePoint) : original;
  });
}

type Video = {
  id: string; title: string; channelTitle: string; description: string;
  publishedAt: string; url: string; thumbnail: string | null;
};

export function YouTubeResearch({ token }: { token: string }) {
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<{ videos: Video[]; checkedAt: string }>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current) return;
    const request = new AbortController();
    pending.current = request;
    setBusy(true);
    setError("");
    setResult(undefined);
    try {
      const response = await fetch("/api/discover/youtube", {
        method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
        body: JSON.stringify({ query }), signal: request.signal,
      });
      const data = await response.json();
      if (!response.ok) throw Error(data.error);
      if (!request.signal.aborted) setResult(data);
    } catch (failure) {
      if (!request.signal.aborted) setError(failure instanceof Error ? failure.message : "Search failed.");
    } finally {
      pending.current = null;
      if (!request.signal.aborted) setBusy(false);
    }
  }

  return <section className="panel">
    <h2>Search YouTube</h2>
    <form className="toolbar-actions" onSubmit={search}>
      <label>Research topic<input type="search" minLength={3} maxLength={140} required value={query}
        onChange={event => setQuery(event.target.value)} disabled={busy} /></label>
      <button className="primary" disabled={busy}>{busy ? "Searching…" : "Search public videos"}</button>
    </form>
    {error && <p role="alert">{error}</p>}
    {result && <>
      <p role="status">{result.videos.length ? result.videos.length + " public YouTube results" : "YouTube returned no matching videos."}
        {" · Checked " + new Date(result.checkedAt).toLocaleString()}</p>
      <div className="asset-grid">{result.videos.map(video => <article key={video.id}>
        {video.thumbnail && <Image src={video.thumbnail} alt="" width={320} height={180} unoptimized loading="lazy" referrerPolicy="no-referrer"
          style={{ display: "block", width: "100%", height: "auto", borderRadius: 8 }} />}
        <h3>{displayText(video.title)}</h3>
        <p>{displayText(video.channelTitle)} · {new Date(video.publishedAt).toLocaleDateString()}</p>
        {video.description && <details><summary>Description</summary><p style={{ overflowWrap: "anywhere" }}>{displayText(video.description)}</p></details>}
        <a href={video.url} target="_blank" rel="noreferrer">Open on YouTube</a>
      </article>)}</div>
    </>}
  </section>;
}
