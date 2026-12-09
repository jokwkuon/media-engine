import test from "node:test";import assert from "node:assert/strict";import {normalize} from "../production/creative/gemini-video.mjs";
const plan={referenceHash:"a".repeat(64),durationSeconds:8,source:"fixture",permission:"private study",provider:"gemini",model:"fixture"};
test("video observer output is always inferred and rejects unsupported timestamps",()=>{
 const o={kind:"motion",start:0,end:1,description:"fixture motion"};
 const result=normalize(plan,{observations:[o],unknowns:["uncertain audio"]});
 assert.equal(result.observations[0].evidence,"inferred");assert.equal(result.approved,false);assert.deepEqual(result.techniques,[]);
 assert.throws(()=>normalize(plan,{observations:[{...o,end:9}],unknowns:[]}));
 assert.throws(()=>normalize(plan,{observations:[{...o,kind:"other"}],unknowns:[]}));
});
