// Original deterministic, non-musical contact sounds; intentionally sparse. No external samples or models.
import {writeFile} from "node:fs/promises";
const SR=48000,finite=x=>typeof x==="number"&&Number.isFinite(x);
const check=(v,m)=>{if(!v)throw Error(m)};
const presets=Object.freeze({tap:{dur:.07,decay:.014,freq:780,noise:.72},settle:{dur:.12,decay:.03,freq:115,noise:.38},commit:{dur:.16,decay:.038,freq:210,noise:.43}});
export function contactPlan({duration,beats,events}){
 check(finite(duration)&&duration>=3&&duration<=30&&beats&&typeof beats==="object"&&Array.isArray(events)&&events.length>=1&&events.length<=12,"bounded authored contact plan required");
 const seen=new Set(),cues=[];
 for(const e of events){
  check(e&&typeof e.beat==="string"&&/^[a-z_]+$/.test(e.beat)&&Object.hasOwn(beats,e.beat)&&Object.hasOwn(presets,e.kind)&&finite(e.gain)&&e.gain>=.2&&e.gain<=.8,"invalid contact cue");
  const raw=beats[e.beat],at=Array.isArray(raw)&&Number.isInteger(e.index)&&e.index>=0?raw[e.index]:e.index===undefined?raw:null;
  const id=e.beat+":"+String(e.index??0);
  check(finite(at)&&at>=.15&&at+presets[e.kind].dur+.15<=duration&&!seen.has(id),"cue outside timeline or duplicate");
  seen.add(id);cues.push({id,at,kind:e.kind,gain:e.gain,end:at+presets[e.kind].dur});
 }
 cues.sort((a,b)=>a.at-b.at);for(let i=1;i<cues.length;i++)check(cues[i].at-cues[i-1].end>=.1,"contact cues need breathing room");
 const intervals=[];let prev=0;
 for(const c of cues){
  if(c.at-prev>=.25)intervals.push({id:"silence-"+c.id,start:prev,end:c.at-.1,expect:"silent"});
  const start=Math.max(0,c.at-.05),end=Math.min(duration,c.end+.05);
  intervals.push({id:c.id,start,end,expect:"audible"});prev=c.end+.1;
 }
 if(duration-prev>=.15)intervals.push({id:"tail-silence",start:prev,end:duration,expect:"silent"});
 return {duration,cues,audit:{durationSeconds:duration,audibleDbfs:-48,maxPeakDbfs:-1,cues:intervals},note:"Modeled contact cues; audible energy does not prove physical realism or creative quality."};
}
export function contactWav(plan){
 const n=Math.round(plan.duration*SR),pcm=new Float64Array(n);
 let state=17291;const rnd=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296*2-1};
 for(const c of plan.cues){
  const p=presets[c.kind],count=Math.round(p.dur*SR),start=Math.round(c.at*SR);
  let low=0,prev=0;
  for(let j=0;j<count;j++){
   const t=j/SR,attack=Math.min(1,t/.0018),tail=Math.min(1,(p.dur-t)/.012),env=attack*tail*Math.exp(-t/p.decay);
   low=.82*low+.18*rnd();const transient=low-prev;prev=low;
   const ring=Math.sin(2*Math.PI*p.freq*t)*.78+Math.sin(2*Math.PI*p.freq*1.71*t)*.22;
   pcm[start+j]+=c.gain*env*(p.noise*transient*2+(1-p.noise)*ring);
  }
 }
 const peak=pcm.reduce((m,x)=>Math.max(m,Math.abs(x)),0),scale=peak>.72?.72/peak:1;
 const wav=Buffer.alloc(44+n*2);wav.write("RIFF",0);wav.writeUInt32LE(wav.length-8,4);wav.write("WAVEfmt ",8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(SR,24);wav.writeUInt32LE(SR*2,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write("data",36);wav.writeUInt32LE(n*2,40);
 for(let i=0;i<n;i++)wav.writeInt16LE(Math.round(pcm[i]*scale*32767),44+i*2);
 return wav;
}
export async function renderContactWav(path,config){const plan=contactPlan(config);await writeFile(path,contactWav(plan),{flag:"wx"});return plan}
