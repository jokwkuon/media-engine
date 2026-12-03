"use client";

import { useEffect, useState } from "react";

type Health = { checkedAt: string; checks: { name: string; detail: string }[] };

export function SystemHealth({ token }: { token: string }) {
  const [health, setHealth] = useState<Health>();
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch("/api/health", {
          headers: { Authorization: "Bearer " + token }, signal: controller.signal,
        });
        const result = await response.json();
        if (!response.ok) throw Error(result.error);
        setHealth(result);
      } catch (failure) {
        if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "Health check failed.");
      }
    }
    void load();
    return () => controller.abort();
  }, [token, refresh]);

  return <section className="panel">
    <header>
      <h2>System health</h2>
      <button type="button" disabled={!health && !error} onClick={() => {
        setHealth(undefined);
        setError("");
        setRefresh(value => value + 1);
      }}>Check again</button>
    </header>
    {error ? <p role="alert">{error}</p> : health ? <>
      <p className="muted">Checked {new Date(health.checkedAt).toLocaleString()}</p>
      <dl>{health.checks.map(check => <div key={check.name}>
        <dt><strong>{check.name}</strong></dt>
        <dd>{check.detail}</dd>
      </div>)}</dl>
    </> : <p role="status">Checking the deployment…</p>}
  </section>;
}
