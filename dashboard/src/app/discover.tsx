"use client";
import { YouTubeResearch } from "./youtube-research";
import { PlatformIcon } from "./platform-icon";

import { useState } from "react";
import type { Account, Brand } from "@/lib/workspace-client";
import type { Proposal } from "@/lib/proposal";

type Idea = Omit<Proposal, "accountId" | "plannedDate"> & {
  opportunityId: string;
  rationale: string;
  feasibility: string;
  source: {
    id: string; competitor: string; platform: string; post_url: string; views: number | null;
    caption: string; likes: number | null; saves: number | null; outlier_multiple: number | null;
    outlier_metric: "views" | "likes" | null; observed_at: string; source: string;
  };
};

export default function Discover({ brands, accounts, token, openDraft }: {
  brands: Brand[]; accounts: Account[]; token: string; openDraft: (id: string) => void;
}) {
  const [brandId, setBrandId] = useState(brands[0]?.id || "");
  const [selectedAccount, setSelectedAccount] = useState("");
  const eligible = accounts.filter(account => account.brand_id === brandId);
  const accountId = eligible.some(account => account.id === selectedAccount) ? selectedAccount : eligible[0]?.id;
  const [ideas, setIdeas] = useState<Idea[]>([]);
  const [date, setDate] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const headers = { Authorization: "Bearer " + token, "Content-Type": "application/json" };

  async function find() {
    setBusy(true);
    setError("");
    setIdeas([]);
    setStatus("Checking stored observations and generating original ideas with Ollama…");
    try {
      const response = await fetch("/api/discover", { method: "POST", headers, body: JSON.stringify({ brandId, accountId }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      setIdeas(result.ideas);
      setStatus(result.reason || "");
    } catch (error) {
      setStatus("");
      setError(error instanceof Error ? error.message : "Discovery failed.");
    } finally {
      setBusy(false);
    }
  }

  async function approve(idea: Idea) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/intelligence/approve", {
        method: "POST", headers,
        body: JSON.stringify({
          accountId, plannedDate: date, title: idea.title, format: idea.format,
          hook: idea.hook, outline: idea.outline, cta: idea.cta, metric: idea.metric,
          opportunity: {
            id: idea.opportunityId, sourceId: idea.source.id, observedAt: idea.source.observed_at,
            url: idea.source.post_url, views: idea.source.views, likes: idea.source.likes,
            caption: idea.source.caption, source: idea.source.source, creator: idea.source.competitor,
            rationale: idea.rationale, feasibility: idea.feasibility,
          },
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      openDraft(result.id);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not approve the idea.");
    } finally {
      setBusy(false);
    }
  }

  function reset() {
    setIdeas([]);
    setStatus("");
    setError("");
  }

  return <section className="agent-page">
    <YouTubeResearch token={token}/>
    <div className="panel">
      <div className="creation-fields">
        <label>Brand<select disabled={busy} value={brandId} onChange={event => {setBrandId(event.target.value); reset();}}>
          {brands.map(brand => <option key={brand.id} value={brand.id}>{brand.name}</option>)}
        </select></label>
        <label>Target account<select disabled={busy} value={accountId || ""} onChange={event => {setSelectedAccount(event.target.value); reset();}}>
          {eligible.map(account => <option key={account.id} value={account.id}>{account.platform} · @{account.handle}</option>)}
        </select></label>
      </div>
      <p className="muted">Idea generation uses this brand’s measured observations from any platform. Same-platform evidence is preferred, and each idea keeps its source platform.</p>
      <button className="primary" disabled={busy || !accountId} onClick={() => void find()}>Develop ideas from observations</button>
    </div>
    {status && <p role="status">{status}</p>}
    {error && <p role="alert" className="notice">{error}</p>}
    {!!ideas.length && <label>Calendar draft date<input type="date" value={date} onChange={event => setDate(event.target.value)} /></label>}
    {ideas.map((idea, index) => <article className="panel proposal-card" key={idea.title}>
      <h3>{index + 1}. {idea.title}</h3>
      <p>{idea.hook}</p>
      <p>{idea.outline}</p>
      <p>{idea.rationale}</p>
      <p><strong>Production feasibility</strong> {idea.feasibility}</p>
      <p><a href={idea.source.post_url} target="_blank" rel="noreferrer">{idea.source.competitor} on {idea.source.platform}</a>
        <PlatformIcon platform={idea.source.platform}/>{" · Recorded "}{new Date(idea.source.observed_at).toLocaleDateString()}{" · "}{idea.source.source}
        {idea.source.views === null ? "" : " · " + idea.source.views.toLocaleString() + " views"}
        {idea.source.likes === null ? "" : " · " + idea.source.likes.toLocaleString() + " likes"}
        {idea.source.saves == null ? "" : " · " + idea.source.saves.toLocaleString() + " saves"}
        {idea.source.outlier_multiple != null && idea.source.outlier_metric &&
          ` · Recorded ${idea.source.outlier_multiple}× relative ${idea.source.outlier_metric}`}</p>
      <p className="muted">Passed source and wording checks against the loaded records. Review creative similarity before approving.</p>
      <button disabled={busy || !date} onClick={() => void approve(idea)}>
        {idea.format === "short_video" ? "Approve and open production draft" : "Approve and open calendar draft"}
      </button>
    </article>)}
  </section>;
}
