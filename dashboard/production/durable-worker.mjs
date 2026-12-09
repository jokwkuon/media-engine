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
import { randomUUID } from "node:crypto";
import {runProductionJob} from "./durable-worker-core.mjs";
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
let activeAbort=null;
async function runJob(job, worker) {
 activeAbort=new AbortController();
 try {await runProductionJob(job,worker,{db,root,resolveRecipe,brandKey,storeProductionArtifact,jobCost,log,abort:activeAbort,isStopping:()=>stop});}
 finally {activeAbort=null;}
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
