#!/usr/bin/env node
// Durable production worker: executes revision-bound jobs from the Supabase queue (production_jobs).
//
//   node production/durable-worker.mjs [--once] [--resource cpu]     (run from dashboard/, server-side only)
//
// Uses the existing queue contract: claim_production_job (lease + generation fence), heartbeat_production_job,
// reserve/verify_production_artifact via durable-artifacts.mjs (bytes read back and hashed), complete_production_job
// (requires a verified export of the same generation). Recipes come from recipes/registry.mjs; product media is
// authorized for the job's owner, brand and use inside each recipe. No job is marked succeeded without a real file.
//
// Environment: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, MEDIA_ENGINE_PRODUCT_VAULT, FWJ_FONTS,
// MEDIA_WORKER_ROOT (scratch, default production-output/durable-worker), MEDIA_WORKER_ID (stable UUID, optional).
import { createClient } from "@supabase/supabase-js";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { brandKey } from "./creative/assets/product-library.mjs";
import { storeProductionArtifact } from "./durable-artifacts.mjs";
import { resolveRecipe } from "./recipes/registry.mjs";
import { jobCost } from "./openrouter.mjs";

const args = process.argv.slice(2);
const resource = args.includes("--resource") ? args[args.indexOf("--resource") + 1] : "cpu";
const root = resolve(process.env.MEDIA_WORKER_ROOT || "production-output/durable-worker");
const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (server only).");
const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

async function workerId() {
  if (process.env.MEDIA_WORKER_ID) return process.env.MEDIA_WORKER_ID;
  const file = join(root, "worker-id");
  try { return (await readFile(file, "utf8")).trim(); }
  catch { await mkdir(root, { recursive: true, mode: 0o700 }); const id = randomUUID(); await writeFile(file, id); return id; }
}
const log = event => console.log(JSON.stringify({ at: new Date().toISOString(), ...event }));
const sha = value => createHash("sha256").update(JSON.stringify(value)).digest("hex");

// A deterministic failure (bad spec, unauthorized asset) must not be retried: mark it failed under the fence.
async function fail(job, worker, code) {
  const { error } = await db.from("production_jobs").update({ status: "failed", stage: "failed", failure_code: code,
    worker_id: null, lease_until: null, completed_at: new Date().toISOString() })
    .eq("id", job.id).eq("worker_id", worker).eq("generation", job.generation).eq("status", "running");
  if (error) log({ event: "fail_record_error", job: job.id, code: error.code });
}

let activeAbort = null;
async function runJob(job, worker) {
  const lease = { job: job.id, worker, fence: job.generation };
  const abort = new AbortController(); activeAbort=abort;
  let lost = false, renewed = Date.now();
  // The lease lasts 90 s. A heartbeat that errors (database slow under render load) is retried on the next beat;
  // the render stops only when the queue says the fence is gone, or when no renewal has succeeded for 75 s.
  const beat = setInterval(async () => {
    const { data, error } = await db.rpc("heartbeat_production_job", lease).then(r => r, e => ({ data: null, error: e }));
    if (data === true) { renewed = Date.now(); return; }
    log({ event: "heartbeat_failed", job: job.id, generation: job.generation, definite: data === false, error: error?.message?.slice(0, 120) });
    if (data === false || Date.now() - renewed > 75000) { lost = true; abort.abort(new Error("LEASE_LOST")); }
  }, 20000);
  const watchdog=setInterval(()=>{if(Date.now()-renewed>75000){lost=true;abort.abort(new Error("LEASE_LOST"));}},1000);
  const dir = join(root, job.owner_id, job.id, "g" + job.generation);
  const started = performance.now();
  try {
    await mkdir(dir, { recursive: true, mode: 0o700 }); abort.signal.throwIfAborted();
    const { spec, recipe } = resolveRecipe(job.specification);
    const { data: brand, error } = await db.from("brands").select("name").eq("id", job.brand_id).eq("owner_id", job.owner_id).single();
    if (error || !brand) throw Object.assign(new Error("Brand not found for job owner"), { code: "BRAND_SCOPE" });
    log({ event: "running", job: job.id, generation: job.generation, recipe: spec.recipe, use: spec.use });
    const output = await recipe.run({ spec, owner: job.owner_id, brandSlug: brandKey(brand.name), dir, signal: abort.signal,
      onProgress: async (stage, progress) => { await db.from("production_jobs").update({ stage, progress })
        .eq("id", job.id).eq("worker_id", worker).eq("generation", job.generation); } });
    abort.signal.throwIfAborted();
    const provenance = {
      recipe: { ...spec.recipe, implementation: recipe.implementation() }, specificationSha256: sha(spec),
      briefId: spec.brief.briefId, claims: spec.brief.claims, product: spec.product, assets: spec.assets, use: spec.use,
      worker, generation: job.generation, renderSeconds: +((performance.now() - started) / 1000).toFixed(2), paidUsd: jobCost(job.id),
      technical: output.report.technical, renderer: output.report.renderer, resolvedInputs: output.report.inputs ?? null,
      approval: "none: a creative review of this exact artifact is required; it does not approve any source asset",
    };
    const previews = [];
    for (const p of output.previews) { abort.signal.throwIfAborted();
      const stored = await storeProductionArtifact(db, lease, { id: randomUUID(), path: p.path, kind: "preview", mime: p.mime,
        provenance: { role: p.role, briefId: spec.brief.briefId } });
      previews.push(stored.id);
    }
    abort.signal.throwIfAborted();
    const reportPath = join(dir, "report.json");
    await writeFile(reportPath, JSON.stringify({ ...output.report, provenance }, null, 2));
    const report = await storeProductionArtifact(db, lease, { id: randomUUID(), path: reportPath, kind: "report", mime: "application/json", provenance: { briefId: spec.brief.briefId } });
    const exported = await storeProductionArtifact(db, lease, { id: randomUUID(), path: output.export.path, kind: "export",
      mime: output.export.mime, dependencies: [...previews, report.id], provenance });
    abort.signal.throwIfAborted();
    const { data: done, error: completeError } = await db.rpc("complete_production_job", { ...lease, export_id: exported.id });
    if (completeError || done !== true) throw Object.assign(new Error("Completion refused"), { code: completeError?.code === "55000" ? "LEASE_LOST" : "COMPLETE_FAILED" });
    log({ event: "succeeded", job: job.id, export: exported.id, sha256: exported.sha256, bytes: exported.byte_count, seconds: provenance.renderSeconds });
  } catch (error) {
    const code = lost ? "LEASE_LOST" : (error.code && /^[A-Z_]+$/.test(error.code) ? error.code : "EXECUTION_FAILED");
    log({ event: "failed", job: job.id, generation: job.generation, code, message: String(error.message).slice(0, 400) });
    // Lease loss and transient errors are left for the lease to expire and the queue to retry or fail.
    if (!lost && !stop && !["ARTIFACT_STORAGE_READ_FAILED", "ARTIFACT_RESERVATION_FAILED"].includes(code)) await fail(job, worker, code);
  } finally {
    clearInterval(beat); clearInterval(watchdog); activeAbort=null;
  }
}

const worker = await workerId();
log({ event: "worker_started", worker, resource });
let stop = false;
for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => { stop = true; activeAbort?.abort(new Error("WORKER_SHUTDOWN")); });
while (!stop) {
  const { data: job, error } = await db.rpc("claim_production_job", { worker, resource });
  if (error) { log({ event: "claim_error", code: error.code, message: error.message }); }
  if (stop) break; // leave any just-claimed lease for recovery
  if (job?.id) await runJob(job, worker);
  else if (args.includes("--once")) break;   // --once drains the queue, then exits
  else await new Promise(r => setTimeout(r, 3000));
}
log({ event: "worker_stopped", worker });
