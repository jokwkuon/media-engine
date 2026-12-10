// Same visual stream, two deliberately different synthetic cue tracks. CI technical proof only.
import assert from "node:assert/strict";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {mkdir,writeFile} from "node:fs/promises";
import {resolve,join} from "node:path";
import {auditAudioFile} from "./audio-cue-audit.mjs";
import {fileHash} from "./reference-intake.mjs";
const exec=promisify(execFile);
if(process.env.CI!=="true"||!process.argv[2])throw Error("disposable CI fixture only");
const root=resolve(process.argv[2]);await mkdir(root,{mode:0o700});
const plan={durationSeconds:4,audibleDbfs:-45,maxPeakDbfs:-1,cues:[{id:"opening-silence",start:0,end:.5,expect:"silent"},{id:"first-contact",start:1,end:1.25,expect:"audible"},{id:"between-contact",start:1.5,end:2.5,expect:"silent"},{id:"second-contact",start:3,end:3.25,expect:"audible"},{id:"end-silence",start:3.5,end:3.9,expect:"silent"}]};
const ff=async args=>exec("ffmpeg",["-nostdin","-v","error",...args],{timeout:60000,maxBuffer:2*1024**2});
await ff(["-f","lavfi","-i","testsrc2=size=360x640:rate=30:duration=4","-an","-c:v","libx264","-threads","2","-pix_fmt","yuv420p",join(root,"visual.mp4")]);
const variants=[];
for(const method of ["continuous-control","cue-timed"]){
 const name=method+".mp4",path=join(root,name),af=method==="cue-timed"?"volume=0:enable='not(between(t,1,1.25)+between(t,3,3.25))'":"volume=1";
 await ff(["-i",join(root,"visual.mp4"),"-f","lavfi","-i","sine=frequency=440:sample_rate=48000:duration=4","-map","0:v:0","-map","1:a:0","-c:v","copy","-af",af,"-c:a","aac","-b:a","128k","-t","4",path]);
 const report=await auditAudioFile(root,{path:name,source:"Generated synthetic CI fixture",permission:"Studio-owned test signal",allowedUse:"private-study"},plan);
 assert.equal(report.status,method==="cue-timed"?"energy-check-passed":"needs-review");
 assert.equal(report.creativeAccepted,false);assert.equal(report.autoPublish,false);
 const video=(await ff(["-i",path,"-map","0:v:0","-c","copy","-f","hash","-hash","sha256","pipe:1"])).stdout.trim();
 variants.push({method,artifactHash:await fileHash(path),videoStreamHash:video,report});
}
assert.equal(variants[0].videoStreamHash,variants[1].videoStreamHash);
assert.notEqual(variants[0].artifactHash,variants[1].artifactHash);
await writeFile(join(root,"audio-proof.json"),JSON.stringify({synthetic:true,realJob:false,creativeAccepted:false,paidApiUsd:0,plan,variants,notice:"Matched visual streams; technical detection only, no Foley realism, listening test or creative scores."},null,2)+"\n",{flag:"wx"});
console.log("Actual matched MP4 audio decoded: continuous control rejected, timed cue energy passed; visual streams identical. Human creative review not performed.");
