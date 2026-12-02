"use client";
import {useState,type FormEvent} from "react";
import type {Account} from "../lib/workspace-client";
async function command(token:string,body:object|FormData){
 const form=body instanceof FormData;
 const r=await fetch("/api/social/facebook",{method:"POST",headers:{Authorization:"Bearer "+token,...(form?{}:{"Content-Type":"application/json"})},body:form?body:JSON.stringify(body)});
 const result=await r.json();
 if(!r.ok) throw new Error(result.error||"Facebook request failed.");
 return result;
}
export function FacebookAccounts({token,accounts,refresh}:{token:string;accounts:Account[];refresh:()=>Promise<void>}){
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(""),[cursor,setCursor]=useState<string|null>(null);
 const account=accounts.find(a=>a.platform==="facebook"&&a.handle.toLowerCase()==="gymscience");
 if(!account)return null;
 async function work(action:string){
  setBusy(true);setMessage("");
  try{
   const r=await command(token,{action,accountId:account!.id,...(action==="sync"&&cursor?{cursor}:{})});
   if(action==="sync"){setCursor(r.cursor??null);setMessage(r.count+" Facebook posts synchronized."+(!r.insightsAvailable?" Detailed insights unavailable.":"")+(r.more?" More posts available.":""));}
   else setMessage("Verified "+r.name+". Followers: "+(r.followers??"unavailable"));
   await refresh();
  }catch(e){setMessage(e instanceof Error?e.message:"Facebook request failed.");}finally{setBusy(false);}
 }
 return <section className="panel"><h2>Facebook · GymScience</h2><p>Server-configured Page token. No OAuth required. Views and unique viewers come from Meta when available; likes are total reactions.</p><div className="toolbar-actions"><button disabled={busy} onClick={()=>void work("verify")}>Verify account</button><button disabled={busy} onClick={()=>void work("sync")}>{cursor?"Sync next page":"Sync analytics"}</button></div>{message&&<p role="status">{message}</p>}</section>;
}
export function FacebookPublish({token,post,accountLabel,reload}:{token:string;post:{id:string;account_id:string;format:string;status:string;caption?:string|null};accountLabel:string;reload:()=>Promise<void>}){
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(""),[job,setJob]=useState("");
 async function work(action:string,e?:FormEvent<HTMLFormElement>){
  e?.preventDefault();setBusy(true);setMessage("");
  try{
   const payload={action,postId:post.id,accountId:post.account_id};
   const body=e?new FormData(e.currentTarget):null;
   if(body)Object.entries(payload).forEach(([k,v])=>body.set(k,v));
   const r=await command(token,body??payload);setJob(r.status);setMessage("Facebook status: "+r.status);await reload();
  }catch(err){setMessage(err instanceof Error?err.message:"Facebook request failed.");}finally{setBusy(false);}
 }
 return <section className="panel"><h3>Facebook delivery</h3><p>{accountLabel}</p><button disabled={busy} onClick={()=>void work("status")}>Check status</button>{message&&<p role="status">{message}</p>}{["draft","scheduled"].includes(post.status)&&(!job||job==="not_submitted")&&<form onSubmit={e=>void work("publish",e)} onChange={e=>{const c=e.currentTarget.elements.namedItem("consent");if(c instanceof HTMLInputElement&&e.nativeEvent.target!==c)c.checked=false;}}>
 <label>Caption<textarea name="caption" maxLength={2200} defaultValue={post.caption??""}/></label>
 {post.format!=="text"&&<label>Rendered file<input name="file" type="file" required accept={post.format==="short_video"?"video/mp4":"image/jpeg,image/png"}/></label>}
 <label><input type="checkbox" name="consent" value="yes" required/> I approve public posting to this Facebook Page.</label>
 <button className="primary" disabled={busy}>Publish to Facebook</button></form>}</section>;
}
