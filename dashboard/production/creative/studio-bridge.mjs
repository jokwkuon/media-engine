// Offline cross-repo evidence handoff. Does not create or approve a real job.
import {evaluateCreative} from "./reference-benchmark.mjs";
import {verifyBundle,localFile,fileHash} from "./reference-intake.mjs";
export async function exportCapabilityTrial(root,{plan,runs,learningPlan,jobId,coordinator,realJob,evidenceRef}){
 if(realJob!==true||typeof evidenceRef!=="string"||!evidenceRef.trim()||typeof coordinator!=="string"||!coordinator.trim()||typeof jobId!=="string"||!jobId.trim())throw Error("reviewed real job declaration and evidence reference required");
 if(!learningPlan||learningPlan.baseline!==plan.baseline||!plan.methods.includes(learningPlan.candidate)||learningPlan.candidate===learningPlan.baseline||!learningPlan.frozenPlanRef)throw Error("matching capability plan required");
 if(!await verifyBundle(root,plan))throw Error("bundle changed");
 const comparison=evaluateCreative(plan,runs);
 if(!comparison.comparisonReady)throw Error("comparison not ready");
 if(!comparison.qualified.includes(learningPlan.candidate))throw Error("candidate not production-qualified; keep experimental results separately");
 const runFor=method=>runs.find(r=>r.method===method);
 const a=runFor(learningPlan.baseline),c=runFor(learningPlan.candidate);
 if([a,c].some(r=>r.executor===coordinator||r.reviews.some(v=>v.reviewer===coordinator)))throw Error("coordinator must be separate from selected executors and reviewers");
 for(const r of runs){if(await fileHash(await localFile(root,r.artifact))!==r.artifactHash)throw Error("artifact changed")}
 const hashes=new Set(runs.map(r=>r.artifactHash));if(hashes.size!==runs.length)throw Error("identical outputs cannot establish different methods");
 const measurement=r=>({method:r.method,inputHash:plan.inputHash,artifact:"sha256:"+r.artifactHash,quality:comparison.results.find(x=>x.method===r.method).score,cost:r.costUsd,seconds:r.seconds,criticalDefect:r.reviews.some(v=>v.criticalDefect===true)});
 return {jobId,planRef:learningPlan.frozenPlanRef,realJob:true,inputHash:plan.inputHash,reviewer:coordinator,executor:c.executor,baseline:measurement(a),candidate:measurement(c),evidenceRef,sourcePlanId:plan.id,productionQualified:true,minQuality:plan.minScore,notice:"Human declarations require independent verification; not approval or publication."};
}
