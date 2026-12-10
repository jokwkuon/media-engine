import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {stat,readFile} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {localFile,fileHash} from './reference-intake.mjs';
export function pcmEnvelope(bytes){
 if(!bytes||bytes.length<2||bytes.length%2||bytes.length>2*48000*61)throw Error("invalid bounded s16le PCM");
 const n=bytes.length/2,block=2400,windows=[],db=x=>x===0?-120:Math.max(-120,20*Math.log10(x));
 for(let i=0;i<n;i+=block){const end=Math.min(i+block,n);let sum=0,peak=0;for(let j=i;j<end;j++){let v=bytes[j*2]+256*bytes[j*2+1];if(v>=32768)v-=65536;v/=32768;sum+=v*v;peak=Math.max(peak,Math.abs(v))}windows.push({start:i/48000,end:end/48000,rmsDbfs:db(Math.sqrt(sum/(end-i))),peakDbfs:db(peak)})}
 return windows;
}
export function auditEnvelope(plan,windows){
 const check=(ok,msg)=>{if(!ok)throw Error(msg)},number=x=>typeof x==="number"&&Number.isFinite(x);
 check(plan&&number(plan.durationSeconds)&&plan.durationSeconds>=.1&&plan.durationSeconds<=60&&number(plan.audibleDbfs)&&plan.audibleDbfs>=-80&&plan.audibleDbfs<=-10&&number(plan.maxPeakDbfs)&&plan.maxPeakDbfs>=-12&&plan.maxPeakDbfs<=0&&Array.isArray(plan.cues)&&plan.cues.length<=100,"invalid audio plan");
 check(Array.isArray(windows)&&windows.length>0&&windows.length<=1204,"50ms envelope required");
 for(const [i,w] of windows.entries())check(w&&number(w.start)&&number(w.end)&&Math.abs(w.start-i*.05)<.00001&&w.end>w.start&&w.end<=w.start+.050001&&(i===windows.length-1||Math.abs(w.end-(i+1)*.05)<.00001)&&number(w.rmsDbfs)&&number(w.peakDbfs)&&w.rmsDbfs>=-120&&w.peakDbfs+1e-8>=w.rmsDbfs&&w.peakDbfs<=0,"invalid envelope");
 const duration=windows.at(-1).end,findings=[],cues=[],ids=new Set();
 if(Math.abs(duration-plan.durationSeconds)>.12)findings.push("audio duration mismatch");
 for(const c of plan.cues){check(c&&typeof c.id==="string"&&c.id.trim()&&!ids.has(c.id)&&number(c.start)&&number(c.end)&&c.start>=0&&c.end<=plan.durationSeconds&&c.end-c.start>=.099999&&["audible","silent"].includes(c.expect),"invalid cue");ids.add(c.id);const matching=windows.filter(w=>w.start>=c.start-.000001&&w.end<=c.end+.000001),audible=matching.filter(w=>w.rmsDbfs>=plan.audibleDbfs).length,pass=matching.length>=1&&(c.expect==="audible"?audible>=1:audible===0);if(!pass)findings.push("cue "+c.id+": unexpected or unmeasured energy");cues.push({id:c.id,expect:c.expect,windows:matching.length,audibleWindows:audible,pass})}
 const peak=Math.max(...windows.map(w=>w.peakDbfs));if(peak>plan.maxPeakDbfs)findings.push("sample peak exceeds plan limit");if(!plan.cues.length)findings.push("no authored audio cue plan");
 return {status:findings.length?"needs-review":"energy-check-passed",durationSeconds:duration,peakDbfs:peak,cues,findings,creativeAccepted:false,sourceIdentified:false,autoPublish:false,notice:"Mono RMS energy is not source identification, frame-precise sync, true peak, voice intelligibility or creative quality. Audition exact export."};
}

const exec=promisify(execFile);
export async function auditAudioFile(root,entry,plan){
 if(!entry||entry.allowedUse!=="private-study"||typeof entry.permission!=="string"||!entry.permission.trim()||typeof entry.source!=="string"||!entry.source.trim()||!Number.isFinite(plan?.durationSeconds)||plan.durationSeconds<.1||plan.durationSeconds>60)throw Error("explicit private-study provenance and bounded duration required");
 const file=await localFile(root,entry.path);if(![".mp4",".wav",".mov",".m4a"].includes(extname(file).toLowerCase()))throw Error("bounded local audio/video container required");if((await stat(file)).size>250*1024**2)throw Error("file too large");
 const before=await fileHash(file);
 const probe=JSON.parse((await exec("ffprobe",["-v","error","-protocol_whitelist","file,pipe","-show_entries","format=duration:stream=codec_type","-of","json",file],{timeout:15000,maxBuffer:1024**2})).stdout);
 const duration=Number(probe.format?.duration);
 if(!Number.isFinite(duration)||duration<=0||duration>60.1||Math.abs(duration-plan.durationSeconds)>.12)throw Error("container duration outside plan");
 if(!probe.streams?.some(s=>s.codec_type==="audio"))return {status:"needs-review",artifactHash:before,findings:["no audio stream"],creativeAccepted:false,autoPublish:false};
 const {stdout}=await exec("ffmpeg",["-nostdin","-v","error","-protocol_whitelist","file,pipe","-i",file,"-map","0:a:0","-vn","-ac","1","-ar","48000","-t","60.2","-f","s16le","pipe:1"],{encoding:"buffer",timeout:60000,maxBuffer:6*1024**2});
 const envelope=pcmEnvelope(stdout),report=auditEnvelope(plan,envelope);
 if(await fileHash(file)!==before)throw Error("artifact changed during audit");
 return {...report,artifactHash:before,source:entry.source,permission:entry.permission,envelope};
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){const [root,config]=process.argv.slice(2);if(!root||!config)throw Error("Usage: node audio-cue-audit.mjs ROOT CONFIG.json");const x=JSON.parse(await readFile(config,"utf8"));console.log(JSON.stringify(await auditAudioFile(root,x.entry,x.plan),null,2))}
