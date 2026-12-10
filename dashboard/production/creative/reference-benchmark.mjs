function requireThat(ok,msg){if(!ok)throw new Error(msg)}

function str(x){return typeof x==="string"&&x.trim().length>0}

function num(x){return typeof x==="number"&&Number.isFinite(x)}

function hash(x){return typeof x==="string"&&/^[a-f0-9]{64}$/.test(x)}

export function validateStyleBible(b){
  requireThat(b&&hash(b.referenceHash)&&num(b.durationSeconds)&&b.durationSeconds>0&&str(b.source)&&str(b.permission),"reference provenance missing");
  requireThat(Array.isArray(b.observations)&&b.observations.length>0,"timestamped observations required");
  const kinds=["composition","lighting","camera","motion","typography","color","pacing","audio","story"];
  for(const o of b.observations){
    requireThat(o&&kinds.includes(o.kind)&&num(o.start)&&num(o.end)&&o.start>=0&&o.end>o.start&&o.end<=b.durationSeconds&&str(o.description)&&["observed","inferred","unknown"].includes(o.evidence)&&str(o.artifact),"invalid observation");
  }
  requireThat(Array.isArray(b.techniques)&&b.techniques.length>0&&b.techniques.every(t=>t&&str(t.name)&&str(t.reusableMechanism)&&str(t.acceptanceCheck)&&Array.isArray(t.observationIndices)&&t.observationIndices.length>0&&t.observationIndices.every(i=>Number.isInteger(i)&&i>=0&&i<b.observations.length&&b.observations[i].evidence==="observed")),"techniques need observed evidence and checks");
  return {valid:true,observedKinds:[...new Set(b.observations.filter(o=>o.evidence==="observed").map(o=>o.kind))],unknownKinds:kinds.filter(k=>!b.observations.some(o=>o.kind===k&&o.evidence==="observed"))};
}

const weights={"visual":25,"motion":20,"accuracy":20,"reference":15,"narrative":10,"audio":10};

export function evaluateCreative(plan,runs){
  requireThat(plan&&hash(plan.inputHash)&&str(plan.id)&&num(plan.durationSeconds)&&plan.durationSeconds>0&&Array.isArray(plan.methods)&&plan.methods.length>=2&&plan.methods.every(str)&&new Set(plan.methods).size===plan.methods.length&&plan.methods.includes(plan.baseline)&&num(plan.minScore)&&plan.minScore>=0&&plan.minScore<=100,"invalid frozen benchmark plan");
  requireThat(Array.isArray(plan.scenes)&&plan.scenes.length>0&&plan.scenes.every(str)&&new Set(plan.scenes).size===plan.scenes.length,"scene ids required");
  requireThat(Array.isArray(runs),"runs required");
  const seen=new Set(),blind=new Set(),results=[];
  for(const r of runs){
    requireThat(r&&plan.methods.includes(r.method)&&!seen.has(r.method)&&str(r.blindId)&&!blind.has(r.blindId),"unknown or duplicate method/blind id");
    seen.add(r.method);blind.add(r.blindId);
    const errors=[];
    if(r.inputHash!==plan.inputHash||r.planId!==plan.id||!hash(r.artifactHash)||!str(r.artifact)||!str(r.executor))errors.push("mismatched inputs or missing provenance");
    if(!num(r.seconds)||r.seconds<=0||!num(r.costUsd)||r.costUsd<0||!num(r.humanMinutes)||r.humanMinutes<0||!num(r.durationSeconds)||Math.abs(r.durationSeconds-plan.durationSeconds)>.25)errors.push("missing cost/time or incorrect duration");
    if(r.technicalPass!==true||r.rightsCleared!==true)errors.push("technical or rights gate failed");
    if(!Array.isArray(r.scenes)||r.scenes.length!==plan.scenes.length||!plan.scenes.every(id=>r.scenes.some(s=>s?.id===id&&s.pass===true&&str(s.evidence))))errors.push("scene review incomplete");
    const reviewers=new Set(),scores=[];let critical=false;
    for(const review of Array.isArray(r.reviews)?r.reviews:[]){
      if(!review||!str(review.reviewer)||review.reviewer===r.executor||reviewers.has(review.reviewer)||review.blind!==true||review.human!==true||review.blindId!==r.blindId||review.artifactHash!==r.artifactHash||typeof review.criticalDefect!=="boolean"||!str(review.notes)||!Object.keys(weights).every(k=>num(review.scores?.[k])&&review.scores[k]>=0&&review.scores[k]<=100)){errors.push("invalid, nonblind, self-review or critical defect");continue}
      reviewers.add(review.reviewer);if(review.criticalDefect)critical=true;scores.push(Object.entries(weights).reduce((sum,[k,w])=>sum+review.scores[k]*w/100,0));
    }
    if(scores.length<2)errors.push("two independent human reviews required");
    if(critical)errors.push("critical defect reported");
    const score=scores.length? scores.reduce((a,b)=>a+b,0)/scores.length:null;
    if(score===null||score<plan.minScore)errors.push("quality threshold not met");
    results.push({method:r.method,blindId:r.blindId,score,qualified:errors.length===0,errors,reviewerPanel:[...reviewers].sort(),costUsd:num(r.costUsd)?r.costUsd:null,seconds:num(r.seconds)?r.seconds:null,humanMinutes:num(r.humanMinutes)?r.humanMinutes:null});
  }
  const missing=plan.methods.filter(m=>!seen.has(m));
  const baseline=results.find(r=>r.method===plan.baseline);
  const outcomeErrors=new Set(["quality threshold not met","critical defect reported"]);
  const comparisonReady=missing.length===0&&!!baseline&&results.every(r=>r.score!==null&&r.errors.every(e=>outcomeErrors.has(e))&&JSON.stringify(r.reviewerPanel)===JSON.stringify(baseline.reviewerPanel));
  return {planId:plan.id,results,missing,comparisonReady,qualified:results.filter(r=>r.qualified).sort((a,b)=>b.score-a.score).map(r=>r.method),autoPublish:false,autoAdopt:false};
}
