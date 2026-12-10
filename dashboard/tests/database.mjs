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
// Obsidian Inbox import: durable identity, renames, idempotency, consent withdrawal and scoped sync tokens.
await db.exec("reset role; set role authenticated");
await db.query("select set_config('request.jwt.claim.sub',$1,false)",[owner]);
const hash = c => c.repeat(64);
const key = n => "note:00000000-0000-4000-8000-" + String(n).padStart(12,"0");
const importNote = (noteKey, path, body, sha, kind="content_idea", brandId=brand, title="Bench idea", explicit=null) =>
  db.query("select import_vault_note($1,$2,$3,$4,$5,$6,$7,$8,$9,'short_video') as r",[noteKey,explicit,path,"obsidian://open?vault=V&file="+encodeURIComponent(path),kind,brandId,title,body,sha]).then(x=>x.rows[0].r);
const withdraw = (noteKey, reason) => db.query("select withdraw_vault_note($1,$2) as r",[noteKey,reason]).then(x=>x.rows[0].r);
const noteRow = noteKey => db.query("select * from public.vault_notes where note_key=$1",[noteKey]).then(x=>x.rows[0]);
const created = await importNote(key(1),"Inbox/Bench.md","Open on the bar.",hash("a"));
assert.equal(created.status,"created");
// Unchanged import: identical result and no write at all (updated_at and xmin unchanged).
const before = (await db.query("select xmin::text as x, updated_at from public.vault_notes where note_key=$1",[key(1)])).rows[0];
assert.deepEqual(await importNote(key(1),"Inbox/Bench.md","Open on the bar.",hash("a")),{...created,status:"unchanged"});
assert.deepEqual((await db.query("select xmin::text as x, updated_at from public.vault_notes where note_key=$1",[key(1)])).rows[0],before);
// Rename keeps the same record and draft.
const renamed = await importNote(key(1),"Inbox/Ideas/Bench press.md","Open on the bar.",hash("a"));
assert.equal(renamed.status,"renamed");
assert.equal(renamed.contentItemId,created.contentItemId);
assert.equal((await db.query("select count(*)::int as n from public.vault_notes where owner_id=$1",[owner])).rows[0].n,1);
const updated = await importNote(key(1),"Inbox/Ideas/Bench press.md","Open on the plates.",hash("b"));
assert.equal(updated.status,"updated");
assert.equal(updated.contentItemId,created.contentItemId);
const idea = (await db.query("select status,format,script from public.content_items where id=$1",[created.contentItemId])).rows[0];
assert.equal(idea.status,"idea");
assert.equal(idea.format,"short_video");
assert.match(idea.script,/^Open on the plates\.\n\nSource note: obsidian:\/\/open/);
// A different key cannot claim an active path; an explicit id cannot be reused by another note.
await assert.rejects(importNote(key(2),"Inbox/Ideas/Bench press.md","x",hash("c")),{code:"23505"});
await importNote(key(3),"Inbox/Explicit.md","x",hash("c"),"content_idea",brand,"Explicit","fwj-001");
await assert.rejects(importNote(key(4),"Inbox/Other.md","y",hash("d"),"content_idea",brand,"Other","fwj-001"),{code:"23505"});
// Progressed drafts are kept.
await db.query("update public.content_items set status='script' where id=$1",[created.contentItemId]);
assert.equal((await importNote(key(1),"Inbox/Ideas/Bench press.md","Rewritten",hash("e"))).status,"kept");
assert.equal((await db.query("select script from public.content_items where id=$1",[created.contentItemId])).rows[0].script,idea.script);
// Brand context: withdrawal purges text, is idempotent, and re-opting in reactivates the same record.
const context = await importNote(key(5),"Inbox/Voice.md","No hype words.",hash("f"),"brand_context",brand,"Voice");
assert.equal(context.contentItemId,null);
assert.equal((await withdraw(key(5),"opt_out")).status,"withdrawn");
const withdrawnRow = await noteRow(key(5));
assert.equal(withdrawnRow.body,"");
assert.equal(withdrawnRow.withdrawal_reason,"opt_out");
assert.equal((await db.query("select count(*)::int as n from public.vault_notes where kind='brand_context' and withdrawn_at is null")).rows[0].n,0);
const xminWithdrawn = (await db.query("select xmin::text as x from public.vault_notes where note_key=$1",[key(5)])).rows[0].x;
assert.equal((await withdraw(key(5),"opt_out")).status,"unchanged");
assert.equal((await db.query("select xmin::text as x from public.vault_notes where note_key=$1",[key(5)])).rows[0].x,xminWithdrawn);
assert.equal((await importNote(key(5),"Inbox/Voice.md","No hype words.",hash("f"),"brand_context",brand,"Voice")).status,"reactivated");
assert.equal((await noteRow(key(5))).body,"No hype words.");
// Withdrawing an untouched idea archives its draft; a progressed or approved draft is preserved.
const fresh = await importNote(key(6),"Inbox/Fresh.md","Fresh idea",hash("1"));
assert.equal((await withdraw(key(6),"deleted")).archivedDraft,true);
assert.equal((await db.query("select status from public.content_items where id=$1",[fresh.contentItemId])).rows[0].status,"archived");
assert.equal((await importNote(key(6),"Inbox/Fresh.md","Fresh idea",hash("1"))).status,"reactivated");
assert.equal((await db.query("select status from public.content_items where id=$1",[fresh.contentItemId])).rows[0].status,"idea");
assert.equal((await withdraw(key(1),"deleted")).archivedDraft,false);
assert.equal((await db.query("select status from public.content_items where id=$1",[created.contentItemId])).rows[0].status,"script");
await assert.rejects(withdraw(key(1),"because"),{code:"22023"});
// Path and input validation.
await assert.rejects(importNote(key(7),"Media Engine/Research/x.md","x",hash("2")),{code:"22023"});
await assert.rejects(importNote(key(7),"Inbox/../secrets.md","x",hash("2")),{code:"22023"});
await assert.rejects(importNote(key(7),"Inbox/x.md","x","not-a-hash"),{code:"22023"});
await assert.rejects(importNote("Inbox/x.md","Inbox/x.md","x",hash("2")),{code:"22023"});
await assert.rejects(db.query("insert into public.vault_notes(brand_id,note_key,vault_path,note_link,kind,title,content_sha256) values ($1,$2,'Inbox/d.md','l','brand_context','t',$3)",[brand,key(8),hash("3")]),{code:"42501"});
await assert.rejects(db.query("update public.vault_notes set withdrawn_at=null where note_key=$1",[key(1)]),{code:"42501"});
// Sync tokens: shown once, stored hashed, owner-scoped, revocable, unreadable hash.
const issued = (await db.query("select create_vault_sync_token('GitHub vault sync',30) as r")).rows[0].r;
assert.match(issued.token,/^mevs_[0-9a-f]{64}$/);
await assert.rejects(db.query("select token_sha256 from public.vault_sync_credentials"),{code:"42501"});
assert.equal((await db.query("select count(*)::int as n from public.vault_sync_credentials")).rows[0].n,1);
await db.exec("reset role; set role anon");
await db.query("select set_config('request.jwt.claim.sub','',false)");
const exported = (await db.query("select vault_sync_export($1) as r",[issued.token])).rows[0].r;
assert.deepEqual(exported.brands.map(b=>b.name).sort(),["DailyGym","FitWithJim"]);
assert.ok(exported.vault_notes.every(n=>!("body" in n)));
assert.ok(exported.competitor_observations.every(c=>c.caption===""));
assert.ok(!JSON.stringify(exported).includes("token"));
const viaToken = (await db.query("select vault_sync_import($1,$2,null,'Inbox/Token.md','obsidian://open?vault=V&file=Inbox%2FToken.md','brand_context',$3,'Token note','Body',$4,'carousel') as r",[issued.token,key(9),brand,hash("4")])).rows[0].r;
assert.equal(viaToken.status,"created");
assert.equal((await db.query("select vault_sync_withdraw($1,$2,'explicit') as r",[issued.token,key(9)])).rows[0].r.status,"withdrawn");
await assert.rejects(db.query("select vault_sync_export($1)",["mevs_"+"0".repeat(64)]),{code:"28000"});
// Anonymous callers cannot reach tables, owner RPCs or the internal functions directly.
await assert.rejects(db.query("select * from public.vault_notes"),{code:"42501"});
await assert.rejects(db.query("select import_vault_note($1,null,'Inbox/a.md','l','brand_context',$2,'t','b',$3)",[key(10),brand,hash("5")]),{code:"42501"});
await assert.rejects(db.query("select vault_import_note_as($1,$2,null,'Inbox/a.md','l','brand_context',$3,'t','b',$4,'carousel')",[owner,key(10),brand,hash("5")]),{code:"42501"});
await assert.rejects(db.query("select vault_sync_actor($1)",[issued.token]),{code:"42501"});
await db.exec("reset role; set role authenticated");
await db.query("select set_config('request.jwt.claim.sub',$1,false)",[owner]);
assert.equal((await db.query("select revoke_vault_sync_token($1) as r",[issued.id])).rows[0].r,true);
await db.exec("reset role; set role anon");
await assert.rejects(db.query("select vault_sync_export($1)",[issued.token]),{code:"28000"});
await db.exec("reset role; set role authenticated");
// Another owner sees nothing, cannot import into this owner's brand, and cannot revoke this owner's token.
await db.query("select set_config('request.jwt.claim.sub',$1,false)",[other]);
assert.equal((await db.query("select id from public.vault_notes")).rows.length,0);
assert.equal((await db.query("select id from public.vault_sync_credentials")).rows.length,0);
await assert.rejects(importNote(key(11),"Inbox/Bench.md","x",hash("a")),{code:"P0002"});
await assert.rejects(withdraw(key(5),"explicit"),{code:"P0002"});
assert.equal((await db.query("select revoke_vault_sync_token($1) as r",[issued.id])).rows[0].r,false);
const otherToken = (await db.query("select create_vault_sync_token('other',7) as r")).rows[0].r.token;
await db.exec("reset role; set role anon");
const otherExport = (await db.query("select vault_sync_export($1) as r",[otherToken])).rows[0].r;
assert.ok(!otherExport.brands.some(b=>b.id===brand||b.id===otherBrand));
assert.equal(otherExport.vault_notes.length,0);
await assert.rejects(db.query("select vault_sync_import($1,$2,null,'Inbox/X.md','l','brand_context',$3,'X','B',$4,'carousel')",[otherToken,key(12),brand,hash("6")]),{code:"P0002"});
await assert.rejects(db.query("select vault_sync_withdraw($1,$2,'explicit')",[otherToken,key(5)]),{code:"P0002"});
await db.exec("reset role");
console.log("Obsidian identity, rename, zero-write idempotency, withdrawal, reactivation, sync token and cross-owner checks passed");
await db.close();
