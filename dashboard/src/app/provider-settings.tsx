"use client";

import { useEffect, useState } from "react";
import { SystemHealth } from "./system-health";
import type { ProviderAvailability } from "@/lib/social/adapter";

export function ProviderSettings({ token }: { token: string }) {
  const [providers, setProviders] = useState<ProviderAvailability[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch("/api/social/providers", {
          headers: { Authorization: "Bearer " + token }, signal: controller.signal
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error);
        setProviders(result.providers);
      } catch (error) {
        if (!controller.signal.aborted) setError(error instanceof Error ? error.message : "Could not load providers.");
      }
    }
    void load();
    return () => controller.abort();
  }, [token]);

  return <><SystemHealth token={token}/><section className="panel">
    <h2>Provider availability</h2>
    {error ? <p role="alert">{error}</p> : providers ? <dl>
      {providers.map(provider => <div key={provider.id}>
        <dt><strong>{provider.name}</strong> · {provider.purpose}</dt>
        <dd>Disabled{provider.credentials === "present" ? " · Credentials present" :
          provider.credentials === "missing" ? " · Credentials missing" : ""}. {provider.reason}</dd>
      </div>)}
    </dl> : <p role="status">Loading provider status…</p>}
  </section></>;
}
