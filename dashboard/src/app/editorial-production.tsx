"use client";

import { useEffect, useState } from "react";

const route = "/api/production/editorial";
const concepts = [
  {
    id: "video",
    title: "Is one minute enough rest?",
    brand: "GymScience",
    brief: "A matched rest-clock comparison explains an eight-week strength study and gives viewers one rest interval to try.",
    file: "gymscience-rest-clock.mp4",
    source: "https://pubmed.ncbi.nlm.nih.gov/26605807/",
    sourceLabel: "Schoenfeld et al. · Rest intervals study"
  },
  {
    id: "carousel",
    title: "Make the push-up fit your set",
    brand: "DailyGym",
    brief: "Five illustrated slides compare hand elevation, floor and foot elevation from a consistent side view.",
    file: "dailygym-push-up.zip",
    source: "https://pubmed.ncbi.nlm.nih.gov/21873902/",
    sourceLabel: "Ebben et al. · Push-up variation study"
  }
] as const;
type Concept = typeof concepts[number];
type Decision = { approved?: boolean; run?: string; reviewed?: boolean };

function asset(name: string, run?: string, download = false) {
  const query = new URLSearchParams({ asset: name });
  if (run) query.set("run", run);
  if (download) query.set("download", "1");
  return route + "?" + query;
}

function EditorialProject({ concept }: { concept: Concept }) {
  const key = "media-engine:editorial-v1:" + concept.id;
  const [decision, setDecision] = useState<Decision>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [source, setSource] = useState<"master" | "render">("master");
  const [slide, setSlide] = useState(1);

  useEffect(() => {
    const stored = localStorage.getItem(key);
    if (!stored) return;
    try {
      const value = JSON.parse(stored) as Decision;
      setDecision(value);
      if (value.run) setSource("render");
    } catch {
      localStorage.removeItem(key);
    }
  }, [key]);
  function save(state: Decision) {
    localStorage.setItem(key, JSON.stringify(state));
    setDecision(state);
  }
  async function produce() {
    if (busy || !decision.approved) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(route + "?concept=" + concept.id, {
        method: "POST", headers: { "x-editorial-action": "render" }
      });
      const result = await response.json();
      if (!response.ok || !result.run) throw new Error(result.error || "Could not finish the render.");
      save({ approved: true, run: result.run });
      setSource("render");
      setSlide(1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not finish the render.");
    } finally {
      setBusy(false);
    }
  }

  const run = source === "render" ? decision.run : undefined;
  return <article className="panel">
    <p className="eyebrow">{concept.brand}</p>
    <h3>{concept.title}</h3>
    <p>{concept.brief}</p>
    <p><a href={concept.source}>{concept.sourceLabel}</a></p>
    <div className="toolbar-actions">
      <button disabled={decision.approved} onClick={() => save({ approved: true })}>Approve concept</button>
      <button className="primary" disabled={!decision.approved || busy} onClick={() => void produce()}>
        {decision.run ? "Render again" : "Start production"}
      </button>
    </div>
    <p role="status">{busy ? "Rendering locally…" : decision.reviewed ? "Local render reviewed" :
      decision.run ? "Local render ready for review" : decision.approved ? "Approved · ready to render" : "Awaiting concept approval"}</p>
    {error && <p role="alert">{error}</p>}
    <details open={!!decision.run}>
      <summary>Review and export</summary>
      {decision.run && <label>Version<select value={source} onChange={event => {
        setError("");
        setSource(event.target.value === "render" ? "render" : "master");
      }}>
        <option value="master">Finished master</option><option value="render">Latest local render</option>
      </select></label>}
      {concept.id === "video" ?
        <video key={run || "master"} controls playsInline preload="metadata" style={{ width: "100%", maxWidth: 310, display: "block" }}
          src={asset(concept.file, run)} onError={() => setError("Could not load the video. Try the finished master or render again.")} /> :
        <>
          {/* The local image is already sized for export and streamed by the production API. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={asset(`dailygym-push-up-0${slide}.png`, run)} alt={["Choose a push-up setup", "Hands elevated", "Floor push-up", "Feet elevated", "Track reps at the same height"][slide - 1]}
            style={{ width: "100%", maxWidth: 390, display: "block" }} onError={() => setError("Could not load this slide. Try the finished master or render again.")} />
          <div className="toolbar-actions">
            <button disabled={slide === 1} onClick={() => setSlide(slide - 1)}>Previous slide</button>
            <span aria-live="polite">{slide} / 5</span>
            <button disabled={slide === 5} onClick={() => setSlide(slide + 1)}>Next slide</button>
          </div>
        </>}
      <div className="toolbar-actions">
        <a href={asset(concept.file, run, true)} download>Export {concept.id === "video" ? "MP4" : "slide ZIP"}</a>
        {run && <button disabled={decision.reviewed} onClick={() => save({ ...decision, reviewed: true })}>Mark reviewed</button>}
      </div>
    </details>
  </article>;
}

export default function EditorialProduction({ onOpenStudio }: { onOpenStudio?: () => void }) {
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch(route, { signal: controller.signal }).then(response => setAvailable(response.ok)).catch(() => {});
    return () => controller.abort();
  }, []);
  if (!available) return null;
  return <section className="editor-page" aria-label="Local editorial production">
    {!onOpenStudio && <div className="section-heading"><h2>Editorial production</h2></div>}
    <details className="panel">
      <summary>IRON reference notes</summary>
      <p><strong>Light vs heavy.</strong> A matched side-by-side makes one variable easy to compare. GymScience uses the same clock scale and typography for both rest periods, then cuts to the study outcomes.</p>
      <p><strong>Mind–muscle connection.</strong> A tight visual cue focuses the comparison. DailyGym uses one body silhouette and a contrasting support block to show what changes between setups.</p>
      {onOpenStudio && <button className="primary" onClick={onOpenStudio}>Open editorial projects</button>}
    </details>
    {!onOpenStudio && <><div className="columns">{concepts.map(concept => <EditorialProject key={concept.id} concept={concept}/>)}</div>
    <section className="panel">
      <h3>FitWithJim advertisements</h3>
      <p>Awaiting original footage and owner confirmation. The local intake covers “Say it, don’t tap,” “What you actually lifted,” and “Talk through your earbuds.”</p>
    </section></>}
  </section>;
}
