import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,writeFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {freezeBundle,fileHash} from "../production/creative/reference-intake.mjs";
import {exportCapabilityTrial,capabilityInputReceipt} from "../production/creative/studio-bridge.mjs";
test("bridge pins actual bytes and returns App Studio trial shape without auto-adoption",async t=>{
 const root=await mkdtemp(join(tmpdir(),"bridge-"));t.after(()=>rm(root,{recursive:true,force:true}));
 const files=["script","brand","product-evidence","reference"].map(role=>({role,path:role+".txt"}));for(const f of files)await writeFile(join(root,f.path),f.role);
 const plan=await freezeBundle(root,{id:"fixture",files,methods:["old","new"],baseline:"old",scenes:["s1"]});
 const runs=[];for(const method of plan.methods){const artifact=method+".mp4";await writeFile(join(root,artifact),"synthetic "+method);const artifactHash=await fileHash(join(root,artifact));runs.push({method,blindId:method,artifactHash,artifact,executor:"worker",planId:plan.id,inputHash:plan.inputHash,seconds:20,costUsd:0,humanMinutes:1,durationSeconds:15,technicalPass:true,rightsCleared:true,scenes:[{id:"s1",pass:true,evidence:"fixture"}],reviews:["r1","r2"].map(reviewer=>({reviewer,blind:true,human:true,blindId:method,artifactHash,criticalDefect:false,notes:"synthetic declaration",scores:{visual:90,motion:90,accuracy:90,reference:90,narrative:90,audio:90}}))})}
 const x={plan,runs,learningPlan:{baseline:"old",candidate:"new",frozenPlanRef:"fixture"},jobId:"synthetic-test",coordinator:"coord",realJob:true,evidenceRef:"synthetic fixture only"};
 const trial=await exportCapabilityTrial(root,x);assert.equal(trial.candidate.artifact,"sha256:"+runs[1].artifactHash);assert.equal(trial.candidate.quality,90);
 assert.equal(trial.productionQualified,true);
 assert.equal(trial.artifactBound,false);
 await writeFile(join(root,"input-receipt.json"),await capabilityInputReceipt(root,plan));
 assert.equal(await fileHash(join(root,"input-receipt.json")),plan.inputHash);
 const bound=await exportCapabilityTrial(root,{...x,inputArtifact:"input-receipt.json",synthetic:false});
 assert.equal(bound.artifactBound,true);assert.equal(bound.inputArtifact,"input-receipt.json");assert.equal(bound.candidate.artifact,"new.mp4");assert.equal(bound.candidate.artifactHash,runs[1].artifactHash);assert.equal(bound.synthetic,false);
 await assert.rejects(()=>exportCapabilityTrial(root,{...x,inputArtifact:"input-receipt.json",synthetic:true}));
 await writeFile(join(root,"input-receipt.json"),"changed");await assert.rejects(()=>exportCapabilityTrial(root,{...x,inputArtifact:"input-receipt.json",synthetic:false}),/receipt bytes/);
 const weak=runs.map(r=>r.method==="new"?{...r,reviews:r.reviews.map(v=>({...v,scores:Object.fromEntries(Object.keys(v.scores).map(k=>[k,79]))}))}:r);
 await assert.rejects(()=>exportCapabilityTrial(root,{...x,runs:weak}),/not production-qualified/);
 await assert.rejects(()=>exportCapabilityTrial(root,{...x,realJob:false}));
 await writeFile(join(root,"new.mp4"),"changed");await assert.rejects(()=>exportCapabilityTrial(root,x));
});
