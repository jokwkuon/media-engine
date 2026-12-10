"use client";

import { useEffect, useState } from "react";
import { ExactArtifactReview, words, type ReadRows } from "./artifact-review";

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
const eventPageSize = 25;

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
