// Offline reference preflight and benchmark input freezing. No upload, model call or rendering.
import {createHash,randomBytes} from "node:crypto";
import {createReadStream} from "node:fs";
import {realpath,stat,mkdir,writeFile,copyFile} from "node:fs/promises";
import {constants} from "node:fs";
import {resolve,relative,isAbsolute,join,extname} from "node:path";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
const exec=promisify(execFile), str=x=>typeof x==="string"&&x.trim().length>0, num=x=>typeof x==="number"&&Number.isFinite(x);
const check=(ok,msg)=>{if(!ok)throw new Error(msg)};
const hex=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
export async function localFile(root,path){
 check(str(path)&&!isAbsolute(path)&&!path.includes("\\")&&!path.split("/").some(x=>!x||x==="."||x===".."),"relative local file required");
 const base=await realpath(root),file=await realpath(resolve(base,path)),rel=relative(base,file);
 check(rel&&!isAbsolute(rel)&&rel!==".."&&!rel.startsWith("../")&&!rel.startsWith("..\\"),"file outside root");
 check((await stat(file)).isFile(),"not a regular file");return file;
}
export async function fileHash(path){
 const h=createHash("sha256");for await(const chunk of createReadStream(path))h.update(chunk);return h.digest("hex");
}
export async function probeReference(root,entry){
 check(entry&&str(entry.id)&&str(entry.source)&&str(entry.permission)&&entry.allowedUse==="private-study","explicit private-study provenance required");
 const path=await localFile(root,entry.path);
 const {stdout}=await exec("ffprobe",["-v","error","-show_entries","format=duration,size:stream=codec_type,codec_name,width,height,avg_frame_rate,duration","-of","json",path],{timeout:30000,maxBuffer:1024*1024});
 const meta=JSON.parse(stdout),v=meta.streams?.find(s=>s.codec_type==="video"),duration=Number(meta.format?.duration);
 check(v&&num(duration)&&duration>0,"no measurable video");
 return {id:entry.id,source:entry.source,permission:entry.permission,allowedUse:entry.allowedUse,referenceHash:await fileHash(path),durationSeconds:duration,width:v.width,height:v.height,frameRateReported:v.avg_frame_rate,videoCodec:v.codec_name,audioPresent:meta.streams.some(s=>s.codec_type==="audio"),bytes:(await stat(path)).size,timingBasis:"ffprobe container duration; does not verify scene timestamps or audio content",status:"measured-metadata-only"};
}
export function draftFromAnalysis(measurement,vision,provenance){
 check(measurement&&hex(measurement.sha256)&&num(measurement.durationSeconds)&&measurement.durationSeconds>0&&Array.isArray(measurement.scenes)&&measurement.scenes.length>0,"invalid local measurements");
 check(provenance&&str(provenance.source)&&str(provenance.permission),"source and permission required");
 const observations=[];
 const fields={composition:"composition",typePlacement:"typography",lighting:"lighting",apparentMotion:"motion",narrativeFunction:"story"};
 for(const s of measurement.scenes){
  check(num(s.startSeconds)&&num(s.endSeconds)&&s.startSeconds>=0&&s.endSeconds>s.startSeconds&&s.endSeconds<=measurement.durationSeconds+.001&&str(s.contactSheet),"invalid scene measurement");
  const start=s.startSeconds,end=Math.min(s.endSeconds,measurement.durationSeconds),artifact=s.contactSheet;
  observations.push({kind:"pacing",start,end,description:"Detected scene boundary; "+String(measurement.timingBasis||"nominal timing"),evidence:"inferred",artifact});
  const model=vision?.status==="produced"&&vision.source===measurement.source&&vision.sha256===measurement.sha256?vision.scenes?.find(x=>x.scene===s.scene):null;
  for(const [field,kind] of Object.entries(fields))if(str(model?.[field]))observations.push({kind,start,end,description:model[field],evidence:"inferred",artifact});
 }
 return {status:"draft-needs-human-observation",referenceHash:measurement.sha256,durationSeconds:measurement.durationSeconds,source:provenance.source,permission:provenance.permission,observations,techniques:[],unresolved:["audio sources and spoken words","camera vs object motion","model interpretations need human verification"],note:"Do not promote model interpretations to observed automatically. Review exact frames/audio, add verified observations and original transferable techniques with checks."};
}
export async function freezeBundle(root,{id,files,methods,baseline,scenes,durationSeconds=15,minScore=80}){
 check(str(id)&&Array.isArray(files)&&files.length>0&&files.length<=200,"bundle id and files required");
 check(Array.isArray(methods)&&methods.length>=2&&methods.every(str)&&new Set(methods).size===methods.length&&methods.includes(baseline),"invalid methods");
 check(Array.isArray(scenes)&&scenes.length&&scenes.every(str)&&new Set(scenes).size===scenes.length&&num(durationSeconds)&&durationSeconds>0&&num(minScore)&&minScore>=0&&minScore<=100,"invalid plan");
 const seen=new Set(),items=[];
 const required=["script","brand","product-evidence","reference"];
 for(const f of files){
  check(f&&str(f.role)&&!seen.has(f.path),"duplicate/missing file");seen.add(f.path);
  const path=await localFile(root,f.path);items.push({role:f.role,path:f.path,sha256:await fileHash(path),bytes:(await stat(path)).size});
 }
 check(required.every(role=>items.some(f=>f.role===role)),"script, brand, product evidence and reference required");
 items.sort((a,b)=>a.path.localeCompare(b.path,"en"));
 const frozen={id,methods,baseline,scenes,durationSeconds,minScore,files:items};
 return {...frozen,inputHash:createHash("sha256").update(JSON.stringify(frozen)).digest("hex")};
}
export async function verifyBundle(root,plan){
 const current=await freezeBundle(root,plan);return current.inputHash===plan.inputHash;
}
export async function prepareBlindReview(root,plan,runs,out){
 check(hex(plan?.inputHash)&&Array.isArray(plan.methods)&&Array.isArray(runs)&&runs.length===plan.methods.length,"complete plan and runs required");
 check(await verifyBundle(root,plan),"bundle changed");
 const staged=[],seen=new Set();
 for(const r of runs){
  check(r&&plan.methods.includes(r.method)&&!seen.has(r.method)&&r.inputHash===plan.inputHash&&r.planId===plan.id&&hex(r.artifactHash),"mismatched run");seen.add(r.method);
  const path=await localFile(root,r.artifact);check(extname(path).toLowerCase()===".mp4"&&await fileHash(path)===r.artifactHash,"video hash mismatch");
  staged.push({method:r.method,path,artifactHash:r.artifactHash,blindId:randomBytes(12).toString("hex")});
 }
 // Separate private mapping from review copies. Coordinator must not share private directory.
 await mkdir(out,{mode:0o700});await mkdir(join(out,"review"),{mode:0o700});await mkdir(join(out,"private"),{mode:0o700});
 const list=[];
 for(const s of staged){
  const name=s.blindId+".mp4",dest=join(out,"review",name);
  await copyFile(s.path,dest,constants.COPYFILE_EXCL);check(await fileHash(dest)===s.artifactHash,"copied artifact changed");
  list.push({blindId:s.blindId,artifactHash:s.artifactHash,file:name});
 }
 list.sort((a,b)=>a.blindId.localeCompare(b.blindId));
 const save=(p,x)=>writeFile(p,JSON.stringify(x,null,2)+"\n",{flag:"wx",mode:0o600});
 await save(join(out,"review","review-list.json"),{planId:plan.id,videos:list});
 await save(join(out,"private","mapping.json"),{planId:plan.id,inputHash:plan.inputHash,runs:staged.map(({method,artifactHash,blindId})=>({method,artifactHash,blindId}))});
 return {reviewCount:list.length,notice:"Share only review directory. Exact files may contain identifying watermarks or metadata; coordinator must inspect before calling this blind."};
}
