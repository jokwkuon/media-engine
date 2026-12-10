// Real encoded test: three typographic beats, original action-tied sound and deliberate silence.
import {execFile} from "node:child_process";import {promisify} from "node:util";import {mkdir,writeFile} from "node:fs/promises";import {join,resolve} from "node:path";import assert from "node:assert/strict";
import {renderContactWav} from "./contact-sound.mjs";import {auditAudioFile} from "./audio-cue-audit.mjs";import {verifyVideo,contactSheet} from "../recipes/verify.mjs";
if(process.env.CI!=="true"||!process.argv[2])throw Error("private synthetic CI only");
const root=resolve(process.argv[2]);await mkdir(root,{mode:0o700});const ff=async args=>promisify(execFile)("ffmpeg",["-nostdin","-v","error",...args],{timeout:120000,maxBuffer:4<<20});
const plan=await renderContactWav(join(root,"contact.wav"),{duration:6,beats:{hits:[.8,2.8,4.8]},events:[{beat:"hits",index:0,kind:"tap",gain:.55},{beat:"hits",index:1,kind:"settle",gain:.65},{beat:"hits",index:2,kind:"commit",gain:.65}]});
const font="/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",filters=["drawtext=fontfile="+font+":text='STUDIO / ORIGINAL MOTION STUDY':fontsize=23:fontcolor=white@0.6:x=52:y=64"];
for(const [i,[word,at]] of [["CAPTURE.",.8],["REVIEW.",2.8],["KEEP IT.",4.8]].entries()){
 const a=at,b=i===2?6:at+2;
 filters.push("drawtext=fontfile="+font+":text='"+word+"':fontsize=70:fontcolor=white:x=(w-tw)/2:y='(h-th)/2+24*pow(max(0,1-(t-"+a+")/.3),3)':enable='gte(t,"+a+")*lt(t,"+b+")'");
 filters.push("drawbox=x=52:y=970:w="+(i+1)*204+":h=3:color=white@0.85:t=fill:enable='gte(t,"+a+")*lt(t,"+b+")'");
}
await ff(["-f","lavfi","-i","color=c=0x151719:s=720x1280:r=30:d=6","-i",join(root,"contact.wav"),"-vf",filters.join(","),"-c:v","libx264","-threads","2","-pix_fmt","yuv420p","-c:a","aac","-b:a","192k","-t","6",join(root,"contact-motion.mp4")]);
const report=await auditAudioFile(root,{path:"contact-motion.mp4",source:"Original synthetic motion test",permission:"Studio-owned original code",allowedUse:"private-study"},plan.audit);assert.equal(report.status,"energy-check-passed",JSON.stringify(report.findings));
const technical=await verifyVideo(join(root,"contact-motion.mp4"),{width:720,height:1280,fps:30,minSeconds:5.95,maxSeconds:6.05});assert.equal(technical.technicalPass,true);assert.ok(technical.loudness.truePeakDbtp<=-1);
await contactSheet(join(root,"contact-motion.mp4"),join(root,"contact-sheet.jpg"),3,2);
await writeFile(join(root,"report.json"),JSON.stringify({synthetic:true,realJob:false,productionAuthorized:false,creativeAccepted:false,plan,audio:report,technical,paidApiUsd:0},null,2)+"\n");
console.log("Original sparse contact palette encoded and verified; no claimed creative acceptance.");
