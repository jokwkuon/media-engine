import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";

// Use a disposable Supabase CLI project initialized outside the hosted workspace.
const directory = process.env.MEDIA_ENGINE_SUPABASE_WORKDIR;
assert.ok(directory, "Set MEDIA_ENGINE_SUPABASE_WORKDIR to a disposable Supabase CLI project");
const count = Number(process.argv.find(arg=>arg.startsWith("--count="))?.slice(8) || 3);
assert.ok(count === 3 || count === 5, "Pass --count=3 or --count=5");
const config = JSON.parse(execFileSync("npx",["--yes","supabase","status","-o","json"],{cwd:directory,stdio:["ignore","pipe","ignore"]}));
const base = config.API_URL;
assert.ok(base, "Start the disposable Supabase stack first");
assert.ok(["localhost","127.0.0.1"].includes(new URL(base).hostname),"Expected isolated local Supabase");
const key = config.PUBLISHABLE_KEY || config.ANON_KEY;
const admin = config.SERVICE_ROLE_KEY;
assert.ok(key && admin,"Expected local Supabase test keys");

async function req(path,{token,key:requestKey=key,method="GET",body,content="application/json",server=base}={}) {
  const headers = {apikey:requestKey, "Content-Type":content,Prefer:"return=representation",...(token?{Authorization:"Bearer "+token}:{})};
  const response = await fetch(server+path,{method,headers,body:body===undefined?undefined:content==="application/json"?JSON.stringify(body):body,signal:AbortSignal.timeout(server===base?15000:240000)});
  const data = response.headers.get("content-type")?.includes("application/json") ? await response.json() : await response.arrayBuffer();
  return {ok:response.ok,status:response.status,data};
}
function ok(result, operation) {
  assert.ok(result.ok,operation+" returned HTTP "+result.status+" ("+(result.data?.code || result.data?.error_code || "")+")");
  return result.data;
}
async function user(label) {
  const email = label+"-"+crypto.randomUUID()+"@example.test",password=crypto.randomUUID();
  const account=ok(await req("/auth/v1/admin/users",{token:admin,key:admin,method:"POST",body:{email,password,email_confirm:true}}),"Create isolated user");
  const session=ok(await req("/auth/v1/token?grant_type=password",{method:"POST",body:{email,password}}),"Password sign-in");
  return {id:account.id,token:session.access_token};
}
async function insert(table,token,body) {
  return ok(await req("/rest/v1/"+table,{token,method:"POST",body}),"Insert "+table)[0];
}
const owner=await user("author"), outsider=await user("outsider");
const brand=await insert("brands",owner.token,{name:"FitWithJim",audience:"Lifters who track strength training",identity:{tone:"Concrete and practical"}});
const otherBrand=await insert("brands",owner.token,{name:"DailyGym",audience:"Independent fitness readers"});
const account=await insert("social_accounts",owner.token,{brand_id:brand.id,platform:"tiktok",handle:"fixture",content_style:"Gym-floor visual sketches"});
await insert("social_accounts",owner.token,{brand_id:brand.id,platform:"instagram",handle:"secondfixture"});
const research=await insert("research_library",owner.token,{brand_id:brand.id,kind:"format",source_key:"fixture-one",title:"Short training moments",description:"Use a visible training ritual as a turning point.",hook:"A training prop reveals a specific problem.",source:"Local acceptance fixture",source_url:"https://example.test/research"});
const denied=ok(await req("/rest/v1/research_library",{token:outsider.token}),"RLS owner scoping");
assert.equal(denied.length,0);
assert.ok(!(await req("/rest/v1/research_library")).ok,"Expected anonymous research read denied");

const port=process.env.SUPABASE_TEST_DASHBOARD_PORT || "3387";
const appUrl="http://127.0.0.1:"+port;
const app=spawn(process.execPath,["node_modules/next/dist/bin/next","dev","--hostname","127.0.0.1","--port",port],{
  stdio:["ignore","pipe","pipe"],
  env:{...process.env,NEXT_PUBLIC_SUPABASE_URL:base,NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:key,MEDIA_ENGINE_PLANNER_TEST:"ollama"},
});
let logs="";
for(const output of [app.stdout,app.stderr])output.on("data",chunk=>{logs=(logs+chunk).slice(-6000)});
try {
  for(let i=0;i<120&&!logs.includes("Ready");i++){
    if(app.exitCode!==null)throw Error("Next stopped before startup");
    await delay(500);
  }
  const request={brandId:brand.id,mode:"planning",question:"Create "+count+" original TikTok ideas for the FitWithJim waitlist. Give visually distinct scenarios.",count,researchIds:[research.id],startDate:"2026-12-01",endDate:"2026-12-31"};
  const plan=ok(await req("/api/intelligence",{server:appUrl,method:"POST",token:owner.token,body:request}),"Real Ollama plan");
  assert.equal(plan.status,"complete",JSON.stringify({accepted:plan.proposals.length,rejections:plan.rejections}));
  assert.equal(plan.proposals.length,count);
  assert.equal(plan.includedEvidence.creativeInspiration[0].id,research.id);
  assert.ok(plan.proposals.every(p=>p.accountId===account.id));
  console.log("Real Ollama returned "+count+" TikTok proposals using evidence read from Supabase under an isolated signed-in user in "+plan.durationMs+" ms");
  const inaccessible=await req("/api/intelligence",{server:appUrl,method:"POST",token:outsider.token,body:request});
  assert.equal(inaccessible.status,404);
  const approve=token=>req("/api/intelligence/approve",{server:appUrl,method:"POST",token,body:plan.proposals[0]});
  assert.equal((await approve(outsider.token)).status,404);
  const [first,second]=await Promise.all([approve(owner.token),approve(owner.token)]);
  const a=ok(first,"Approval 1"),b=ok(second,"Approval 2");
  assert.equal(a.id,b.id);
  assert.deepEqual([first.status,second.status].sort(),[200,201]);
  const drafts=ok(await req("/rest/v1/marketing_posts",{token:owner.token}),"Calendar retrieval");
  assert.equal(drafts.length,1);
  assert.equal(drafts[0].id,a.id);
  const filename="fixture.png";
  const path=owner.id+"/"+brand.id+"/"+filename;
  const png=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC","base64");
  ok(await req("/storage/v1/object/media-engine-assets/"+path,{method:"POST",token:owner.token,body:png,content:"image/png"}),"Private asset upload");
  const asset=await req("/storage/v1/object/authenticated/media-engine-assets/"+path,{token:owner.token});
  assert.ok(asset.ok);
  assert.deepEqual(Buffer.from(asset.data),png);
  const deniedAsset=await req("/storage/v1/object/authenticated/media-engine-assets/"+path,{token:outsider.token});
  assert.ok(!deniedAsset.ok);
  const layer={id:crypto.randomUUID(),kind:"image",x:0,y:0,w:1080,h:1920,color:"#ffffff",text:"",fontSize:90,align:"center",weight:700,asset:filename};
  const document={brand_id:brand.id,source_account_id:account.id,source_post_id:a.id,title:"Local fixture",format:"vertical",slides:[{id:crypto.randomUUID(),background:"#18191b",layers:[layer]}]};
  const crossBrand=await req("/rest/v1/slide_projects",{token:owner.token,method:"POST",body:{...document,brand_id:otherBrand.id}});
  // Canonical binding checks the approval before the foreign key runs.
  assert.equal(crossBrand.status,400,JSON.stringify(crossBrand.data));
  assert.equal(crossBrand.data.code,"23514");
  assert.equal(crossBrand.data.message,"Renew concept approval before starting a slide project");
  const project=await insert("slide_projects",owner.token,document);
  assert.ok(a.revisionId,"Expected a canonical creative revision");
  assert.equal(project.creative_revision_id,a.revisionId);
  const saved=ok(await req("/rest/v1/slide_projects?id=eq."+project.id+"&revision=eq.1",{token:owner.token,method:"PATCH",body:{title:"Saved fixture",revision:2}}),"Editor save");
  assert.equal(saved[0].revision,2);
  const stale=ok(await req("/rest/v1/slide_projects?id=eq."+project.id+"&revision=eq.1",{token:owner.token,method:"PATCH",body:{title:"Stale",revision:2}}),"Stale revision request");
  assert.equal(stale.length,0);
  const otherProjects=ok(await req("/rest/v1/slide_projects",{token:outsider.token}),"Cross-owner slideshow query");
  assert.equal(otherProjects.length,0);
  console.log("Two REST approvals created one draft. Cross-owner approval and reads, cross-brand slideshow links, stale saves, and cross-owner Storage reads were denied.");
} catch (error) {
  console.error(logs);
  throw error;
} finally {
  app.kill("SIGTERM");
}
