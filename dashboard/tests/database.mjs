import {PGlite} from "@electric-sql/pglite";
import {readFile,readdir} from "node:fs/promises";
import assert from "node:assert/strict";
const db = new PGlite();
await db.exec(`
 create role anon;
 create role authenticated;
 create role service_role;
 create schema auth;
 create schema storage;
 create table auth.users(id uuid primary key);
 create function auth.uid() returns uuid language sql stable
  as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 grant usage on schema auth, storage to authenticated, anon;
 create table storage.buckets(id text primary key, name text, public boolean, file_size_limit int, allowed_mime_types text[]);
 create table storage.objects(id uuid default gen_random_uuid(), bucket_id text, name text);
 create function storage.foldername(text) returns text[] language sql immutable
  as $$select (string_to_array($1,'/'))[1:cardinality(string_to_array($1,'/'))-1]$$;
 alter table storage.objects enable row level security;
 grant select,insert,delete on storage.objects to authenticated;
`);
const paths = (await readdir("../supabase/migrations")).sort().map(f=>"../supabase/migrations/"+f);
for (const path of paths) {
  await db.exec(await readFile(path,"utf8"));
  console.log("Replayed "+path.split("/").at(-1));
}
const owner="10000000-0000-4000-8000-000000000001", other="10000000-0000-4000-8000-000000000002";
const brand="20000000-0000-4000-8000-000000000001", otherBrand="20000000-0000-4000-8000-000000000002";
const account="30000000-0000-4000-8000-000000000001", otherAccount="30000000-0000-4000-8000-000000000002";
await db.exec(`insert into auth.users values ('${owner}'),('${other}');
 insert into public.brands(id,owner_id,name) values ('${brand}','${owner}','FitWithJim'),('${otherBrand}','${owner}','DailyGym');
 insert into public.social_accounts(id,owner_id,brand_id,platform,handle) values
  ('${account}','${owner}','${brand}','tiktok','fixture'),('${otherAccount}','${owner}','${otherBrand}','instagram','fixture');
 set role authenticated;
 select set_config('request.jwt.claim.sub','${owner}',false);`);
const approve = async (id=account, date="2026-12-01", title="Gym bag") =>
 (await db.query("select approve_content_proposal($1,$2,'short_video',$3,'','Hook','Outline','CTA','Metric') as result",[id,title,date])).rows[0].result;
const first=await approve(), retry=await approve(account,"2026-12-01"," GYM--BAG! ");
assert.equal(first.alreadyAdded,false);
assert.deepEqual(retry,{id:first.id,alreadyAdded:true});
assert.notEqual((await approve(otherAccount)).id,first.id);
assert.notEqual((await approve(account,"2026-12-02")).id,first.id);
await assert.rejects(db.query("insert into public.marketing_posts(account_id,title,format,planned_date) values ($1,'Gym bag','image','2026-12-01')",[account]),{code:"23505"});
const createSlide = id => db.query("insert into public.slide_projects(brand_id,title,format,slides,source_account_id,source_post_id) values ($1,'Draft','vertical',$4,$2,$3) returning id",[id,account,first.id,JSON.stringify([{id:account,background:'#18191b',layers:[]}])]);
await assert.rejects(db.query("insert into public.slide_projects(brand_id,title,format,slides) values ($1,'Invalid','vertical','[{}]')",[brand]),{code:"23514"});
await assert.rejects(createSlide(otherBrand),{code:"23503"});
const slide=(await createSlide(brand)).rows[0].id;
await db.query("update public.marketing_posts set status='cancelled' where id=$1",[first.id]);
assert.notEqual((await approve()).id,first.id);
await db.query("delete from public.marketing_posts where id=$1",[first.id]);
assert.equal((await db.query("select source_post_id from public.slide_projects where id=$1",[slide])).rows[0].source_post_id,null);
await db.query("insert into storage.objects(bucket_id,name) values ('media-engine-assets',$1)",[owner+"/"+brand+"/fixture.png"]);
await db.query("select set_config('request.jwt.claim.sub',$1,false)",[other]);
await assert.rejects(approve(),{code:"P0002"});
assert.equal((await db.query("select id from public.slide_projects")).rows.length,0);
assert.equal((await db.query("select id from storage.objects")).rows.length,0);
await assert.rejects(db.query("insert into storage.objects(bucket_id,name) values ('media-engine-assets',$1)",[owner+"/"+brand+"/denied.png"]),{code:"42501"});
console.log("Approval retry, recurrence, adaptation, cancellation, direct insert, source FK and cross-owner RLS checks passed");
await db.exec(`
 reset role;
 insert into public.content_items(id,owner_id,brand_id,title) values ('${slide}','${owner}','${brand}','Video fixture');
 insert into public.production_jobs(id,owner_id,brand_id,content_id,kind)
 values ('${slide}','${owner}','${brand}','${slide}','video');
 insert into public.production_assets(owner_id,brand_id,id,source,creator,license,version,rights)
 values ('${owner}','${brand}','${slide}','local fixture','test','original','1','{}');
 insert into public.production_revisions(owner_id,brand_id,job_id,revision,manifest)
 values ('${owner}','${brand}','${slide}',repeat('a',64),'{}');
 insert into public.production_revision_assets(owner_id,brand_id,job_id,revision,asset_id)
 values ('${owner}','${brand}','${slide}',repeat('a',64),'${slide}');
`);
await assert.rejects(db.query("delete from public.production_assets where id=$1",[slide]),{code:"23503"});
await assert.rejects(db.query(`insert into public.production_revision_assets
  values ($1,$2,$3,repeat('a',64),$3)`,[owner,otherBrand,slide]),{code:"23503"});
await db.exec("set role authenticated");
assert.equal((await db.query("select id from public.production_assets")).rows.length,0);
await db.query("select set_config('request.jwt.claim.sub',$1,false)",[owner]);
assert.equal((await db.query("select id from public.production_assets")).rows.length,1);
await assert.rejects(db.query("delete from public.production_assets where id=$1",[slide]),{code:"42501"});
console.log("Production provenance owner scope and referenced asset protection passed");
await db.close();
