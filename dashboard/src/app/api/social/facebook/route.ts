import { createHash } from "node:crypto";
import { actor, socialDb, socialResponse, type SocialDb } from "../../../../lib/social/store";
import { SocialError } from "../../../../lib/social/tiktok";
import { facebook, nonnegative } from "../../../../lib/social/facebook";

function safe<T>(r:{data:T;error:unknown}):T {
  if(r.error) throw new SocialError("Facebook database operation failed.",503);
  return r.data;
}
async function updateJob(db:SocialDb,postId:string,owner:string,fields:object) {
  safe(await db.from("social_publications").update({...fields,updated_at:new Date().toISOString()}).eq("post_id",postId).eq("owner_id",owner));
}
export async function POST(request:Request) {
  try {
    const owner=await actor(request), db=socialDb(), fb=facebook();
    const multipart=request.headers.get("content-type")?.startsWith("multipart/form-data");
    const size=Number(request.headers.get("content-length"));
    if(multipart && (!size || size>33*1024*1024)) throw new SocialError("Select a file under 32 MiB.",413);
    const form=multipart?await request.formData():null;
    const input=form?Object.fromEntries(form):await request.json();
    const accountId=input.accountId;
    if(typeof accountId!=="string" || !/^[0-9a-f-]{36}$/i.test(accountId)) throw new SocialError("Select GymScience.");
    const connection=safe(await db.from("social_connections").select("account_id,owner_id,platform_account_id,brand_id").eq("account_id",accountId).eq("owner_id",owner).eq("platform","facebook").eq("platform_account_id",fb.id).maybeSingle());
    if(!connection) throw new SocialError("Facebook Page is not available to this account.",403);
    // Never let a browser select a different Page or claim the configured server token.
    const profile=await fb.profile();
    const observed=new Date().toISOString();
    safe(await db.from("social_connections").update({display_name:profile.name,status:"connected",last_error:null}).eq("account_id",accountId).eq("owner_id",owner));
    if(input.action==="verify") return socialResponse({name:profile.name,followers:nonnegative(profile.followers_count)});
    if(input.action==="sync"){
      const base={owner_id:owner,account_id:accountId};
      safe(await db.from("account_snapshots").upsert({...base,observed_at:observed,source:"Facebook Graph API",followers:nonnegative(profile.followers_count)},{onConflict:"account_id,observed_at,source"}));
      const cursor=typeof input.cursor==="string" && input.cursor.length<2000?input.cursor:undefined;
      let count=0,insightsAvailable=true,more=false;
      // One page per request to keep the local server responsive; the UI can resume.
      const result=await fb.posts(cursor);
      for(const post of result.data??[]){
        if(!post.id || !Number.isFinite(Date.parse(post.created_time))) continue;
        const media=post.attachments?.data?.[0]?.media_type;
        const format=media==="video"?"short_video":media==="photo"?"image":media==="album"?"carousel":"text";
        const insights:{views:number|null;reach:number|null;available:boolean}=insightsAvailable?await fb.insights(post.id):{views:null,reach:null,available:false};
        insightsAvailable=insightsAvailable&&insights.available;
        const metrics={views:insights.views,reach:insights.reach,likes:nonnegative(post.reactions?.summary?.total_count),comments:nonnegative(post.comments?.summary?.total_count),shares:nonnegative(post.shares?.count)};
        // Reuse the tracker; don't convert unavailable metrics to zeros.
        const imported={...base,platform_content_id:post.id,title:post.message?.trim().slice(0,200)||"Facebook post",format,status:"published",published_at:post.created_time,caption:post.message??null,post_url:post.permalink_url??null,cover_url:post.full_picture??null,...metrics,metrics_observed_at:observed,metrics_source:"Facebook Graph API"};
        // Reconcile known pending submissions rather than creating a second tracker record.
        const pending=safe(await db.from("social_publications").select("post_id,status").eq("owner_id",owner).eq("account_id",accountId).filter("approval_settings->>external_post_id","eq",post.id).maybeSingle());
        const existing=safe(await db.from("marketing_posts").select("id").eq("owner_id",owner).eq("account_id",accountId).eq("platform_content_id",post.id).maybeSingle());
        let saved;
        if(pending && (!existing || existing.id===pending.post_id)){
          saved=safe(await db.from("marketing_posts").update(imported).eq("id",pending.post_id).eq("owner_id",owner).eq("account_id",accountId).select("id").single());
          await updateJob(db,pending.post_id,owner,{status:"published",last_error:null});
        }else{
          saved=safe(await db.from("marketing_posts").upsert(imported,{onConflict:"account_id,platform_content_id",defaultToNull:false}).select("id").single());
        }
        if(!saved) throw new SocialError("Facebook post could not be saved.",503);
        safe(await db.from("post_metric_snapshots").upsert({...base,post_id:saved.id,observed_at:observed,...metrics},{onConflict:"post_id,observed_at"}));count++;
      }
      const next=result.paging?.cursors?.after;
      more=Boolean(result.paging?.next && next && next!==cursor);
      safe(await db.from("social_connections").update({last_sync_at:observed,last_error:insightsAvailable?null:"Detailed insights unavailable for this token or post."}).eq("account_id",accountId).eq("owner_id",owner));
      return socialResponse({count,more,cursor:more?next:null,insightsAvailable});
    }
    const postId=input.postId;
    if(typeof postId!=="string" || !/^[0-9a-f-]{36}$/i.test(postId)) throw new SocialError("Select a calendar post.");
    const post=safe(await db.from("marketing_posts").select("id,format,status").eq("id",postId).eq("account_id",accountId).eq("owner_id",owner).maybeSingle());
    if(!post) throw new SocialError("Calendar post not found.",404);
    if(input.action==="status"){
      const job=safe(await db.from("social_publications").select("status,publish_id,approval_settings,caption").eq("post_id",postId).eq("owner_id",owner).eq("account_id",accountId).maybeSingle());
      if(!job) return socialResponse({status:"not_submitted"});
      if(job.status==="published" || !job.publish_id) return socialResponse({status:job.status});
      const settings=job.approval_settings as {kind?:string;external_post_id?:string};
      let externalId=settings.external_post_id;
      if(settings.kind==="reel"){
        const result=await fb.reelStatus(job.publish_id);
        if(result.status?.publishing_phase?.publish_status!=="published"){
          const status=result.status?.video_status==="error"?"failed":"processing";
          await updateJob(db,postId,owner,{status});return socialResponse({status});
        }
      } else {
        externalId=externalId||job.publish_id;
        if(!externalId) throw new SocialError("Facebook post ID is unavailable.",409);
        const result=await fb.postStatus(externalId);
        if(result.is_published!==true) return socialResponse({status:"processing"});
      }
      const fields={status:"published",published_at:new Date().toISOString(),caption:job.caption,...(externalId?{platform_content_id:externalId}:{})};
      safe(await db.from("marketing_posts").update(fields).eq("id",postId).eq("owner_id",owner).eq("account_id",accountId));
      await updateJob(db,postId,owner,{status:"published",last_error:null});
      return socialResponse({status:"published"});
    }
    if(input.action!=="publish" || !form || form.get("consent")!=="yes") throw new SocialError("Explicit publication approval is required.");
    if(!["draft","scheduled"].includes(post.status)) throw new SocialError("Only a calendar draft may be published.",409);
    if(process.env.FACEBOOK_ENABLE_PUBLISHING!=="true") throw new SocialError("Publishing is disabled. Replace the exposed Page token, verify permissions, then set FACEBOOK_ENABLE_PUBLISHING=true.",403);
    const caption=String(form.get("caption")??"").trim();
    if(caption.length>2200) throw new SocialError("Use a caption up to 2,200 characters.");
    const kind=post.format==="short_video"?"reel":post.format==="image"?"photo":post.format==="text"?"text":null;
    if(!kind) throw new SocialError("Export carousels or articles for manual publishing.");
    const file=form.get("file");
    if(kind==="text" && !caption) throw new SocialError("Enter post text.");
    if(kind!=="text" && (!(file instanceof File)||!file.size||file.size>32*1024*1024||!(kind==="reel"?file.type==="video/mp4":["image/jpeg","image/png"].includes(file.type)))) throw new SocialError("Select a valid MP4, JPEG or PNG under 32 MiB.");
    const fingerprint=createHash("sha256").update(kind+"\n"+caption);
    if(file instanceof File) fingerprint.update(Buffer.from(await file.arrayBuffer()));
    // An atomic unique insert claims this post and fingerprint before any external write.
    const claim=await db.from("social_publications").insert({post_id:postId,owner_id:owner,account_id:accountId,mode:"direct",status:"initializing",fingerprint:fingerprint.digest("hex"),caption,approval_settings:{kind}});
    if(claim.error) throw new SocialError("A submission already exists or could not be reserved. Check the calendar before retrying.",409);
    try {
      if(kind==="reel" && file instanceof File){
        const start=await fb.startReel();
        if(!start.video_id) throw new SocialError("Facebook returned no Reel identifier.",502);
        await updateJob(db,postId,owner,{publish_id:start.video_id,status:"processing"});
        await fb.uploadReel(start.upload_url,file);
        const finish=await fb.finishReel(start.video_id,caption);
        if(!finish.success) throw new SocialError("Facebook did not confirm submission.",502);
        await updateJob(db,postId,owner,{approval_settings:{kind,external_post_id:finish.post_id??null}});
      }else{
        let externalId:string|undefined;
        if(kind==="text") externalId=(await fb.text(caption)).id;
        else if(file instanceof File) externalId=(await fb.photo(caption,file)).post_id;
        if(!externalId) throw new SocialError("Facebook did not return a feed post ID. Check the Page before retrying.",502);
        await updateJob(db,postId,owner,{publish_id:externalId,status:"processing",approval_settings:{kind,external_post_id:externalId}});
      }
      return socialResponse({status:"processing"});
    }catch(e){
      await updateJob(db,postId,owner,{status:"needs_review",last_error:e instanceof SocialError?e.message:"Facebook delivery could not be confirmed."});
      throw e;
    }
  }catch(e){
    return e instanceof SocialError?socialResponse({error:e.message},e.status):socialResponse({error:"Facebook operation failed. Check local configuration."},500);
  }
}
