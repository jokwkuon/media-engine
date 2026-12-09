import test from "node:test";import assert from "node:assert/strict";
import {mkdtemp,readFile,rm} from "node:fs/promises";import {tmpdir} from "node:os";import {join} from "node:path";
import {execFile} from "node:child_process";import {promisify} from "node:util";import {createHash} from "node:crypto";
import {preflight,observe} from "../production/creative/gemini-video.mjs";
test("actual MP4 preflight and one-shot mocked provider transport",async t=>{
 const root=await mkdtemp(join(tmpdir(),"gemini-video-"));t.after(()=>rm(root,{recursive:true,force:true}));const path=join(root,"sample.mp4");
 await promisify(execFile)("ffmpeg",["-v","error","-f","lavfi","-i","color=c=gray:s=32x32:r=10:d=1","-c:v","libx264","-pix_fmt","yuv420p",path]);
 const referenceHash=createHash("sha256").update(await readFile(path)).digest("hex");
 const req={path:"sample.mp4",source:"synthetic fixture",permission:"test only",referenceHash,model:"gemini-fixture",maxOutputTokens:128,estimatedUsd:.01,priceEvidence:"fixture only"};
 const plan=await preflight(root,req);assert.equal(plan.network,false);let calls=0;
 const request=async(url,init)=>{calls++;assert.equal(new URL(url).origin,"https://generativelanguage.googleapis.com");assert.equal(init.redirect,"error");assert.equal(JSON.parse(init.body).contents[0].parts[0].inlineData.mimeType,"video/mp4");return Response.json({candidates:[{finishReason:"STOP",content:{parts:[{text:JSON.stringify({observations:[{kind:"color",start:0,end:1,description:"fixture gray"}],unknowns:[]})}]}}]})};
 const approval={planHash:plan.planHash,externalTransferApproved:true,billingApproved:true,ownerEvidenceRef:"synthetic test",maxUsd:.02},receipt=join(root,"receipt.json");
 await assert.rejects(()=>observe(root,req,{...approval,billingApproved:false},receipt,{request,key:"fixture"}));assert.equal(calls,0);
 const result=await observe(root,req,approval,receipt,{request,key:"fixture"});assert.equal(result.observations[0].evidence,"inferred");assert.equal(result.actualUsd,null);assert.equal(calls,1);
 await assert.rejects(()=>observe(root,req,approval,receipt,{request,key:"fixture"}));assert.equal(calls,1);
});
