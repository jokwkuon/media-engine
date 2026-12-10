import {exportCapabilityTrial,capabilityInputReceipt} from "./studio-bridge.mjs";
import {readFile} from "node:fs/promises";
import {probeReference,draftFromAnalysis,freezeBundle,prepareBlindReview,verifyBundle} from "./reference-intake.mjs";
const [mode,path,root,out]=process.argv.slice(2);
if(!path||!["probe","draft","freeze","verify","blind","handoff","receipt"].includes(mode))throw new Error("Usage: node production/creative/reference-intake-cli.mjs probe|draft|freeze|verify|blind|handoff|receipt INPUT.json [ASSET_ROOT] [NEW_REVIEW_DIR]");
const x=JSON.parse(await readFile(path,"utf8"));
let result;
if(mode==="receipt"){if(!root)throw Error("explicit asset root required");process.stdout.write(await capabilityInputReceipt(root,x));process.exit(0)}
if(mode==="draft")result=draftFromAnalysis(x.measurements,x.vision,x.provenance);
else if(mode==="probe"){if(!root||!Array.isArray(x.entries))throw new Error("explicit root and entries required");result=[];for(const e of x.entries){try{result.push(await probeReference(root,e))}catch(err){result.push({id:e?.id,status:"failed",error:String(err.message).slice(0,300)})}}}
else {if(!root)throw new Error("explicit asset root required");if(mode==="handoff")result=await exportCapabilityTrial(root,x);else if(mode==="freeze")result=await freezeBundle(root,x);else if(mode==="verify")result={valid:await verifyBundle(root,x)};else {if(!out)throw new Error("new review directory required");result=await prepareBlindReview(root,x.plan,x.runs,out)}}
console.log(JSON.stringify(result,null,2));
