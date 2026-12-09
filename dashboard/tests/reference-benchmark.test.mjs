
import test from "node:test";
import assert from "node:assert/strict";
import {validateStyleBible,evaluateCreative} from "../production/creative/reference-benchmark.mjs";
const h="a".repeat(64), v="b".repeat(64);
const bible={referenceHash:h,durationSeconds:10,source:"local authorized clip",permission:"private study",observations:[{kind:"camera",start:0,end:2,description:"slow push",evidence:"observed",artifact:"frame-01"}],techniques:[{name:"push",reusableMechanism:"slow camera translation",acceptanceCheck:"no sudden jump",observationIndices:[0]}]};
test("style bible keeps unknown visual dimensions explicit",()=>{assert.equal(validateStyleBible(bible).valid,true);assert.ok(validateStyleBible(bible).unknownKinds.includes("audio"))});
test("timestamp errors or inferred-only technique evidence are rejected",()=>{assert.throws(()=>validateStyleBible({...bible,observations:[{...bible.observations[0],end:11}]}));assert.throws(()=>validateStyleBible({...bible,observations:[{...bible.observations[0],evidence:"inferred"}]}))});
const plan={id:"fixture",inputHash:h,durationSeconds:15,methods:["baseline","candidate"],baseline:"baseline",minScore:80,scenes:["s1"]};
const run=method=>({method,blindId:method+"-blind",inputHash:h,planId:plan.id,artifactHash:v,artifact:"private/video.mp4",executor:"worker",seconds:30,costUsd:0,humanMinutes:10,durationSeconds:15,technicalPass:true,rightsCleared:true,scenes:[{id:"s1",pass:true,evidence:"frame-01"}],reviews:["r1","r2"].map(reviewer=>({reviewer,blindId:method+"-blind",artifactHash:v,blind:true,human:true,criticalDefect:false,notes:"fixture review",scores:{visual:90,motion:90,accuracy:90,reference:90,narrative:90,audio:90}}))});
test("matched completed benchmark never authorizes adoption or publishing",()=>{const a=evaluateCreative(plan,[run("baseline"),run("candidate")]);assert.equal(a.comparisonReady,true);assert.equal(a.results[0].score,90);assert.equal(a.autoPublish,false);assert.equal(a.autoAdopt,false)});
test("missing baseline or method is not comparison ready",()=>{assert.equal(evaluateCreative(plan,[run("candidate")]).comparisonReady,false)});
test("bad provenance, reviews, rights, or missing scenes block candidate",()=>{for(const p of [{inputHash:v},{rightsCleared:false},{scenes:[]},{costUsd:null},{reviews:[]},{reviews:[{...run("candidate").reviews[0],criticalDefect:true},run("candidate").reviews[1]]}]){const a=evaluateCreative(plan,[run("baseline"),{...run("candidate"),...p}]);assert.equal(a.results[1].qualified,false)}});
test("duplicate blind identifiers rejected",()=>{assert.throws(()=>evaluateCreative(plan,[run("baseline"),{...run("candidate"),blindId:"baseline-blind"}]))});

test("comparison requires valid evidence for all candidates and same reviewer panel",()=>{const a=run("candidate");a.reviews[0].reviewer="other";assert.equal(evaluateCreative(plan,[run("baseline"),a]).comparisonReady,false);assert.equal(evaluateCreative(plan,[run("baseline"),{...run("candidate"),costUsd:null}]).comparisonReady,false)});
test("a reported critical defect is a comparable failure, never qualified",()=>{const a=run("candidate");a.reviews[0].criticalDefect=true;const result=evaluateCreative(plan,[run("baseline"),a]);assert.equal(result.comparisonReady,true);assert.equal(result.results[1].qualified,false)});
