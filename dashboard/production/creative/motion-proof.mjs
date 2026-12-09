import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readFile,writeFile,mkdir,stat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join,resolve} from 'node:path';
const exec=promisify(execFile), hash=b=>createHash('sha256').update(b).digest('hex');
const out=resolve(process.argv[2]||'motion-proof');
await mkdir(out,{recursive:true});
const font='/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf';
const script=['ONE ACTION.','LESS FRICTION.','BACK TO WORK.'];
const intervals=[[0,2.5],[2.5,5],[5,8]];
const input={concept:true,script,intervals,duration:8,width:720,height:1280,fps:30,brand:'monochrome synthetic study',audio:'same synthetic tone track'};
const inputHash=hash(JSON.stringify(input));
const results=[];
for(const method of ['baseline','reference-guided']){
 const filters=["drawtext=fontfile="+font+":text='CONCEPT / MOTION STUDY':fontsize=21:fontcolor=white@0.7:x=44:y=54", "drawbox=x=44:y=100:w=632:h=2:color=white@0.35:t=fill"];
 for(let i=0;i<3;i++){
  const [a,b]=intervals[i];const enable="enable='gte(t,"+a+")*lt(t,"+b+")'";
  const y=method==='baseline'?'(h-th)/2':"(h-th)/2+48*pow(max(0,1-(t-"+a+")/0.55),3)";
  const alpha=method==='baseline'?'1':"min(1,max(0,(t-"+a+")/0.32))";
  filters.push("drawtext=fontfile="+font+":text='"+script[i]+"':fontsize=64:fontcolor=white:x=(w-tw)/2:y='"+y+"':alpha='"+alpha+"':"+enable);
  filters.push("drawtext=fontfile="+font+":text='0"+(i+1)+" / 03':fontsize=22:fontcolor=white@0.65:x=44:y=h-108:"+enable);
 }
 if(method==='reference-guided')filters.push("drawbox=x=44:y=920:w=632:h=3:color=white@0.25:t=fill",...intervals.map(([a,b],i)=>"drawbox=x="+(44+i*211)+":y=920:w=208:h=3:color=white:t=fill:enable='gte(t,"+a+")*lt(t,"+b+")'"));
 const path=join(out,method+'.mp4');const start=performance.now();
 await exec('ffmpeg',['-nostdin','-v','error','-y','-f','lavfi','-i','color=c=0x181818:s=720x1280:r=30:d=8','-f','lavfi','-i','sine=frequency=110:sample_rate=48000:duration=8','-vf',filters.join(','),'-af','volume=0.12,afade=t=in:st=0:d=0.3,afade=t=out:st=7.5:d=0.5','-c:v','libx264','-preset','fast','-crf','20','-pix_fmt','yuv420p','-c:a','aac','-b:a','96k','-movflags','+faststart','-threads','2','-t','8',path],{timeout:120000});
 const seconds=(performance.now()-start)/1000;
 await exec('ffmpeg',['-nostdin','-v','error','-xerror','-i',path,'-f','null','-'],{timeout:60000});
 const probe=JSON.parse((await exec('ffprobe',['-v','error','-show_entries','format=duration:stream=codec_type,codec_name,width,height,avg_frame_rate,pix_fmt','-of','json',path])).stdout);
 const video=probe.streams.find(s=>s.codec_type==='video');const technicalPass=video?.width===720&&video?.height===1280&&video?.avg_frame_rate==='30/1'&&video?.pix_fmt==='yuv420p'&&Number(probe.format.duration)===8&&probe.streams.some(s=>s.codec_type==='audio');
 if(!technicalPass)throw Error('technical proof failed');
 results.push({method,inputHash,artifactHash:hash(await readFile(path)),bytes:(await stat(path)).size,renderSeconds:+seconds.toFixed(3),technicalPass,probe});
}
await writeFile(join(out,'report.json'),JSON.stringify({input,inputHash,results,paidApiUsd:0,realJob:false,comparisonReady:false,creativeReview:'not performed; synthetic typography only'},null,2)+'\n');
console.log(JSON.stringify(results.map(({method,bytes,renderSeconds,artifactHash,technicalPass})=>({method,bytes,renderSeconds,artifactHash,technicalPass})),null,2));
