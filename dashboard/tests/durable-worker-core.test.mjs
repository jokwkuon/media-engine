import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,writeFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {Readable} from "node:stream";
import {createHash} from "node:crypto";
import {runProductionJob} from "../production/durable-worker-core.mjs";
import {storeProductionArtifact} from "../production/durable-artifacts.mjs";
async function fixture(t,{corrupt=false,stop=false,cancel=false,completeUnknown=false}={}){
 const root=await mkdtemp(join(tmpdir(),"worker-core-"));t.after(()=>rm(root,{recursive:true,force:true}));
 const events=[],objects=new Map(),verified=new Map(),reserved=new Map(),logs=[],abort=new AbortController();
 const job={id:"job",owner_id:"owner",brand_id:"brand",generation:2,specification:{fixture:true}};
 const db={from(table){if(table==="brands"){const q={select(){return q},eq(){return q},single:async()=>({data:{name:"fixture"}})};return q}
 const q={update(){events.push("update");return q},eq(){return q},is(){return q},gt(){return q},then(resolve){return Promise.resolve({}).then(resolve)}};return q},
 async rpc(name,p){events.push(name);assert.equal(p.fence,2);
 if(name==="heartbeat_production_job")return {data:!cancel};
 if(name==="acknowledge_production_cancellation")return {data:cancel};
 if(name==="reserve_production_artifact"){reserved.set(p.artifact,p);return {data:{object_path:p.artifact}}}
 if(name==="verify_production_artifact"){const r=reserved.get(p.artifact);assert.equal(r.checksum,p.checksum);assert.equal(r.bytes,p.bytes);const data={id:p.artifact,verified_at:"fixture",sha256:p.checksum,byte_count:p.bytes};verified.set(p.artifact,data);return{data}}
 if(name==="complete_production_job"){if(completeUnknown)return {data:null,error:{code:"NETWORK"}};assert.ok(verified.has(p.export_id));assert.equal(reserved.get(p.export_id).dependencies.length,2);return{data:true}}
 throw Error("unexpected "+name);
 },storage:{from(){return {async upload(path,stream){const chunks=[];for await(const b of stream)chunks.push(b);objects.set(path,Buffer.concat(chunks));return{}},download(path){return{asStream:async()=>({data:Readable.from([corrupt?Buffer.from("bad"):objects.get(path)])})}}}}}};
 const spec={recipe:{id:"fixture"},brief:{briefId:"b",claims:[]},product:{},assets:[],use:"test"};
 const recipe={implementation:()=>"fixture",async run({dir,signal}){const preview=join(dir,"preview.txt"),file=join(dir,"export.txt");await writeFile(preview,"preview");await writeFile(file,"actual fixture bytes");if(stop)abort.abort(new Error("WORKER_SHUTDOWN"));return {previews:[{path:preview,mime:"text/plain",role:"fixture"}],export:{path:file,mime:"text/plain"},report:{technical:{pass:true},renderer:"fixture"}}}};
 await runProductionJob(job,"worker",{db,root,resolveRecipe:()=>({spec,recipe}),brandKey:x=>x,storeProductionArtifact,jobCost:()=>0,log:x=>logs.push(x),abort,isStopping:()=>stop});
 return {events,verified,logs};
}
test("worker core executes recipe, real byte upload/readback and fenced completion with storage/RPC stubs",async t=>{const r=await fixture(t);assert.equal(r.verified.size,3);assert.ok(r.events.includes("complete_production_job"));assert.equal(r.logs.at(-1).event,"succeeded")});
test("corrupt storage and shutdown never complete",async t=>{const a=await fixture(t,{corrupt:true});assert.ok(!a.events.includes("complete_production_job"));const b=await fixture(t,{stop:true});assert.equal(b.verified.size,0);assert.ok(!b.events.includes("complete_production_job"))});

test("preflight cancellation never starts recipe and acknowledges exact fence",async t=>{
 const r=await fixture(t,{cancel:true});assert.equal(r.verified.size,0);
 assert.deepEqual(r.events,["heartbeat_production_job","acknowledge_production_cancellation"]);
 assert.equal(r.logs.at(-1).event,"cancelled");
});
test("uncertain completion is never overwritten as failed",async t=>{
 const r=await fixture(t,{completeUnknown:true});assert.ok(r.events.includes("complete_production_job"));
 assert.ok(!r.events.includes("update"));assert.equal(r.logs.at(-1).code,"COMPLETE_FAILED");
});
