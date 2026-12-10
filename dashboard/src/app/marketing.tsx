"use client";
import { PlatformIcon } from "./platform-icon";
import { ProductionReview } from "./production-review";
import { DurableProductionHistory } from "./production-history";
import { TikTokPublish } from "./tiktok";
import { FacebookPublish } from "./facebook";
import {calendarPosts} from "../lib/calendar-query";
import {useState,useEffect,useCallback,type FormEvent} from "react";
type Account={id:string;brand_id:string;platform:string;handle:string;content_style?:string;content_goal?:string};
type Post={id:string;creative_epoch?:number;approved_at?:string|null;caption?:string|null;account_id:string;title:string;format:string;campaign:string;hook:string;planned_date:string|null;status:string;post_url:string|null;published_at:string|null;metrics_observed_at:string|null;metrics_source?:string|null}&Record<Metric,number|null>;
const metrics=["views","reach","likes","comments","shares","saves","follows","clicks","conversions"] as const;
type Metric=typeof metrics[number];
const formats=["short_video","carousel","image","text","article"];
const statuses=["draft","scheduled","published","cancelled"];
const base=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
async function request(token:string,path:string,method="GET",body?:unknown){
 if(!base||!key)throw Error("Missing Supabase configuration");
 const r=await fetch(base+"/rest/v1/"+path,{method,headers:{apikey:key,Authorization:"Bearer "+token,"Content-Type":"application/json",Prefer:"return=representation"},body:body===undefined?undefined:JSON.stringify(body),cache:"no-store"});
 if(!r.ok){
  const result = await r.json().catch(() => null);
  if (["PGRST205", "42P01", "42703"].includes(result?.code)) {
   throw Error("The database schema is out of date. Check system health in Settings → Integrations.");
  }
  if (r.status === 401) throw Error("Your session expired. Sign in again.");
  throw Error("Unable to save or load marketing data ("+r.status+").");
 }
 return r.json();
}
type CreativeRevision = {
 id: string; content_id: string; creative_epoch: number;
 brief: { hook: string; outline: string; cta: string; metric: string; rationale?: string; feasibility?: string };
 evidence: { creator: string; url: string; platform?: string; views: number | null; likes: number | null; observedAt: string } | null;
};

function CalendarCreative({ token, post }: { token: string; post: Post }) {
 const [revision, setRevision] = useState<CreativeRevision | null>();
 const [failure, setFailure] = useState("");
 const postId = post.id;
 const readProduction = useCallback((table: string, query: URLSearchParams) =>
  request(token, table + "?" + query), [token]);
 useEffect(() => {
  let active = true;
  const query = new URLSearchParams({ calendar_post_id: "eq." + postId, order: "creative_epoch.desc", limit: "1",
   select: "id,content_id,creative_epoch,brief,evidence" });
  void request(token, "creative_revisions?" + query)
   .then(rows => { if (active) setRevision(rows[0] ?? null); })
   .catch((error: unknown) => { if (active) setFailure(error instanceof Error ? error.message : "Try again."); });
  return () => { active = false; };
 }, [token, postId]);
 if (failure) return <p role="alert">Creative history could not be loaded. {failure}</p>;
 if (revision === undefined) return null;
 if (revision === null) return post.format === "short_video" && post.approved_at
  ? <ProductionReview token={token} post={post.id} approved={post.status === "draft"} /> : null;
 const current = revision.creative_epoch === post.creative_epoch && !!post.approved_at;
 return <section className="panel">
  <h3>Creative revision</h3>
  <p role="status">{current ? "Concept approved · awaiting reviewed production specification" : "Creative inputs changed · renewed approval required"}</p>
  <details>
   <summary>Approved brief and evidence</summary>
   <dl>
    <dt>Hook</dt><dd>{revision.brief.hook}</dd>
    <dt>Outline</dt><dd>{revision.brief.outline}</dd>
    <dt>Call to action</dt><dd>{revision.brief.cta}</dd>
    <dt>Intended measure</dt><dd>{revision.brief.metric}</dd>
    {revision.brief.rationale && <><dt>Why this idea</dt><dd>{revision.brief.rationale}</dd></>}
    {revision.brief.feasibility && <><dt>Feasibility</dt><dd>{revision.brief.feasibility}</dd></>}
   </dl>
   {revision.evidence && <p><a href={revision.evidence.url} target="_blank" rel="noreferrer">{revision.evidence.creator}{revision.evidence.platform ? " on " + revision.evidence.platform : ""}</a>
    {" · Observed " + new Date(revision.evidence.observedAt).toLocaleDateString()}
    {revision.evidence.views !== null && " · " + revision.evidence.views.toLocaleString() + " views"}
    {revision.evidence.likes !== null && " · " + revision.evidence.likes.toLocaleString() + " likes"}</p>}
  </details>
  <DurableProductionHistory token={token} content={revision.content_id} revision={revision.id}
   current={current && post.status === "draft"} read={readProduction} />
 </section>;
}

const monthKey=(d:Date)=>d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0");
const localDate=(value:string|null|undefined)=>value?new Date(new Date(value).getTime()-new Date(value).getTimezoneOffset()*60000).toISOString().slice(0,16):"";
export default function Marketing({token,tab,brandId="all",initialPostId}:{token:string;tab:string;brandId?:string;initialPostId?:string}){
 const [accounts,setAccounts]=useState<Account[]>([]),[posts,setPosts]=useState<Post[]>([]);
 const [error,setError]=useState(""),[busy,setBusy]=useState(false),[edit,setEdit]=useState<Post|null>(null);
 const [account,setAccount]=useState("all"),[month,setMonth]=useState(tab==="Content Calendar"?monthKey(new Date()):""),[campaign,setCampaign]=useState("");
 const [calendarView,setCalendarView]=useState<"month"|"list">("month");
 const [newDate,setNewDate]=useState("");
 const [editorVersion,setEditorVersion]=useState(0);
 const [editorOpen,setEditorOpen]=useState(false);
 useEffect(()=>{if(editorOpen)document.getElementById("post-editor")?.scrollIntoView({behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth",block:"start"});},[editorOpen,editorVersion,edit?.id]);
 const scopedAccounts=accounts.filter(a=>brandId==="all"||a.brand_id===brandId);
 function moveMonth(delta:number){const current=month||monthKey(new Date());const [year,m]=current.split("-").map(Number);setMonth(monthKey(new Date(year,m-1+delta,1)));}
 function openPost(p:Post){setEdit(p);setNewDate("");setEditorOpen(true);setEditorVersion(v=>v+1);}
 function createOnDate(day:string){setEdit(null);setNewDate(day);setEditorVersion(v=>v+1);setEditorOpen(true);}
 const calendarMonth=month||monthKey(new Date());const [cy,cm]=calendarMonth.split("-").map(Number);const firstDay=new Date(cy,cm-1,1);const firstOffset=(firstDay.getDay()+6)%7;const days=Array.from({length:Math.ceil((firstOffset+new Date(cy,cm,0).getDate())/7)*7},(_,i)=>{const d=new Date(cy,cm-1,i-firstOffset+1);return {day:d.getDate(),key:monthKey(d)+"-"+String(d.getDate()).padStart(2,"0"),inside:d.getMonth()===cm-1}});
 async function reload(){const [a,p]=await Promise.all([request(token,"social_accounts?select=id,brand_id,platform,handle,content_style,content_goal&order=platform"),request(token,calendarPosts(brandId,"*","order=planned_date.asc.nullslast,created_at.desc&limit=1000"))]);setAccounts(a);setPosts(p)}
 useEffect(()=>{let active=true;Promise.all([request(token,"social_accounts?select=id,brand_id,platform,handle,content_style,content_goal&order=platform"),request(token,calendarPosts(brandId,"*","order=planned_date.asc.nullslast,created_at.desc&limit=1000"))]).then(([a,p])=>{if(active){setAccounts(a);setPosts(p);if(initialPostId){const target=(p as Post[]).find(row=>row.id===initialPostId);if(target){setEdit(target);setEditorOpen(true);setMonth((target.planned_date??target.published_at??"").slice(0,7));if(!target.planned_date&&!target.published_at)setCalendarView("list");}else setError("This draft is not in the loaded calendar records. Check your brand and account.")}}}).catch(e=>{if(active)setError(e.message)});return()=>{active=false}},[token,brandId,initialPostId]);
 async function work(fn:()=>Promise<void>){setBusy(true);setError("");try{await fn();await reload()}catch(e){setError(e instanceof Error?e.message:"Unexpected error")}finally{setBusy(false)}}
 const visible=posts.filter(p=>scopedAccounts.some(a=>a.id===p.account_id)&&(account==="all"||p.account_id===account)&&(!month||(p.planned_date??p.published_at??"").startsWith(month))&&(!campaign||p.campaign.toLowerCase().includes(campaign.toLowerCase())));
 const labels=(id:string)=>{const a=accounts.find(x=>x.id===id);return a?a.platform+" · @"+a.handle:"Unknown account"};
 function save(e:FormEvent<HTMLFormElement>){e.preventDefault();const f=e.currentTarget,d=new FormData(f);void work(async()=>{
 const status=String(d.get("status"));const date=String(d.get("planned_date")||"");const published=String(d.get("published_at")||"");const link=String(d.get("post_url")||"").trim();
 if(status==="scheduled"&&!date)throw Error("Scheduled posts require a planned date.");
 if(status==="published"&&!published)throw Error("Published posts require a publication date.");
 if(link&&!/^https:\/\//i.test(link))throw Error("Use an HTTPS post URL.");
 const body:Record<string,unknown>={account_id:d.get("account_id"),title:String(d.get("title")).trim(),format:d.get("format"),campaign:String(d.get("campaign")).trim(),hook:String(d.get("hook")).trim(),caption:String(d.get("caption")??"").trim()||null,planned_date:date||null,status,published_at:published?new Date(published).toISOString():null,post_url:link||null};
 const values=Object.fromEntries(metrics.map(m=>{const v=String(d.get(m)||"");return [m,v===""?null:Number(v)]}));
 if(Object.values(values).some(v=>v!==null&&(!Number.isSafeInteger(v)||v<0)))throw Error("Metrics must be nonnegative whole numbers.");
 const changed=metrics.some(m=>values[m]!== (edit?.[m]??null));Object.assign(body,values,{metrics_observed_at:changed?new Date().toISOString():edit?.metrics_observed_at??null,...(changed?{metrics_source:"Manual dashboard entry"}:{})});
 await request(token,"marketing_posts"+(edit?"?id=eq."+edit.id:""),edit?"PATCH":"POST",body);setEdit(null);setNewDate("");setEditorVersion(v=>v+1);setEditorOpen(false);f.reset();
 })}
 return <section className="marketing-page"><header><div><h2>{tab==="Content Calendar"?"Publication plan":tab==="Post Tracker"?"Post records":"Channel direction"}</h2><p className="muted">Review, plan dates and publish approved content. Planned dates do not automatically publish.</p></div><div className="toolbar-actions"><button disabled={busy} onClick={()=>void work(async()=>{})}>Reload</button>{tab!=="Account Strategy"&&<button className="primary" disabled={busy||!scopedAccounts.length} onClick={()=>createOnDate("")}>+ New post</button>}</div></header>{error&&<p role="alert" className="notice">{error}</p>}
 {tab==="Account Strategy"?<div className="columns">{scopedAccounts.map(a=><form className="panel" key={a.id} onSubmit={e=>{e.preventDefault();const d=new FormData(e.currentTarget);void work(async()=>{await request(token,"social_accounts?id=eq."+a.id,"PATCH",{content_style:d.get("style"),content_goal:d.get("goal")})})}}><h3>{labels(a.id)}</h3><label>Content style<textarea name="style" defaultValue={a.content_style} maxLength={2000}/></label><label>Goal<input name="goal" defaultValue={a.content_goal} maxLength={200}/></label><button disabled={busy}>Save strategy</button></form>)}</div>:<>
 <div className="marketing-filters"><section><label>Account<select value={account} onChange={e=>setAccount(e.target.value)}><option value="all">All accounts</option>{scopedAccounts.map(a=><option key={a.id} value={a.id}>{labels(a.id)}</option>)}</select></label><label>Month<input type="month" value={month} onChange={e=>setMonth(e.target.value)}/></label><label>Campaign filter<input value={campaign} onChange={e=>setCampaign(e.target.value)} placeholder="December organic / New Year 2027"/></label></section><section className="filter-summary"><p className="muted">{visible.length} records · {visible.filter(p=>p.status==="published").length} published</p></section></div>
 {tab==="Content Calendar"&&<div className="toolbar"><div className="toolbar-actions"><button aria-label="Previous month" onClick={()=>moveMonth(-1)}>‹</button><h3>{new Date(cy,cm-1,1).toLocaleDateString("en",{month:"long",year:"numeric"})}</h3><button aria-label="Next month" onClick={()=>moveMonth(1)}>›</button><button onClick={()=>setMonth(monthKey(new Date()))}>Today</button></div><div className="segmented"><button className={calendarView==="month"?"selected":""} aria-pressed={calendarView==="month"} onClick={()=>{setCalendarView("month");if(!month)setMonth(calendarMonth)}}>Month</button><button className={calendarView==="list"?"selected":""} aria-pressed={calendarView==="list"} onClick={()=>setCalendarView("list")}>List</button></div></div>}
 {tab==="Content Calendar"&&calendarView==="month"&&<><div className="calendar-grid">{["Mon","Tue","Wed","Thu","Fri","Sat","Sun"].map(d=><div className="calendar-weekday" key={d}>{d}</div>)}{days.map(d=><div className={"calendar-cell"+(d.inside?"":" outside")} key={d.key}><div className="section-heading"><span className="calendar-day">{d.day}</span>{d.inside&&<button className="calendar-add" title={"Add draft for "+d.key} aria-label={"Add draft for "+d.key} onClick={()=>createOnDate(d.key)}>+</button>}</div>{visible.filter(p=>((p.planned_date??p.published_at??"").slice(0,10))===d.key).map(p=><button key={p.id} className="calendar-event" data-status={p.status} title={labels(p.account_id)+" · "+p.title+" · "+p.status} onClick={()=>openPost(p)}>{p.title}</button>)}</div>)}</div><p className="muted">Click a post to edit it, or + to plan content on a date. The month grid displays dated records; use List and clear the month filter to see unplanned drafts.</p></>}
 {tab==="Content Calendar"?(calendarView==="list"?<div className="table-scroll"><table><thead><tr>{["Date","Account","Title","Campaign","Status",""].map((h,i)=><th key={i}>{h}</th>)}</tr></thead><tbody>{visible.map(p=><tr key={p.id}><td>{p.planned_date||"Unplanned"}</td><td><span className="platform-label"><PlatformIcon platform={accounts.find(account=>account.id===p.account_id)?.platform||""}/>{labels(p.account_id)}</span></td><td>{p.title}</td><td>{p.campaign||"—"}</td><td>{p.status}</td><td><button onClick={()=>openPost(p)}>Edit</button></td></tr>)}</tbody></table></div>:null):<div className="table-scroll"><table><thead><tr>{["Post","Account","Format","Status",...metrics.map(m=>m==="reach"?"Unique viewers":m==="likes"?"Likes / reactions":m),"Source","Observed",""].map((h,i)=><th key={i}>{h}</th>)}</tr></thead><tbody>{visible.map(p=><tr key={p.id}><td>{p.post_url&&p.post_url.startsWith("https://")?<a href={p.post_url} target="_blank" rel="noreferrer">{p.title}</a>:p.title}</td><td><span className="platform-label"><PlatformIcon platform={accounts.find(account=>account.id===p.account_id)?.platform||""}/>{labels(p.account_id)}</span></td><td>{p.format}</td><td>{p.status}</td>{metrics.map(m=><td key={m}>{p[m]?.toLocaleString()??"—"}</td>)}<td>{p.metrics_source??"—"}</td><td>{p.metrics_observed_at?new Date(p.metrics_observed_at).toLocaleString():"—"}</td><td><button onClick={()=>openPost(p)}>Edit</button></td></tr>)}</tbody></table></div>}
 {tab==="Post Tracker"&&<section><h3>Format comparison</h3><p className="muted">Published posts only, grouped by account and format. Mean views excludes missing observations. Small samples are not reliable rankings.</p><div className="table-scroll"><table><thead><tr>{["Account","Format","Published","Views measured","Mean views","Likes / reactions measured","Mean likes / reactions"].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{scopedAccounts.flatMap(a=>formats.map(f=>{const group=visible.filter(p=>p.account_id===a.id&&p.format===f&&p.status==="published");const views=group.filter(p=>p.views!=null),likes=group.filter(p=>p.likes!=null);return group.length?<tr key={a.id+f}><td>{labels(a.id)}</td><td>{f}</td><td>{group.length}</td><td>{views.length}</td><td>{views.length?Math.round(views.reduce((n,p)=>n+(p.views??0),0)/views.length).toLocaleString():"—"}</td><td>{likes.length}</td><td>{likes.length?Math.round(likes.reduce((n,p)=>n+(p.likes??0),0)/likes.length).toLocaleString():"—"}</td></tr>:null}))}</tbody></table></div></section>}
 {!visible.length&&<p className="muted">No matching posts yet. Add a draft below.</p>}
 {editorOpen&&<section className="panel" id="post-editor"><div className="section-heading"><h3>{edit?"Edit post: "+edit.title:"Plan or record a post"}</h3>
 <button onClick={()=>{setEdit(null);setEditorOpen(false)}} disabled={busy}>Close</button></div>
 <form key={(edit?.id||"new")+"-"+editorVersion} onSubmit={save}><label>Account<select name="account_id" required defaultValue={edit?.account_id??""}><option value="" disabled>Choose account</option>{scopedAccounts.map(a=><option key={a.id} value={a.id}>{labels(a.id)}</option>)}</select></label><label>Title<input name="title" required maxLength={200} defaultValue={edit?.title}/></label><label>Format<select name="format" defaultValue={edit?.format??"short_video"}>{formats.map(f=><option key={f}>{f}</option>)}</select></label><label>Campaign<input name="campaign" list="campaigns" defaultValue={edit?.campaign} maxLength={150}/><datalist id="campaigns"><option value="December organic"/><option value="New Year 2027"/>{Array.from(new Set(posts.map(p=>p.campaign).filter(Boolean))).filter(c=>!["December organic","New Year 2027"].includes(c)).map(c=><option key={c} value={c}/>)}</datalist></label><label>Hook / notes<textarea name="hook" defaultValue={edit?.hook} maxLength={4000}/></label><label>Caption<textarea name="caption" defaultValue={edit?.caption??""} maxLength={2200}/></label><label>Planned date<input type="date" name="planned_date" defaultValue={edit?.planned_date??newDate}/></label><label>Status<select name="status" defaultValue={edit?.status??"draft"}>{statuses.map(s=><option key={s}>{s}</option>)}</select></label><details><summary>Manual publication details</summary><label>Published time<input type="datetime-local" name="published_at" defaultValue={localDate(edit?.published_at)}/></label><label>Post URL<input type="url" name="post_url" defaultValue={edit?.post_url??""}/></label></details><details><summary>Performance metrics (blank = unknown)</summary><div className="metrics">{metrics.map(m=><label key={m}>{m}<input name={m} type="number" min="0" step="1" defaultValue={edit?.[m]??""}/></label>)}</div></details><button className="primary" disabled={busy||!scopedAccounts.length}>{edit?"Save changes":"Add post"}</button></form><p className="muted">Metrics show the latest stored observation and its source. Facebook views include media displays, and unique viewers are not video plays. Facebook likes count all reactions. Manual edits are marked as manual. The first 1,000 records are loaded.</p>{tab==="Content Calendar" && edit && <CalendarCreative key={"creative-"+edit.id} token={token} post={edit}/>} {edit && accounts.find(a=>a.id===edit.account_id)?.platform==="tiktok" && ["short_video","carousel","image"].includes(edit.format) &&
 <TikTokPublish key={"tiktok-"+edit.id} token={token} post={edit} accountLabel={labels(edit.account_id)} reload={reload}/>} {edit && accounts.find(a=>a.id===edit.account_id)?.platform==="facebook" && ["short_video","image","text"].includes(edit.format) && <FacebookPublish key={"facebook-"+edit.id} token={token} post={edit} accountLabel={labels(edit.account_id)} reload={reload}/>}</section>}</>}
 </section>
}
