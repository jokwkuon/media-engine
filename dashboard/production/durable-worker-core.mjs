import {createHash, randomUUID} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {join} from "node:path";
const sha = value => createHash("sha256").update(JSON.stringify(value)).digest("hex");

// A deterministic failure (bad spec, unauthorized asset) must not be retried: mark it failed under the fence.
async function fail(db, job, worker, code, log) {
  const { error } = await db.from("production_jobs").update({ status: "failed", stage: "failed", failure_code: code,
    worker_id: null, lease_until: null, completed_at: new Date().toISOString() })
    .eq("id", job.id).eq("worker_id", worker).eq("generation", job.generation).eq("status", "running").is("cancel_requested_at",null).gt("lease_until",new Date().toISOString());
  if (error) log({ event: "fail_record_error", job: job.id, code: error.code });
}

export async function runProductionJob(job, worker, {db,root,resolveRecipe,brandKey,storeProductionArtifact,jobCost,log,abort=new AbortController(),isStopping=()=>false}) {
  const lease = { job: job.id, worker, fence: job.generation };

  let lost = false, renewed = performance.now(), inFlight = null, closed = false;
  const lose = () => { lost = true; abort.abort(new Error("LEASE_LOST")); };
  // Use monotonic time and conservatively count from request start, not response arrival.
  // A slow heartbeat cannot overlap another or resurrect a lost fence.
  function renew() {
    if(closed || lost || abort.signal.aborted) return Promise.resolve(false);
    if(inFlight) return inFlight;
    const sent=performance.now();
    inFlight=Promise.resolve().then(()=>db.rpc("heartbeat_production_job",lease)).then(({data,error})=>{
      if(closed||lost||abort.signal.aborted)return false;
      if(data===true&&!error){renewed=sent;return true}
      log({event:"heartbeat_failed",job:job.id,generation:job.generation,definite:data===false&&!error});
      if(data===false&&!error||performance.now()-renewed>75000)lose();
      return false;
    },()=>{
      if(!closed&&!lost){log({event:"heartbeat_failed",job:job.id,generation:job.generation,definite:false});if(performance.now()-renewed>75000)lose()}
      return false;
    }).finally(()=>{inFlight=null});
    return inFlight;
  }
  const beat=setInterval(()=>{void renew()},20000);
  const watchdog=setInterval(()=>{if(!closed&&performance.now()-renewed>75000)lose()},1000);
  const dir = join(root, job.owner_id, job.id, "g" + job.generation);
  const started = performance.now();
  try {
    // Check revision, cancellation and lease before any expensive work. Unknown is not permission.
    if(!await renew()){lose();throw Error("LEASE_LOST")}
    await mkdir(dir, { recursive: true, mode: 0o700 }); abort.signal.throwIfAborted();
    const { spec, recipe } = resolveRecipe(job.specification);
    const { data: brand, error } = await db.from("brands").select("name").eq("id", job.brand_id).eq("owner_id", job.owner_id).single();
    if (error || !brand) throw Object.assign(new Error("Brand not found for job owner"), { code: "BRAND_SCOPE" });
    log({ event: "running", job: job.id, generation: job.generation, recipe: spec.recipe, use: spec.use });
    const output = await recipe.run({ spec, owner: job.owner_id, brandSlug: brandKey(brand.name), dir, signal: abort.signal,
      onProgress: async (stage, progress) => { abort.signal.throwIfAborted(); await db.from("production_jobs").update({ stage, progress })
        .eq("id", job.id).eq("worker_id", worker).eq("generation", job.generation).eq("status","running").is("cancel_requested_at",null); } });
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
    log({ event: "failed", job: job.id, generation: job.generation, code });
    // Lease loss and transient errors are left for the lease to expire and the queue to retry or fail.
    // Only acknowledge after awaited execution has unwound; the RPC checks the same worker/fence,
    // explicit cancellation and unexpired lease. Never treat a transport error as completion.
    if (lost || code==="LEASE_LOST") {
      try {
        const ack=await db.rpc("acknowledge_production_cancellation",lease);
        if(ack.data===true&&!ack.error)log({event:"cancelled",job:job.id,generation:job.generation});
      }catch{log({event:"cancellation_ack_unknown",job:job.id,generation:job.generation})}
    } else if (!isStopping() && !abort.signal.aborted && !["ARTIFACT_STORAGE_READ_FAILED","ARTIFACT_RESERVATION_FAILED","ARTIFACT_FINALIZATION_FAILED","COMPLETE_FAILED"].includes(code)) {
      if(await renew())await fail(db,job,worker,code,log);
    }
  } finally {
    closed=true; clearInterval(beat); clearInterval(watchdog);
  }
}
