// Real Postgres RPCs, real renderer, local file storage emulation. CI fixture only.
// No Supabase URL, API keys, hosted DB, or real product assets used.
import assert from "node:assert/strict";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {mkdtemp,writeFile,readFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {Readable} from "node:stream";
import {runProductionJob} from "../production/durable-worker-core.mjs";
import {storeProductionArtifact} from "../production/durable-artifacts.mjs";
import {verifyVideo} from "../production/recipes/verify.mjs";
if(process.env.CI!=="true"||process.env.MEDIA_QUEUE_FIXTURE!=="1"||process.env.PGHOST!=="localhost"||process.env.PGDATABASE!=="queue"||process.env.PGUSER!=="postgres"||process.env.PGPORT&&process.env.PGPORT!=="5432"||process.env.PGSERVICE||process.env.PGSERVICEFILE||process.env.PGHOSTADDR)throw Error("disposable queue CI only");
const exec=promisify(execFile);
const quote=x=>"'"+String(x).replaceAll("'","''")+"'";
const sql=async text=>(await exec("psql",["-X","-v","ON_ERROR_STOP=1","-Atq","-h","localhost","-p","5432","-U","postgres","-d","queue","-c",text],{timeout:30000})).stdout.trim();
const uid=x=>{assert.match(x,/^[0-9a-f-]{36}$/);return quote(x)+"::uuid"};
const n=x=>{assert.ok(Number.isSafeInteger(x)&&x>=0);return String(x)};
const json=async text=>JSON.parse(await sql(text));
const worker="40000000-0000-4000-8000-000000000001",jobId="50000000-0000-4000-8000-000000000004",prior="50000000-0000-4000-8000-000000000003";
assert.equal(await sql("select count(*) from production_jobs where id="+uid(prior)+" and status='succeeded'"),"1");
const owner="10000000-0000-4000-8000-000000000001",account="30000000-0000-4000-8000-000000000001";
// Prior fixture deliberately invalidated its revision. Create a fresh approved synthetic concept.
const approval=await json("set role authenticated; set \"request.jwt.claim.sub\" = "+quote(owner)+"; select public.approve_creative_opportunity("+uid(account)+",'Worker render fixture','carousel','2026-12-23','','Hook','Outline','CTA','Saves',null)");
await sql("insert into production_jobs(id,owner_id,brand_id,content_id,revision_id,kind,submission_id,specification,resource_class) select "+uid(jobId)+",owner_id,brand_id,content_id,id,'video',gen_random_uuid(),'{\"fixture\":true}','cpu' from creative_revisions where id="+uid(approval.revisionId));
const job=await json("set role service_role; select to_jsonb(public.claim_production_job("+uid(worker)+",'cpu'))");
assert.equal(job.id,jobId);
const root=await mkdtemp(join(tmpdir(),"worker-postgres-")),objects=new Map(),logs=[];
try{
 const db={
  from(table){
   if(table!=="brands")throw Error("unexpected table "+table);
   const q={select(){return q},eq(){return q},single:async()=>({data:await json("select jsonb_build_object('name',name) from brands where id="+uid(job.brand_id)+" and owner_id="+uid(job.owner_id))})};return q;
  },
  async rpc(name,p){
   assert.equal(p.job,jobId);assert.equal(p.worker,worker);assert.equal(p.fence,job.generation);
   const args=[uid(p.job),uid(p.worker),n(p.fence)];
   let query;
   if(name==="reserve_production_artifact"){
    const deps="array["+p.dependencies.map(uid).join(",")+"]::uuid[]";
    query="select to_jsonb(public.reserve_production_artifact("+[...args,uid(p.artifact),quote(p.kind),quote(p.checksum),n(p.bytes),quote(p.mime),deps,quote(JSON.stringify(p.source))+"::jsonb"].join(",")+"))";
   }else if(name==="verify_production_artifact"){
    query="select to_jsonb(public.verify_production_artifact("+[...args,uid(p.artifact),quote(p.checksum),n(p.bytes)].join(",")+"))";
   }else if(name==="complete_production_job"){
    query="select to_jsonb(public.complete_production_job("+[...args,uid(p.export_id)].join(",")+"))";
   }else if(name==="heartbeat_production_job"){
    query="select to_jsonb(public.heartbeat_production_job("+args.join(",")+"))";
   }else throw Error("unexpected RPC");
   return {data:await json("set role service_role; "+query)};
  },
  storage:{from(bucket){assert.equal(bucket,"media-engine-production");return {
   async upload(object,stream,opts){assert.equal(opts.upsert,false);assert.ok(!objects.has(object));const chunks=[];for await(const c of stream)chunks.push(c);const file=join(root,"object-"+objects.size);await writeFile(file,Buffer.concat(chunks));objects.set(object,file);await sql("insert into storage.objects(bucket_id,name) values ("+quote(bucket)+","+quote(object)+")");return{}},
   download(object){return {asStream:async()=>({data:Readable.from([await readFile(objects.get(object))])})}}
  }}}
 };
 const spec={recipe:{id:"fixture-video",version:"1"},brief:{briefId:"synthetic",claims:[]},product:{productId:"fixture"},assets:[],use:"test"};
 const recipe={implementation:()=>"ffmpeg-fixture",async run({dir,signal}){
  const path=join(dir,"export.mp4");await exec("ffmpeg",["-nostdin","-v","error","-f","lavfi","-i","testsrc2=size=128x224:rate=30:duration=2","-c:v","libx264","-pix_fmt","yuv420p",path],{signal,timeout:30000});
  const technical=await verifyVideo(path,{width:128,height:224,fps:30,minSeconds:1.9,maxSeconds:2.1});assert.equal(technical.technicalPass,true);
  return {export:{path,mime:"video/mp4"},previews:[],report:{technical,renderer:"ffmpeg-fixture"}};
 }};
 await runProductionJob(job,worker,{db,root,resolveRecipe:()=>({spec,recipe}),brandKey:x=>x,storeProductionArtifact,jobCost:()=>0,log:x=>logs.push(x)});
 assert.equal(logs.at(-1)?.event,"succeeded",JSON.stringify(logs));
 assert.equal(await sql("select status from production_jobs where id="+uid(jobId)),"succeeded");
 assert.equal(await sql("select count(*) from production_artifacts where job_id="+uid(jobId)+" and verified_at is not null"),"2");
 assert.equal(objects.size,2);
 console.log("Actual worker + FFmpeg + PostgreSQL RPCs + local storage readback passed; no PostgREST or real Supabase Storage HTTP.");
}finally{await rm(root,{recursive:true,force:true});}
