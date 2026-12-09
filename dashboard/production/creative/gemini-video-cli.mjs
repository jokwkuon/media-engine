import {readFile} from "node:fs/promises";import {preflight,observe} from "./gemini-video.mjs";
const [mode,request,root,approval,...extra]=process.argv.slice(2);
if(!["preflight","observe"].includes(mode)||!request||!root||extra.length)throw Error("Usage: node production/creative/gemini-video-cli.mjs preflight REQUEST ROOT | observe REQUEST ROOT APPROVAL (GEMINI_RECEIPT_DIR must be set)");
const req=JSON.parse(await readFile(request,"utf8"));
const result=mode==="preflight"?await preflight(root,req):await observe(root,req,JSON.parse(await readFile(approval,"utf8")));
console.log(JSON.stringify(result,null,2));
