import {PGlite} from "@electric-sql/pglite";
import {readFile,readdir} from "node:fs/promises";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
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
const newDraft = await approve();
assert.notEqual(newDraft.id,first.id);
assert.equal((await db.query("select approved_at from marketing_posts where id=$1", [newDraft.id])).rows[0].approved_at, null);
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

// Canonical opportunity approval keeps the shown observation and immutable concept.
await db.exec("reset role");
const sourceId = "60000000-0000-4000-8000-000000000001";
await db.query(`insert into public.competitor_observations
  (id,owner_id,brand_id,competitor,platform,post_url,caption,views,likes,observed_at,source)
  values ($1,$2,$3,'Source creator','tiktok','https://example.test/source','Observed caption',801,42,'2026-12-01T00:00:00Z','Manual')`,
[sourceId, owner, brand]);
await db.exec("set role authenticated");
await db.query("select set_config('request.jwt.claim.sub',$1,false)", [owner]);
const opportunity = {
  id: crypto.randomUUID(), sourceId, observedAt: "2026-12-01T00:00:00Z", url: "https://example.test/source",
  views: 801, likes: 42, caption: "Observed caption", source: "Manual", creator: "Source creator",
  rationale: "Clear visual contrast", feasibility: "Shoot using existing approved footage",
};
const canonical = async (candidate=opportunity, hook="Show the contrast", target=account, date="2026-12-18") =>
  (await db.query("select public.approve_creative_opportunity($1,'Canonical slot','carousel',$2,'',$3,'Show the comparison','Save this','Saves',$4::jsonb) as result",
    [target, date, hook, candidate === null ? null : JSON.stringify(candidate)])).rows[0].result;
const approvals = await Promise.all([canonical(),canonical()]);
assert.equal(approvals[0].revisionId, approvals[1].revisionId);
assert.equal(approvals[0].contentId, approvals[1].contentId);
assert.deepEqual(approvals.map(result => result.alreadyAdded).sort(), [false,true]);
const approved = approvals[0];
const revision = async id => (await db.query("select * from public.creative_revisions where id=$1",[id])).rows[0];
const saved = await revision(approved.revisionId);
assert.equal(saved.evidence.id, sourceId);
assert.equal(saved.evidence.platform, "tiktok");
assert.equal(saved.evidence.views, 801);
assert.equal(saved.evidence.url, opportunity.url);
assert.equal(saved.brief.rationale, opportunity.rationale);
assert.equal(saved.brief.feasibility, opportunity.feasibility);
assert.equal(saved.brief.hook, "Show the contrast");
assert.equal(saved.serialization_version, 2);
assert.equal(createHash("sha256").update(saved.serialized_inputs, "utf8").digest("hex"), saved.input_sha256);
assert.deepEqual(JSON.parse(saved.serialized_inputs), {
  serializationVersion: 2, brandId: brand, accountId: account, opportunityId: opportunity.id,
  caption: null, script: "", brief: saved.brief, evidence: saved.evidence,
  constraints: null, playbookVersion: null,
});
const manual = (await db.query(`insert into public.marketing_posts(account_id,title,format,approved_at,creative_epoch)
  values ($1,'Manual insert','image',now(),99) returning approved_at, creative_epoch`, [account])).rows[0];
assert.deepEqual(manual, { approved_at: null, creative_epoch: 0 });
await assert.rejects(canonical({...opportunity,id:crypto.randomUUID()}), {code:"23505"});
await assert.rejects(canonical({...opportunity,id:crypto.randomUUID(),views:799}), {code:"23505"});
await assert.rejects(canonical({...opportunity,id:crypto.randomUUID()}, undefined, otherAccount), {code:"P0002"});
await assert.rejects(db.query("update public.creative_revisions set brief='{}' where id=$1",[saved.id]), {code:"42501"});
await db.query("update public.marketing_posts set planned_date='2026-12-19' where id=$1",[approved.id]);
const calendar = async () => (await db.query("select approved_at,creative_epoch from public.marketing_posts where id=$1",[approved.id])).rows[0];
assert.equal((await calendar()).creative_epoch, saved.creative_epoch);
assert.ok((await calendar()).approved_at);
await db.query("update public.marketing_posts set hook='Changed material input',creative_epoch=0 where id=$1",[approved.id]);
assert.equal((await calendar()).approved_at,null);
await db.query("update public.marketing_posts set approved_at=now() where id=$1",[approved.id]);
assert.equal((await calendar()).approved_at,null);
assert.notEqual((await calendar()).creative_epoch,saved.creative_epoch);
await assert.rejects(canonical(),{code:"23505"});
const child = await canonical({...opportunity,id:crypto.randomUUID()}, "Revised contrast", account, "2026-12-19");
assert.equal(child.contentId,approved.contentId);
assert.equal((await revision(child.revisionId)).parent_revision_id,saved.id);
assert.notEqual((await revision(child.revisionId)).input_sha256,saved.input_sha256);
assert.deepEqual((await revision(saved.id)).brief,saved.brief);

await assert.rejects(db.query("update public.content_items set script='Unreviewed script' where id=$1",[approved.contentId]),{code:"23514"});
const project = (await db.query(`insert into public.slide_projects(brand_id,title,format,slides,source_account_id,source_post_id)
  values ($1,'Canonical slides','vertical',$4,$2,$3) returning creative_revision_id`,
  [brand,account,child.id,JSON.stringify([{id:account,background:"#18191b",layers:[]}])])).rows[0];
assert.equal(project.creative_revision_id,child.revisionId);
await db.query("update public.marketing_posts set campaign='Different campaign' where id=$1", [approved.id]);
assert.equal((await calendar()).approved_at, null);

const facebookAccount = "30000000-0000-4000-8000-000000000010";
const crossSource = "60000000-0000-4000-8000-000000000010";
const otherBrandSource = "60000000-0000-4000-8000-000000000011";
await db.query("insert into public.social_accounts(id,owner_id,brand_id,platform,handle) values ($1,$2,$3,'facebook','fitwithjim.2026')", [facebookAccount, owner, brand]);
await db.query(`insert into public.competitor_observations
  (id,owner_id,brand_id,competitor,platform,post_url,caption,views,likes,saves,observed_at,source)
  values ($1,$2,$3,'Cross creator','x','https://example.test/cross','Format shown as a short thread',900,70,4,'2026-12-02T00:00:00Z','Manual')`,
[crossSource, owner, brand]);
await db.query(`insert into public.competitor_observations
  (id,owner_id,brand_id,competitor,platform,post_url,caption,views,likes,observed_at,source)
  values ($1,$2,$3,'DailyGym creator','tiktok','https://example.test/other-brand','Other brand caption',11,2,'2026-12-02T00:00:00Z','Manual')`,
[otherBrandSource, owner, otherBrand]);
const crossOpportunity = {
  id: crypto.randomUUID(), sourceId: crossSource, observedAt: "2026-12-02T00:00:00Z", url: "https://example.test/cross",
  views: 900, likes: 70, caption: "Format shown as a short thread", source: "Manual", creator: "Cross creator",
  rationale: "The thread format can move to Facebook", feasibility: "Adapt the X thread into a Facebook post",
};
const cross = await canonical(crossOpportunity, "Show the contrast", facebookAccount, "2026-12-20");
const crossSaved = await revision(cross.revisionId);
assert.equal(crossSaved.owner_id, owner);
assert.equal(crossSaved.brand_id, brand);
assert.equal(crossSaved.target_account_id, facebookAccount);
assert.equal(crossSaved.evidence.id, crossSource);
assert.equal(crossSaved.evidence.platform, "x");
assert.equal(crossSaved.evidence.views, 900);
assert.equal(crossSaved.evidence.creator, "Cross creator");
const linked = (await db.query(`select account.platform as account_platform
  from public.marketing_posts post join public.social_accounts account on account.id = post.account_id
  where post.id = $1`, [cross.id])).rows[0];
assert.equal(linked.account_platform, "facebook");
assert.equal((await db.query("select platform from public.competitor_observations where id=$1", [crossSource])).rows[0].platform, "x");
await assert.rejects(canonical({...crossOpportunity, id: crypto.randomUUID(), sourceId: otherBrandSource,
  observedAt: "2026-12-02T00:00:00Z", url: "https://example.test/other-brand", views: 11, likes: 2,
  caption: "Other brand caption", creator: "DailyGym creator"}, "Show the contrast", facebookAccount, "2026-12-21"), {code:"P0002"});
await assert.rejects(canonical({...crossOpportunity, id: crypto.randomUUID()}, "Show the contrast", otherAccount, "2026-12-21"), {code:"P0002"});
console.log("Cross-platform evidence stays on the source platform and rejects another brand");

await db.exec("reset role");
await assert.rejects(db.query(`insert into public.social_publications
  (post_id,owner_id,account_id,mode,status,fingerprint,caption,approval_settings)
  values ($1,$2,$3,'direct','initializing',repeat('0',64),'','{}')`,[approved.id,owner,account]),{code:"23514"});
const foreignBrand = crypto.randomUUID();
await db.query("insert into public.brands(id,owner_id,name) values ($1,$2,'Other owner brand')",[foreignBrand,other]);
await db.query(`insert into public.competitor_observations(id,owner_id,brand_id,competitor,platform,post_url)
  values ($1,$2,$3,'Different owner','instagram','https://example.test/another-owner')`,[crypto.randomUUID(),other,foreignBrand]);
const foreignSource = (await db.query("select id from public.competitor_observations where owner_id=$1",[other])).rows[0].id;
await db.exec("set role authenticated");
await db.query("select set_config('request.jwt.claim.sub',$1,false)",[owner]);
await assert.rejects(canonical({...opportunity,id:crypto.randomUUID(),sourceId:foreignSource}),{code:"P0002"});
assert.equal((await db.query("select id from public.competitor_observations where id=$1",[foreignSource])).rows.length,0);
await db.query("select set_config('request.jwt.claim.sub',$1,false)",[other]);
assert.equal(await revision(saved.id),undefined);
assert.equal(await revision(crossSaved.id),undefined);
assert.deepEqual((await db.query("select id from public.competitor_observations")).rows.map(row => row.id), [foreignSource]);
await assert.rejects(canonical(),{code:"P0002"});
await db.exec("reset role; set role anon");
await assert.rejects(canonical(),{code:"42501"});
await db.exec("reset role");
const definition = (await db.query("select pg_get_functiondef('media_engine_private.approve_creative_opportunity(uuid,text,text,date,text,text,text,text,text,jsonb)'::regprocedure) as def")).rows[0].def;
assert.match(definition, /owner_id = actor/);
assert.match(definition, /brand_id = account\.brand_id for share/);
assert.doesNotMatch(definition, /platform = account\.platform/);
assert.match(definition, /'platform', source_row\.platform/);
console.log("Creative approval snapshot, duplicate retries, slot conflicts, invalidation, child revision and RLS checks passed");
// Obsidian Inbox import: one draft per vault path, refreshed only while it is still an idea.
await db.exec("reset role; set role authenticated");
await db.query("select set_config('request.jwt.claim.sub',$1,false)",[owner]);
const hash = c => c.repeat(64);
const importNote = (path, body, sha, kind="content_idea", brandId=brand, title="Bench idea") =>
  db.query("select import_vault_note($1,$2,$3,$4,$5,$6,$7,'short_video') as r",[path,"obsidian://open?vault=V&file="+encodeURIComponent(path),kind,brandId,title,body,sha]).then(x=>x.rows[0].r);
const created = await importNote("Inbox/Bench.md","Open on the bar.",hash("a"));
assert.equal(created.status,"created");
assert.deepEqual(await importNote("Inbox/Bench.md","Open on the bar.",hash("a")),{...created,status:"unchanged"});
const updated = await importNote("Inbox/Bench.md","Open on the plates.",hash("b"));
assert.equal(updated.status,"updated");
assert.equal(updated.contentItemId,created.contentItemId);
const idea = (await db.query("select status,format,script from public.content_items where id=$1",[created.contentItemId])).rows[0];
assert.equal(idea.status,"idea");
assert.equal(idea.format,"short_video");
assert.match(idea.script,/^Open on the plates\.\n\nSource note: obsidian:\/\/open/);
await db.query("update public.content_items set status='script' where id=$1",[created.contentItemId]);
assert.equal((await importNote("Inbox/Bench.md","Rewritten",hash("c"))).status,"kept");
assert.equal((await db.query("select script from public.content_items where id=$1",[created.contentItemId])).rows[0].script,idea.script);
assert.equal((await db.query("select count(*)::int as n from public.content_items where script like '%Inbox%2FBench%'")).rows[0].n,1);
const context = await importNote("Inbox/Voice.md","No hype words.",hash("d"),"brand_context",brand,"Voice");
assert.equal(context.contentItemId,null);
await assert.rejects(importNote("Media Engine/Research/x.md","x",hash("e")),{code:"22023"});
await assert.rejects(importNote("Inbox/x.md","x","not-a-hash"),{code:"22023"});
await assert.rejects(db.query("insert into public.vault_notes(brand_id,vault_path,note_link,kind,title,content_sha256) values ($1,'Inbox/d.md','l','brand_context','t',$2)",[brand,hash("f")]),{code:"42501"});
await db.query("select set_config('request.jwt.claim.sub',$1,false)",[other]);
assert.equal((await db.query("select id from public.vault_notes")).rows.length,0);
await assert.rejects(importNote("Inbox/Bench.md","x",hash("a")),{code:"P0002"});
await db.exec("reset role");
console.log("Obsidian Inbox import idempotency, draft protection, path checks and RLS checks passed");
await db.close();
