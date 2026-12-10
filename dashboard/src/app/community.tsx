"use client";
import { PlatformIcon } from "./platform-icon";

import { useEffect, useState, type FormEvent } from "react";
import { modes, type CommunityMode, type CommunitySource, type CommunitySuggestion } from "@/lib/community";
import type { Brand } from "@/lib/workspace-client";

type Suggestion = CommunitySuggestion & { sources: CommunitySource[] };

function AuthorReview({ suggestion }: { suggestion: Suggestion }) {
  const [approved, setApproved] = useState(false);
  return <div>
    <label><textarea aria-label="Suggested draft" value={suggestion.draft} readOnly rows={5} /></label>
    <label className="checkbox-row"><input type="checkbox" checked={approved} onChange={event => setApproved(event.target.checked)} />
      I reviewed the conversation, community rules, and wording.</label>
    {approved && <p>Reviewed draft. Open the original discussion to engage manually.</p>}
  </div>;
}

export default function Community({ brands, token }: { brands: Brand[]; token: string }) {
  const [brand, setBrand] = useState(brands[0]?.id || "");
  const [mode, setMode] = useState<CommunityMode>("Conversations");
  const [records, setRecords] = useState<CommunitySource[]>([]);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const endpoint = "/api/community?brand=" + encodeURIComponent(brand);
  const auth = "Bearer " + token;

  useEffect(() => {
    if (!brand) return;
    const controller = new AbortController();
    const fetchSources = async () => {
      try {
        const response = await fetch(endpoint, { headers: { Authorization: auth }, signal: controller.signal });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error);
        setRecords(data.sources);
      } catch (error) {
        if (!controller.signal.aborted) setError(error instanceof Error ? error.message : "Could not load evidence.");
      }
    };
    void fetchSources();
    return () => controller.abort();
  }, [endpoint, auth, brand]);

  async function submit(input: object, form?: HTMLFormElement) {
    setBusy(true);
    setError("");
    setStatus(form ? "Saving excerpt…" : "Analyzing saved excerpts with Ollama…");
    if (!form) setSuggestions([]);
    try {
      const response = await fetch(endpoint, {
        method: "POST", headers: { Authorization: auth, "Content-Type": "application/json" }, body: JSON.stringify(input)
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      if (form) {
        setRecords(result.sources);
        form.reset();
      } else setSuggestions(result.suggestions);
      setStatus(result.reason || "");
    } catch (error) {
      setStatus("");
      setError(error instanceof Error ? error.message : "Request failed.");
    } finally {
      setBusy(false);
    }
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    void submit({ action: "save", ...Object.fromEntries(new FormData(form)) }, form);
  }

  function clearResults() {
    setSuggestions([]);
    setStatus("");
    setError("");
  }

  return <section className="agent-page">
    <div className="toolbar">
      <div className="segmented" aria-label="Community views">
        {modes.map(view => <button key={view} aria-pressed={view === mode} className={view === mode ? "selected" : ""}
          disabled={busy} onClick={() => {setMode(view); clearResults();}}>{view}</button>)}
      </div>
      <label>Brand<select value={brand} disabled={busy} onChange={event => {setBrand(event.target.value); setRecords([]); clearResults();}}>
        {brands.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>
    </div>
    <p className="muted">Analyze saved X and Reddit excerpts. Live external research is disabled.</p>
    <details className="panel">
      <summary>Add source excerpt</summary>
      <form onSubmit={save}>
        <label>Public post or comment URL<input name="url" type="url" maxLength={1000} required /></label>
        <label>Conversation title<input name="title" maxLength={160} required /></label>
        <label>Public author handle (optional)<input name="author" maxLength={100} /></label>
        <label>Relevant quoted excerpt<textarea name="excerpt" maxLength={800} required /></label>
        <button disabled={busy || !brand}>Save evidence</button>
      </form>
    </details>
    {records.length > 0 && <details className="panel">
      <summary>Saved evidence · {records.length}</summary>
      {records.map(source => <article key={source.id}>
        <p><a href={source.source_url} target="_blank" rel="noreferrer">{source.title}</a>
          <PlatformIcon platform={source.platform}/>{" · "}{source.platform}{" · Saved "}{new Date(source.observed_at).toLocaleDateString()}</p>
        <blockquote>{source.description}</blockquote>
      </article>)}
    </details>}
    <button className="primary" disabled={busy || !brand || !records.length}
      onClick={() => void submit({ action: "analyze", mode })}>
      {mode === "Conversations" ? "Draft reply suggestions" : mode === "Communities" ? "Draft discussion ideas" : "Group product feedback"}
    </button>
    {status && <p role="status">{status}</p>}
    {error && <p className="notice" role="alert">{error}</p>}
    {suggestions.map((suggestion, index) => <article className="panel proposal-card" key={mode + index}>
      <h3>{suggestion.title}</h3>
      <p>{suggestion.insight}</p>
      {mode === "Product feedback" && suggestion.category === "pricing" && <blockquote>{suggestion.pricingQuote}</blockquote>}
      <ul>{suggestion.sources.map(source => <li key={source.id}><a href={source.source_url} target="_blank" rel="noreferrer">{source.title}</a></li>)}</ul>
      {mode !== "Product feedback" && <AuthorReview suggestion={suggestion} />}
    </article>)}
  </section>;
}
