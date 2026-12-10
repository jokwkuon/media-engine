"use client";

import Image from "next/image";
import { useEffect, useState } from "react";

type Asset = {
  id: string; name: string; kind: string; version: string; license: string; origin: string;
  checksum: string; uses: string[]; rig: string | null; hasPreview: boolean; bounds: number[] | null; located: boolean;
};

function Preview({ token, id, name }: { token: string; id: string; name: string }) {
  const [source, setSource] = useState("");
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    let url = "";
    void fetch("/api/assets/local?" + new URLSearchParams({ preview: id }), {
      headers: { Authorization: "Bearer " + token }, signal: controller.signal,
    }).then(response => {
      if (!response.ok) throw Error("Preview unavailable");
      return response.blob();
    }).then(blob => {
      if (!controller.signal.aborted) {
        url = URL.createObjectURL(blob);
        setSource(url);
      }
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [id, token]);
  return <div className="asset-preview">{source
    ? <Image src={source} alt={name} width={270} height={480} unoptimized style={{ width: "100%", height: "auto", objectFit: "contain" }} />
    : <p role="status">{failed ? "Preview unavailable" : "Loading preview…"}</p>}</div>;
}

export function LocalProductionAssets({ token }: { token: string }) {
  const [assets, setAssets] = useState<Asset[]>();
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/assets/local", {
      headers: { Authorization: "Bearer " + token }, signal: controller.signal,
    }).then(async response => {
      const result = await response.json();
      if (!response.ok) throw Error(result.error);
      if (!controller.signal.aborted) setAssets(result.assets);
    }).catch(() => {
      if (!controller.signal.aborted) setError("Production vault unavailable. Check the server’s workspace assignment and asset registry.");
    });
    return () => controller.abort();
  }, [token]);
  const visible = assets?.filter(asset =>
    [asset.name, asset.kind, asset.id, ...asset.uses].join(" ").toLowerCase().includes(search.trim().toLowerCase())) ?? [];

  return <section className="panel">
    <h2>Production assets</h2>
    {error ? <p role="status">{error}</p> : !assets ? <p role="status">Reading the production registry…</p> : <>
      <label>Search production assets<input type="search" value={search} onChange={event => setSearch(event.target.value)} /></label>
      <p className="muted">{visible.length} {visible.length === 1 ? "asset" : "assets"} in the local registry</p>
      <div className="asset-grid">{visible.map(asset => <article className="asset-card" key={asset.id}>
        <h3>{asset.name}</h3>
        <p>{asset.kind} · {asset.located ? "File located" : "File unavailable"} · {asset.uses.join(", ")}</p>
        <button type="button" aria-expanded={selected === asset.id} onClick={() => setSelected(selected === asset.id ? "" : asset.id)}>
          {selected === asset.id ? "Close details" : "Inspect asset"}
        </button>
        {selected === asset.id && <>
          {asset.hasPreview ? <Preview key={asset.id} token={token} id={asset.id} name={asset.name} /> : <p>No inspected preview available.</p>}
          <dl>
            <dt>Registry ID</dt><dd>{asset.id}</dd>
            <dt>License</dt><dd>{asset.license}</dd>
            <dt>Version</dt><dd>{asset.version}</dd>
            {asset.rig && <><dt>Rig</dt><dd>{asset.rig}</dd></>}
            {asset.bounds && <><dt>Dimensions</dt><dd>{asset.bounds.map(value => value.toFixed(2)).join(" × ")} m</dd></>}
            <dt>Registered SHA-256</dt><dd style={{ overflowWrap: "anywhere" }}>{asset.checksum}</dd>
          </dl>
          {asset.origin.startsWith("https://") && <a href={asset.origin} target="_blank" rel="noreferrer">Publisher</a>}
        </>}
      </article>)}</div>
    </>}
  </section>;
}
