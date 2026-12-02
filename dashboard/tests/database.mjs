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

await db.exec("reset role");
const dummy = JSON.stringify({
  access_token: "encrypted-access", refresh_token: "encrypted-refresh",
  access_expires_at: "2026-12-03T00:00:00Z", refresh_expires_at: "2027-03-03T00:00:00Z",
});
const connect = async (brandId, stableId, username, target = null, lease = null) =>
  (await db.query("select connect_tiktok($1,$2,$3,'sandbox',$4,$5,$6,$7) as id",
    [owner, brandId, target, JSON.stringify({ open_id: stableId, username }), ["user.info.basic"], dummy, lease])).rows[0].id;
const tiktokMain = await connect(brand, "tiktok-open-main", "fixture");
const tiktokNetwork = await connect(otherBrand, "tiktok-open-network", "gymnetwork");
assert.notEqual(tiktokMain, account, "An existing username alone never links a legacy account");
assert.notEqual(tiktokMain, tiktokNetwork);
const reconnectLease = "60000000-0000-4000-8000-000000000003";
await db.query("update social_connections set lock_id=$1,lock_until=now()+interval '90 seconds' where account_id=$2", [reconnectLease,tiktokMain]);
assert.equal(await connect(brand, "tiktok-open-main", "renamed", tiktokMain, reconnectLease), tiktokMain);
await assert.rejects(connect(otherBrand, "tiktok-open-main", "renamed"));
await assert.rejects(connect(brand, "tiktok-open-network", "gymnetwork", tiktokMain));

const leaseOne = "60000000-0000-4000-8000-000000000001";
const leaseTwo = "60000000-0000-4000-8000-000000000002";
const acquire = lease => db.query(`
  update public.social_connections set lock_id=$1, lock_until=now()+interval '90 seconds'
  where account_id=$2 and (lock_until is null or lock_until < now()) returning account_id
`, [lease, tiktokMain]);
const contenders = await Promise.all([acquire(leaseOne), acquire(leaseTwo)]);
assert.deepEqual(contenders.map(result => result.rows.length), [1, 0]);
const rotate = async lease => (await db.query("select store_tiktok_credentials($1,$2,$3,$4) as saved",
  [tiktokMain, lease, ["user.info.basic", "video.list"], dummy.replace("encrypted-refresh", "rotated-refresh")])).rows[0].saved;
assert.equal(await rotate(leaseTwo), false);
assert.equal(await rotate(leaseOne), true);
assert.equal((await db.query("select refresh_token from social_credentials where account_id=$1", [tiktokMain])).rows[0].refresh_token, "rotated-refresh");
assert.equal((await db.query("select refresh_token from social_credentials where account_id=$1", [tiktokNetwork])).rows[0].refresh_token, "encrypted-refresh");

const imported = async () => (await db.query(`
  insert into marketing_posts(owner_id,account_id,title,format,status,published_at,platform_content_id)
  values ($1,$2,'Fixture','short_video','published',now(),'video-id')
  on conflict (account_id,platform_content_id) do update set title=excluded.title returning id
`,[owner,tiktokMain])).rows[0].id;
const importedId = await imported();
assert.equal(await imported(), importedId);
const [draftOne, draftTwo] = (await db.query(`
  insert into marketing_posts(owner_id,account_id,title,format) values
  ($1,$2,'Video A','short_video'), ($1,$2,'Video B','short_video') returning id
`,[owner,tiktokMain])).rows;
const reserve = draft => db.query("insert into social_publications(post_id,owner_id,account_id,mode,fingerprint,caption) values ($1,$2,$3,'direct','same-media','Caption')",
  [draft.id, owner, tiktokMain]);
await reserve(draftOne);
await assert.rejects(reserve(draftOne), {code: "23505"});
await assert.rejects(reserve(draftTwo), {code: "23505"});

await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub','${owner}',false);`);
assert.equal((await db.query("select account_id,scopes from social_connections")).rows.length, 2);
await assert.rejects(db.query("select * from social_credentials"), {code: "42501"});
await assert.rejects(db.query("select * from social_oauth_attempts"), {code: "42501"});
await assert.rejects(db.query("select platform_account_id from social_connections"), {code: "42501"});
await assert.rejects(db.query("select publish_id from social_publications"), {code: "42501"});
await assert.rejects(db.query("update social_connections set status='connected'"), {code: "42501"});
await db.query("select set_config('request.jwt.claim.sub',$1,false)", [other]);
assert.equal((await db.query("select account_id from social_connections")).rows.length, 0);
assert.equal((await db.query("select post_id from social_publications")).rows.length, 0);
await db.exec("reset role; set role anon;");
await assert.rejects(db.query("select account_id from social_connections"), {code: "42501"});
console.log("TikTok stable identity, brand and owner separation, credential rotation/lease, import and delivery deduplication, and RLS checks passed");

await db.close();
