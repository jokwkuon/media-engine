"use client";
import {useState,useEffect,useRef,type FormEvent} from "react";
import type { Session } from "@supabase/supabase-js";
import { readPlannerResponse } from "../lib/planner-stream";
import { MIN_PASSWORD_LENGTH, readAuthRedirectError, requestPasswordReset, stripAuthParameters, submitNewPassword } from "../lib/password-recovery";
import { api, readWorkspace, supabase, type Brand, type Account, type Snapshot, type Item } from "../lib/workspace-client";
import HomeWorkspace from "./home-workspace";
import { NavIcon } from "./nav-icon";
import { PlatformIcon } from "./platform-icon";
import type { Proposal } from "../lib/proposal";
import { BrandContextEditor } from "./brand-context-editor";
import Marketing from "./marketing";
import Research from "./research";
import Performance from "./performance";
import MediaLibrary from "./media-library";
import Library from "./library";
import EditorialProduction from "./editorial-production";
import SlideEditor from "./slide-editor";
import { readTikTokRedirect, TikTokAccounts } from "./tiktok";
import { FacebookAccounts } from "./facebook";
import Discover from "./discover";
import Community from "./community";
import { ProviderSettings } from "./provider-settings";
type Evidence={competitorRecords:number;competitorRecordsInPrompt?:number;competitorNames:string[];brands:number;accounts:number;followersMeasured:number;followers:number|null;postRecords:number;published:number;drafts:number;viewsMeasured:number;likesMeasured:number;accountCoverage:{platform:string;handle:string;published:number;viewsMeasured:number}[]};
type RunDetails={status:string;model:string;provider:string;durationMs:number;retryCount:number;
 rejections:string[];retrievedEvidence:unknown;includedEvidence:unknown;evidenceSelection?:unknown;
 supportingNotes?:{ref:string;title:string;link:string|null;supports:boolean;sharedTerms:string[]}[][]};
type Workflow={
 question:string;creationFormat:string;answer:string;review:string;revisionStatus:string;planningStatus:string;
 steps:{name:string;durationMs:number}[];evidence:Evidence|null;proposals:Proposal[];approved:string[];
 approvedDrafts:Record<string,string>;campaign:string;researchIds:string[];targetAccount:string;count:string;
 startDate:string;endDate:string;objective:string;stage:string;workflowError:string;runDetails:RunDetails|null;approvalMessage:string;
};
function workflowDefaults(key:string):Workflow{
 const question=key.endsWith(":advanced-analysis")?"Analyze the network and recommend three content experiments.":
  key.endsWith(":advanced-planning")?"Propose five posts tailored to our account strategies and calendar.":
  "Find content ideas suited to my brand and audience.";
 return {question,creationFormat:"any",answer:"",review:"",revisionStatus:"",planningStatus:"",
  steps:[],evidence:null,proposals:[],approved:[],approvedDrafts:{},campaign:"",researchIds:[],targetAccount:"",
  count:"3",startDate:"",endDate:"",objective:"",stage:"",workflowError:"",runDetails:null,approvalMessage:""};
}
const sections=[
 {label:"Home",tabs:["Overview"]},
 {label:"Discover",tabs:["Discover","Research Library","Competitor Intelligence","AI Intelligence"]},
 {label:"Studio",tabs:["Content Factory","Content Planning","Slide Editor"]},
 {label:"Assets",tabs:["Media Library"]},
 {label:"Community",tabs:["Community"]},
 {label:"Calendar",tabs:["Content Calendar"]},
 {label:"Analytics",tabs:["Analytics","Post Tracker"]},
 {label:"Settings",tabs:["Social Accounts","Brand Studio","Account Strategy","Historical Import","Integrations"]},
];
const tabLabels:Record<string,string>={"Slide Editor":"Slideshows","Analytics":"Overview","Social Accounts":"Accounts","Post Tracker":"Posts","Content Factory":"Projects","Content Planning":"Plan & review","Research Library":"Research","Competitor Intelligence":"Competitors","Media Library":"Assets","AI Intelligence":"Advanced analysis","Brand Studio":"Brands","Account Strategy":"Account strategy","Historical Import":"Import posts","Integrations":"Connections"};
const navNames:Record<string,string>={"Overview":"Home","Competitor Intelligence":"Intelligence","AI Intelligence":"AI agents","Content Planning":"Content planner","Content Calendar":"Calendar","Content Factory":"Production studio","Media Library":"Media library","Post Tracker":"Post tracker","Historical Import":"Import posts","Account Strategy":"Account strategy","Brand Studio":"Brands","Social Accounts":"Social accounts"};
const descriptions:Record<string,string>={"Research Library":"Discover original approaches from sourced creative research.","Slide Editor":"Create, edit and export brand slideshows.","Overview":"Your brands, content and performance in one workspace.","Analytics":"Measure published content across your media network.","Social Accounts":"Your registered accounts and public profile observations.","Competitor Intelligence":"Discover patterns in competitor content and source evidence.","AI Intelligence":"Run research-informed local LangGraph workflows.","Content Planning":"Develop original content, review it and approve calendar drafts.","Content Calendar":"Organize publication dates and campaign drafts.","Content Factory":"Develop ideas into scripts and approved production briefs.","Media Library":"Organize private reusable brand assets for creative work.","Post Tracker":"Record and compare the performance of individual posts.","Historical Import":"Add verified historical posts from account exports.","Account Strategy":"Set the creative direction and objective of each channel.","Brand Studio":"Manage independent brands in your network.","Integrations":"Manage connections and understand service availability."};
export default function Home(){
 const [session,setSession]=useState<Session|null|undefined>(undefined);
 const [recovering,setRecovering]=useState(false);
 const [recoveryBusy,setRecoveryBusy]=useState(false);
 const [recoveryError,setRecoveryError]=useState("");
 const [notice,setNotice]=useState("");
 useEffect(()=>{
  if(!supabase)return;
  // An invalid or expired recovery link arrives as error parameters; show them once, then clean the address bar.
  const redirectError=readAuthRedirectError(window.location.href);
  if(redirectError){
   window.history.replaceState(null,"",stripAuthParameters(window.location.href));
   queueMicrotask(()=>setNotice(redirectError));
  }
  const {data:{subscription}}=supabase.auth.onAuthStateChange((event,next)=>{
   if(event==="PASSWORD_RECOVERY"){setRecovering(true);window.history.replaceState(null,"",stripAuthParameters(window.location.href));}
   if(event==="SIGNED_OUT")setRecovering(false);
   setSession(next);
  });
  return ()=>subscription.unsubscribe();
 },[]);
 async function resetPassword(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(!supabase||recoveryBusy)return;
  const d=new FormData(event.currentTarget);
  setRecoveryBusy(true);
  setRecoveryError("");
  try{
   const result=await submitNewPassword(supabase.auth,String(d.get("password")??""),String(d.get("confirm")??""));
   if(!result.ok){setRecoveryError(result.message);return;}
   setRecovering(false);
   setNotice("Your password was updated. You are signed in.");
  }catch(error){
   setRecoveryError(error instanceof Error?error.message:"Could not update your password.");
  }finally{
   setRecoveryBusy(false);
  }
 }
 async function cancelRecovery(){
  if(!supabase)return;
  setRecoveryBusy(true);
  try{await supabase.auth.signOut({scope:"local"});}finally{setRecoveryBusy(false);setRecovering(false);}
 }
 if(supabase&&session===undefined)return <main className="workspace" aria-busy="true">Restoring your session…</main>;
 if(recovering&&session)return <main className="workspace"><section className="panel login">
  <h1>Choose a new password</h1>
  <p>Signed in from a password reset link{session.user.email?" for "+session.user.email:""}. Use at least {MIN_PASSWORD_LENGTH} characters.</p>
  <form onSubmit={resetPassword}>
   <label>New password<input name="password" type="password" autoComplete="new-password" minLength={MIN_PASSWORD_LENGTH} required/></label>
   <label>Confirm new password<input name="confirm" type="password" autoComplete="new-password" minLength={MIN_PASSWORD_LENGTH} required/></label>
   <button className="primary" disabled={recoveryBusy}>Save password</button>
  </form>
  <button type="button" disabled={recoveryBusy} onClick={()=>void cancelRecovery()}>Cancel and sign out</button>
  {recoveryError&&<p role="alert">{recoveryError}</p>}
 </section></main>;
 return <Workspace key={session?.user.id??"signed-out"} token={session?.access_token??""} email={session?.user.email??""} notice={notice}/>;
}
function PasswordResetRequest(){
 const [open,setOpen]=useState(false);
 const [busy,setBusy]=useState(false);
 const [result,setResult]=useState<{ok:boolean;message:string}|null>(null);
 if(!supabase)return null;
 if(!open)return <button type="button" onClick={()=>setOpen(true)}>Forgot your password?</button>;
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(!supabase||busy)return;
  const email=String(new FormData(event.currentTarget).get("email")??"");
  setBusy(true);setResult(null);
  try{setResult(await requestPasswordReset(supabase.auth,email,window.location.origin+window.location.pathname));}
  catch(error){setResult({ok:false,message:error instanceof Error?error.message:"Could not send a reset link."});}
  finally{setBusy(false);}
 }
 return <form onSubmit={submit} aria-label="Reset password">
  <h3>Reset your password</h3>
  <label>Account email<input name="email" type="email" autoComplete="email" required/></label>
  <button disabled={busy}>Send reset link</button>
  <button type="button" disabled={busy} onClick={()=>{setOpen(false);setResult(null);}}>Back to sign in</button>
  {result&&<p role={result.ok?"status":"alert"}>{result.message}</p>}
 </form>;
}
function Workspace({token,email,notice=""}:{token:string;email:string;notice?:string}){
 const [editorDirty,setEditorDirty]=useState(false);
 const [theme,setTheme]=useState<"light"|"dark">("light");

 const [brands,setBrands]=useState<Brand[]>([]);
 const [items,setItems]=useState<Item[]>([]);
 const [accounts,setAccounts]=useState<Account[]>([]);
 const [snapshots,setSnapshots]=useState<Snapshot[]>([]);
 const [filter,setFilter]=useState("all");
 const [tab,setTab]=useState("Overview");
 const [mode,setMode]=useState<"analysis"|"planning">("analysis");
 const workflowKey=filter+(tab==="AI Intelligence"?":advanced-"+mode:":planning");
 const [workflows,setWorkflows]=useState<Record<string,Workflow>>({});
 const workflow=workflows[workflowKey]??workflowDefaults(workflowKey);
 const {question,creationFormat,answer,review,revisionStatus,planningStatus,steps,evidence,proposals,
  approved,approvedDrafts,campaign,researchIds,targetAccount,count,startDate,endDate,objective,
  stage,runDetails,workflowError,approvalMessage}=workflow;
 function updateWorkflow<K extends keyof Workflow>(field:K, value:Workflow[K] | ((current:Workflow[K])=>Workflow[K]), key=workflowKey){
  setWorkflows(current=>{
   const previous=current[key]??workflowDefaults(key);
   const next=typeof value==="function"?value(previous[field]):value;
   return {...current,[key]:{...previous,[field]:next}};
  });
 }
 const setQuestion=(value:string)=>updateWorkflow("question",value);
 const setCreationFormat=(value:string)=>updateWorkflow("creationFormat",value);
 const setAnswer=(value:string)=>updateWorkflow("answer",value);
 const setReview=(value:string)=>updateWorkflow("review",value);
 const setRevisionStatus=(value:string)=>updateWorkflow("revisionStatus",value);
 const setPlanningStatus=(value:string)=>updateWorkflow("planningStatus",value);
 const setSteps=(value:Workflow["steps"])=>updateWorkflow("steps",value);
 const setEvidence=(value:Evidence|null)=>updateWorkflow("evidence",value);
 const setProposals=(value:Proposal[])=>updateWorkflow("proposals",value);
 const setApproved=(value:string[]|((current:string[])=>string[]))=>updateWorkflow("approved",value);
 const setApprovedDrafts=(value:Record<string,string>|((current:Record<string,string>)=>Record<string,string>))=>updateWorkflow("approvedDrafts",value);
 const setCampaign=(value:string)=>updateWorkflow("campaign",value);
 const setTargetAccount=(value:string)=>updateWorkflow("targetAccount",value);
 const setCount=(value:string)=>updateWorkflow("count",value);
 const setStartDate=(value:string)=>updateWorkflow("startDate",value);
 const setEndDate=(value:string)=>updateWorkflow("endDate",value);
 const setObjective=(value:string)=>updateWorkflow("objective",value);
 const setStage=(value:string)=>updateWorkflow("stage",value);
 const setRunDetails=(value:Workflow["runDetails"])=>updateWorkflow("runDetails",value);
 const setApprovalMessage=(value:string)=>updateWorkflow("approvalMessage",value);
 const [calendarPost,setCalendarPost]=useState("");
 const [calendarVisit,setCalendarVisit]=useState(0);
 const plannerRequests=useRef(new Map<string,AbortController>());
 useEffect(()=>{
  const requests=plannerRequests.current;
  return()=>{for(const request of requests.values())request.abort()};
 },[]);
 const [approvalBusy,setApprovalBusy]=useState(false);
 async function approve(p:Proposal){if(approvalBusy)return;setApprovalBusy(true);setApprovalMessage("");try{const r=await fetch("/api/intelligence/approve",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify({...p,campaign})});const result=await r.json();if(!r.ok)throw Error(result.error||"Approval failed");setApproved(prev=>[...prev,JSON.stringify(p)]);if(typeof result.id==="string")setApprovedDrafts(prev=>({...prev,[JSON.stringify(p)]:result.id}));setApprovalMessage(result.alreadyAdded?"This title has already been added to the calendar.":"Saved as a calendar draft.");}catch(e){setApprovalMessage(e instanceof Error?e.message:"Approval failed");}finally{setApprovalBusy(false);}}
 const [selected,setSelected]=useState("");
 const [message,setMessage]=useState("");
 const [busy,setBusy]=useState(false);
 const [workspaceStatus,setWorkspaceStatus]=useState<"loading"|"ready"|"error">("loading");
 useEffect(()=>{
  let active=true;
  void Promise.resolve().then(()=>{
   if(!active)return;
   const result=readTikTokRedirect();
   if(result){setTab("Social Accounts");setMessage(result)}
  });
  return()=>{active=false};
 },[]);
 function applyWorkspace([b,i,a,m]:Awaited<ReturnType<typeof readWorkspace>>){
  setBrands(b);setItems(i);setAccounts(a);setSnapshots(m);setWorkspaceStatus("ready");
  setSelected(old=>b.some((x:Brand)=>x.id===old)?old:b[0]?.id||"");
 }
 async function load(t:string){try{applyWorkspace(await readWorkspace(t))}catch(e){setWorkspaceStatus("error");throw e}}
 useEffect(()=>{
  if(!token)return;
  let active=true;
  readWorkspace(token).then(rows=>{if(active)applyWorkspace(rows)}).catch(()=>{if(active){setWorkspaceStatus("error");setMessage("Could not load your workspace. Check your connection or sign in again.")}});
  return ()=>{active=false};
 },[token]);
 async function run(work:()=>Promise<void>){setBusy(true);setMessage("");try{await work()}catch(e){setMessage(e instanceof Error?e.message:"Unexpected error.")}finally{setBusy(false)}}
 function login(e:FormEvent<HTMLFormElement>){e.preventDefault();const d=new FormData(e.currentTarget);void run(async()=>{if(!supabase)throw Error("Configure Supabase in dashboard/.env.local.");
 const {error}=await supabase.auth.signInWithPassword({email:String(d.get("email")),password:String(d.get("password"))});
 if(error)throw Error(error.message);
 })}
 function signOut(){
  if(editorDirty&&!window.confirm("Discard unsaved slideshow changes?"))return;
  void run(async()=>{const result=await supabase?.auth.signOut({scope:"local"});if(result?.error)throw Error(result.error.message)});
 }

 function createBrand(e:FormEvent<HTMLFormElement>){e.preventDefault();const f=e.currentTarget,d=new FormData(f);void run(async()=>{await api("/rest/v1/brands",token,"POST",{name:d.get("name"),niche:d.get("niche"),audience:d.get("audience"),monthly_budget_cents:Math.round(Number(d.get("budget"))*100),identity:{color:d.get("color"),tone:d.get("tone")}});await load(token);f.reset();setMessage("Brand created.")})}
 function createItem(e:FormEvent<HTMLFormElement>){e.preventDefault();const f=e.currentTarget,d=new FormData(f);void run(async()=>{await api("/rest/v1/content_items",token,"POST",{brand_id:selected,title:d.get("title"),format:d.get("format"),script:d.get("script")});await load(token);f.reset()})}
 async function change(table:string,id:string,status:string){await run(async()=>{await api("/rest/v1/"+table+"?id=eq."+id,token,"PATCH",{status});await load(token)})}
 const isMainBrand=(b:Brand)=>b.name.toLowerCase().replace(/[^a-z0-9]/g,"")==="fitwithjim";
 const mainBrands=brands.filter(isMainBrand);
 const networkBrands=brands.filter(b=>!isMainBrand(b));
 const visibleAccounts=accounts.filter(a=>filter==="all"||a.brand_id===filter);
 const rows=visibleAccounts.map(a=>({account:a,snapshot:snapshots.find(s=>s.account_id===a.id)}));
 const totals=rows.reduce((v,r)=>({followers:v.followers+(r.snapshot?.followers??0),coverage:v.coverage+(r.snapshot?.followers!=null?1:0),views:v.views+(r.snapshot?.lifetime_views??0),viewCoverage:v.viewCoverage+(r.snapshot?.lifetime_views!=null?1:0)}),{followers:0,coverage:0,views:0,viewCoverage:0});
 const fmt=(v:number|null|undefined)=>v==null?"—":v.toLocaleString();
 function changeScope(id:string){
  if(id===filter)return true;
  if(editorDirty&&!window.confirm("Discard unsaved slideshow changes?"))return false;
  setEditorDirty(false);setFilter(id);if(id!=="all")setSelected(id);setCalendarPost("");return true;
 }
 function navigate(t:string,postId?:string){if(t===tab&&!postId)return true;if(editorDirty&&!window.confirm("Discard unsaved slideshow changes?"))return false;
  if(t==="Content Calendar"){setCalendarPost(postId??"");setCalendarVisit(v=>v+1);}
  setEditorDirty(false);setTab(t);setMessage("");return true;
 }
 return <main className="shell" data-theme={theme}><aside><div className="logo"><span className="logo-mark" aria-hidden="true">M<span>.</span></span><span>media engine</span></div><nav aria-label="Workspace navigation">{sections.filter(g=>g.label!=="Settings").map(g=><button key={g.label} className={g.tabs.includes(tab)?"active":""} aria-current={g.tabs.includes(tab)?"page":undefined} disabled={busy||approvalBusy||!token} onClick={()=>navigate(g.tabs[0])}><NavIcon tab={g.tabs[0]}/><span>{g.label}</span></button>)}</nav><div className="sidebar-footer"><button className={"settings-link"+(sections.find(g=>g.label==="Settings")?.tabs.includes(tab)?" active":"")} disabled={busy||approvalBusy||!token} onClick={()=>navigate("Social Accounts")}><NavIcon tab="Integrations"/>Settings</button><div className="sidebar-status"><span className="status-dot"/>{token?"Private workspace":"Sign in to continue"}</div><button className="theme-button" onClick={()=>setTheme(t=>t==="light"?"dark":"light")}>{theme==="light"?"Dark appearance":"Light appearance"}<span aria-hidden="true">{theme==="light"?"☾":"☀"}</span></button></div></aside><section className="workspace"><header><div><h1>{sections.find(g=>g.tabs.includes(tab))?.label||navNames[tab]||tab}</h1><p className="muted">{descriptions[tab]}</p></div>{token&&<div className="toolbar-actions"><label className="workspace-scope"><span className="sr-only">Working brand</span><select aria-label="Working brand" value={filter} disabled={busy||approvalBusy} onChange={e=>changeScope(e.target.value)}><option value="all">All brands</option>{mainBrands.length>0&&<optgroup label="FitWithJim">{mainBrands.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</optgroup>}{networkBrands.length>0&&<optgroup label="Media Network">{networkBrands.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</optgroup>}</select></label><button disabled={busy||approvalBusy} onClick={signOut}>Sign out</button></div>}</header>{token&&sections.some(g=>g.tabs.includes(tab)&&g.tabs.length>1)&&<div className="page-tabs" aria-label="Page sections">{(sections.find(g=>g.tabs.includes(tab))?.tabs??[]).map(t=><button key={t} className={t===tab?"selected":""} aria-current={t===tab?"page":undefined} disabled={busy||approvalBusy} onClick={()=>navigate(t)}>{tabLabels[t]||navNames[t]||t}</button>)}</div>}{notice&&<p role="status" className="notice">{notice}</p>}{message&&<p role="status" className="notice">{message}</p>}{token&&workspaceStatus==="loading"&&<p role="status" className="notice">Loading your workspace…</p>}{token&&workspaceStatus==="ready"&&!brands.length&&<section className="panel workspace-empty"><h2>No brands available for this login</h2><p>Signed in as {email||"this account"}. If you expected existing brands, check that this is the original workspace login. Your records are not deleted.</p><div className="toolbar-actions"><button disabled={busy} onClick={()=>void run(()=>load(token))}>Reload workspace</button><button onClick={()=>navigate("Brand Studio")}>Manage brands</button></div></section>}{token&&workspaceStatus==="error"&&<button disabled={busy} onClick={()=>void run(()=>load(token))}>Retry workspace load</button>}{!token?<section className="panel login"><h2>Sign in to your workspace</h2><p>Use an account created in Supabase Authentication.</p><form onSubmit={login}><label>Email<input name="email" type="email" required/></label><label>Password<input name="password" type="password" required/></label><button className="primary" disabled={busy}>Sign in</button></form><div className="password-reset"><PasswordResetRequest/></div>{!supabase&&<p className="notice">Supabase environment configuration missing.</p>}<EditorialProduction/></section>:<>{tab==="Overview"&&<HomeWorkspace key={filter} brandId={filter} token={token} accounts={visibleAccounts} items={items.filter(i=>filter==="all"||i.brand_id===filter)} brandName={brands.find(b=>b.id===filter)?.name} navigate={navigate}/>}
{tab==="Discover"&&<Discover key={filter+":"+brands.length} token={token} brands={[...networkBrands,...mainBrands].filter(b=>filter==="all"||b.id===filter)} accounts={visibleAccounts} openDraft={id=>navigate("Content Calendar",id)}/>}
{tab==="Community"&&<Community key={filter+":"+brands.length} token={token} brands={[...mainBrands,...networkBrands].filter(b=>filter==="all"||b.id===filter)}/>}
{tab==="Analytics"&&<Performance key={filter} token={token} accounts={accounts} brandId={filter}/>}
{tab==="Social Accounts"&&<><TikTokAccounts token={token} brands={brands.filter(b=>filter==="all"||b.id===filter)} accounts={visibleAccounts} snapshots={snapshots} refresh={()=>load(token)}/><FacebookAccounts token={token} accounts={visibleAccounts} refresh={()=>load(token)}/></>}
{tab==="Social Accounts"&&<section className="panel analytics"><header><div><h2>Network performance</h2><p className="muted">Latest stored public profile observations. Not live account insights.</p></div><button disabled={busy} onClick={()=>void run(()=>load(token))}>Reload stored data</button></header><div className="metrics analytics-metrics"><div className="panel"><p>Reported followers</p><strong>{totals.coverage?fmt(totals.followers):"—"}</strong><small>{totals.coverage} of {rows.length} accounts measured</small></div><div className="panel"><p>Reported lifetime views</p><strong>{totals.viewCoverage?fmt(totals.views):"—"}</strong><small>{totals.viewCoverage} of {rows.length} accounts measured</small></div><div className="panel"><p>Registered accounts</p><strong>{rows.length}</strong></div></div><div className="table-scroll"><table><thead><tr>{["Platform","Account","Brand","Followers","Published count","Lifetime views","Observation"].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{rows.map(({account:a,snapshot:s})=><tr key={a.id}><td><span className="platform-label"><PlatformIcon platform={a.platform}/>{a.platform}</span></td><td>{a.profile_url&&a.profile_url.startsWith("https://")?<a href={a.profile_url} target="_blank" rel="noreferrer">@{a.handle}</a>:"@"+a.handle}</td><td>{brands.find(b=>b.id===a.brand_id)?.name??"—"}</td><td>{fmt(s?.followers)}</td><td>{fmt(s?.published_count)}</td><td>{fmt(s?.lifetime_views)}</td><td>{s?<><small>{new Date(s.observed_at).toLocaleDateString()}</small><small>{s.source}</small></>:a.retrieval_status==="unavailable"?"Unavailable":"Pending"}</td></tr>)}</tbody></table></div><p className="muted">Follower totals are not unique people. View counts are partial lifetime totals, not period totals. Published counts differ by platform. Missing values are not zero.</p></section>}{["Account Strategy","Content Calendar","Post Tracker"].includes(tab)&&<Marketing key={tab+"-"+filter+(tab==="Content Calendar"?"-"+calendarVisit:"")} token={token} tab={tab} brandId={filter} initialPostId={tab==="Content Calendar"?calendarPost:undefined}/>}{(tab==="AI Intelligence"||tab==="Content Planning")&&<section className="agent-page"><div className="section-heading"><h2>{tab==="Content Planning"?"Create content":"Advanced analysis"}</h2><small>{tab==="Content Planning"?"Plan → Review → Calendar":"Optional research tools"}</small></div><form className="agent-composer" onSubmit={e=>{e.preventDefault();if(plannerRequests.current.has(workflowKey))return;setRunDetails(null);setAnswer("");setReview("");setRevisionStatus("");setPlanningStatus("");setSteps([]);setEvidence(null);setProposals([]);setApproved([]);setApprovedDrafts({});setApprovalMessage("");updateWorkflow("workflowError","");void (async()=>{const request=new AbortController();plannerRequests.current.set(workflowKey,request);setStage("Starting workflow");try{const r=await fetch("/api/intelligence",{method:"POST",signal:request.signal,headers:{Accept:"application/x-ndjson","Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify({question:tab==="Content Planning"&&creationFormat!=="any"?("Preferred content format: "+creationFormat+". "+question).slice(0,1500):question,brandId:filter,mode:tab==="Content Planning"?"planning":mode,researchIds,accountId:targetAccount||undefined,count:count?Number(count):undefined,startDate:startDate||undefined,endDate:endDate||undefined,campaign,objective})});const result=await readPlannerResponse(r,setStage);setRunDetails(result);setAnswer(result.answer);setReview(result.review||"");setRevisionStatus(result.revisionStatus||"");setPlanningStatus(result.planningStatus||"");setSteps(result.steps||[]);setEvidence(result.evidenceSummary||null);setProposals(result.proposals||[])}catch(error){updateWorkflow("workflowError",request.signal.aborted?"Workflow cancelled.":error instanceof Error?error.message:"Workflow failed.")}finally{plannerRequests.current.delete(workflowKey);setStage("")}})()}}>{tab==="AI Intelligence"&&<label>Workflow<select disabled={!!stage} value={mode} onChange={e=>setMode(e.target.value==="planning"?"planning":"analysis")}><option value="analysis">Marketing analysis</option><option value="planning">Content planning + quality review</option></select></label>}{(tab==="Content Planning"||mode==="planning")&&<><div className="creation-fields">
 <label>Target account<select value={targetAccount} onChange={e=>setTargetAccount(e.target.value)} disabled={!!stage}><option value="">Use selected brand / all brands</option>{visibleAccounts.map(a=><option key={a.id} value={a.id}>{a.platform} · @{a.handle}</option>)}</select></label>
 <label>Content format<select value={creationFormat} onChange={e=>setCreationFormat(e.target.value)} disabled={!!stage}><option value="any">Any format</option><option value="short video">Video</option><option value="slideshow">Slideshow</option><option value="image">Image</option><option value="text">Text</option></select></label>
 <label>Proposal count<select value={count} onChange={e=>setCount(e.target.value)} disabled={!!stage}><option value="">Use request</option>{[1,2,3,4,5].map(n=><option key={n}>{n}</option>)}</select></label>
 </div><details className="agent-details"><summary>Optional dates & campaign</summary><div className="planner-scope-fields">
 <label>Start date<input type="date" value={startDate} max={endDate||undefined} onChange={e=>setStartDate(e.target.value)} disabled={!!stage}/></label>
 <label>End date<input type="date" value={endDate} min={startDate||undefined} onChange={e=>setEndDate(e.target.value)} disabled={!!stage}/></label>
 <label>Campaign<input value={campaign} maxLength={150} onChange={e=>setCampaign(e.target.value)} disabled={!!stage}/></label>
 <label>Marketing objective<input value={objective} maxLength={300} onChange={e=>setObjective(e.target.value)} disabled={!!stage}/></label>
 </div></details></>}<label><span>Your request</span><textarea placeholder="What would you like to create or analyze?" value={question} maxLength={1500} disabled={!!stage} required onChange={e=>setQuestion(e.target.value)}/></label><button className="primary" disabled={!!stage||!visibleAccounts.length}>{stage?"Working…":tab==="Content Planning"?"Generate content plan":"Run analysis"}</button>{stage&&<div role="status" className="toolbar-actions"><span>{stage}</span><button type="button" onClick={()=>plannerRequests.current.get(workflowKey)?.abort()}>Cancel workflow</button></div>}</form>{workflowError&&<p role="alert">{workflowError}</p>}{runDetails&&<details className="agent-details"><summary>{runDetails.status} · {runDetails.provider} · {runDetails.model} · {(runDetails.durationMs/1000).toFixed(1)} s · {runDetails.retryCount} retries</summary>{runDetails.rejections.length>0&&<ul>{runDetails.rejections.map((reason,i)=><li key={i}>{reason}</li>)}</ul>}<details><summary>Retrieved and included evidence</summary><pre style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{JSON.stringify({retrieved:runDetails.retrievedEvidence,selection:runDetails.evidenceSelection,included:runDetails.includedEvidence},null,2)}</pre></details></details>}{steps.length>0&&<details className="agent-details"><summary>Workflow activity · {steps.length} steps</summary>{steps.map((s,i)=><p key={i}>{s.name} · {s.durationMs<1?"<1 ms":s.durationMs<1000?s.durationMs.toFixed(1)+" ms":(s.durationMs/1000).toFixed(2)+" s"}</p>)}</details>}{evidence&&<details className="agent-details"><summary>Evidence · {evidence.published} posts · {evidence.competitorRecords??0} competitor observations</summary><p className="muted">Actual stored records in this run, not live research. Missing metrics are unknown.</p><div className="metrics">{[["Brands",evidence.brands],["Accounts",evidence.accounts],["Followers measured",evidence.followersMeasured+" / "+evidence.accounts],["Reported followers",fmt(evidence.followers)],["Published posts",evidence.published],["Drafts",evidence.drafts],["Posts with views",evidence.viewsMeasured],["Posts with likes",evidence.likesMeasured]].map(([label,value])=><div className="panel" key={label}><p className="muted">{label}</p><strong>{value}</strong></div>)}</div><div className="table-scroll"><table><thead><tr><th>Platform</th><th>Account</th><th>Published records</th><th>Posts with views</th></tr></thead><tbody>{evidence.accountCoverage.map(a=><tr key={a.platform+a.handle}><td><span className="platform-label"><PlatformIcon platform={a.platform}/>{a.platform}</span></td><td>@{a.handle}</td><td>{a.published}</td><td>{a.viewsMeasured}</td></tr>)}</tbody></table></div><p className="muted">Competitor records retrieved: {evidence.competitorRecords??0} ({evidence.competitorNames?.join(", ")||"none"}); {evidence.competitorRecordsInPrompt??Math.min(evidence.competitorRecords,12)} included in model context. Live private analytics are not connected. Coverage is limited to fetched records.</p></details>}{!proposals.length&&planningStatus&&<p role="status">{planningStatus}</p>}{proposals.length>0?<section className="proposal-section"><div className="section-heading"><h2>Review content ideas</h2>{approved.length>0&&<button onClick={()=>navigate("Content Calendar")} disabled={busy||approvalBusy}>Open calendar</button>}</div>{planningStatus&&<p className="notice" role="status">{planningStatus}</p>}{revisionStatus&&<p className="notice">{revisionStatus}</p>}<label>Calendar campaign<input value={campaign} maxLength={150} onChange={e=>setCampaign(e.target.value)}/></label>{approvalMessage&&<p className="notice" role="status">{approvalMessage}</p>}{review&&<details className="agent-details"><summary>Final review before approving</summary><p style={{whiteSpace:"pre-wrap"}}>{review}</p></details>}<p className="muted">Passed field, account, date and title checks against loaded records. Review the content before adding it to the calendar.</p>{proposals.map((p,i)=>{const a=accounts.find(a=>a.id===p.accountId);return <article key={i} className="panel proposal-card"><p className="eyebrow">{a?.platform||"Account"} {a&&"@"+a.handle} · {p.format} · {p.plannedDate}</p><h3>{p.title}</h3><p><b>Hook: </b>{p.hook}</p>{(runDetails?.supportingNotes?.[i]??[]).some(n=>n.supports)&&<p className="muted">Brand notes from your vault: {(runDetails?.supportingNotes?.[i]??[]).filter(n=>n.supports).map((n,k)=><span key={n.ref}>{k>0&&", "}{n.link?<a href={n.link}>{n.title}</a>:n.title} ({n.ref})</span>)}</p>}<details><summary>Creative brief</summary><p>{p.outline}</p><p><b>CTA: </b>{p.cta}</p><p><b>Measure: </b>{p.metric}</p></details><button className="primary" disabled={approvalBusy||busy||approved.includes(JSON.stringify(p))} onClick={()=>void approve(p)}>{approved.includes(JSON.stringify(p))?"Added to calendar":approvalBusy?"Saving…":"Approve and add as draft"}</button>{approvedDrafts[JSON.stringify(p)]&&<button disabled={busy||approvalBusy} onClick={()=>navigate("Content Calendar",approvedDrafts[JSON.stringify(p)])}>Open draft</button>}</article>})}</section>:answer&&<div className="panel" style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}><h3>Result / proposal</h3>{answer}</div>}{review&&proposals.length===0&&<div className="panel" style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}><h3>Advisory quality review</h3>{review}<p className="muted">Review manually before adding to your content calendar.</p></div>}<p className="muted">Recommendations require human review. Approvals save drafts only. Nothing is published automatically.</p></section>}{(tab==="Competitor Intelligence"||tab==="Historical Import")&&<Research key={tab+"-"+filter} token={token} tab={tab} brands={brands} accounts={accounts} brandId={filter}/>}{tab==="Media Library"&&<MediaLibrary key={filter} token={token} brands={brands} brandId={filter}/>}{tab==="Brand Studio"&&<div className="columns"><section className="panel"><h2>Your brands</h2>{!brands.length&&<p>No brands yet. Create your first one.</p>}{brands.map(b=><div className="brand" key={b.id}><button onClick={()=>{if(changeScope(b.id)){setSelected(b.id);setTab("Content Factory")}}}><span className="dot" style={{background:b.identity.color||"#94a3b8"}}/>{b.name}</button><p>{b.niche} · {b.audience}</p><small>CAD {(b.monthly_budget_cents/100).toFixed(2)} monthly budget (planning only)</small><BrandContextEditor name={b.name} audience={b.audience} identity={b.identity} busy={busy} onSave={update=>run(async()=>{await api("/rest/v1/brands?id=eq."+b.id,token,"PATCH",update);await load(token);setMessage("Brand planning context saved.")})}/><select aria-label={"Status for "+b.name} value={b.status} disabled={busy} onChange={e=>void change("brands",b.id,e.target.value)}>{["draft","active","paused","archived"].map(s=><option key={s}>{s}</option>)}</select></div>)}</section><section className="panel"><h2>Create brand</h2><form onSubmit={createBrand}><label>Name<input name="name" required maxLength={100}/></label><label>Niche<input name="niche"/></label><label>Audience<input name="audience"/></label><label>Personality<input name="tone"/></label><label>Colour<input name="color" type="color" defaultValue="#75e1b5"/></label><label>Monthly budget (CAD)<input name="budget" type="number" min="0" max="1000000" step=".01" defaultValue="0" required/></label><button className="primary" disabled={busy}>Create brand</button></form></section></div>}{tab==="Research Library"&&<><EditorialProduction onOpenStudio={()=>navigate("Content Factory")}/><Library key={filter} token={token} brandId={filter} onPlan={(recordId,brand)=>{if(filter!==brand&&!changeScope(brand))return;if(!navigate("Content Planning"))return;const key=brand+":planning";updateWorkflow("question","Create three original content ideas inspired by the selected research and adapted to this brand.",key);updateWorkflow("researchIds",[recordId],key);updateWorkflow("count","3",key)}}/></>}{tab==="Slide Editor"&&<SlideEditor key={filter} token={token} brands={brands} accounts={accounts} brandId={filter} onDirty={setEditorDirty} onPlan={()=>navigate("Content Planning")}/>}{tab==="Content Factory"&&<section className="editor-page"><EditorialProduction/><div className="editor-callout"><div><h2>Create with your AI agents</h2><p className="muted">Turn research into original production briefs.</p></div><button className="primary" disabled={busy} onClick={()=>navigate("Content Planning")}>Open AI planner →</button></div><div className="section-heading"><h2>Projects</h2><small>Scripts and production briefs</small></div><label>Brand<select value={filter==="all"?selected:filter} onChange={e=>{if(changeScope(e.target.value))setSelected(e.target.value)}}>{(filter==="all"?brands:brands.filter(b=>b.id===filter)).map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>{selected?<><details className="create-project"><summary>+ New project</summary><form onSubmit={createItem}><label>Title<input name="title" required maxLength={200}/></label><label>Format<select name="format">{["carousel","short_video","image","article"].map(f=><option key={f}>{f}</option>)}</select></label><label>Script / notes<textarea name="script"/></label><button className="primary" disabled={busy}>Create project</button></form></details>{!items.some(i=>i.brand_id===selected)&&<div className="panel empty-state"><h3>No projects yet</h3><p>Start with a new brief or use the AI planner.</p></div>}{items.filter(i=>i.brand_id===selected).map(i=><div className="project-row" key={i.id}><span className="record-icon"><NavIcon tab="Content Factory"/></span><div><b>{i.title}</b><small>{i.format.replaceAll("_"," ")}</small></div><select aria-label={"Stage for "+i.title} disabled={busy} value={i.status} onChange={e=>void change("content_items",i.id,e.target.value)}>{["idea","script","review","approved","archived"].map(s=><option key={s}>{s}</option>)}</select><details><summary>Brief</summary><p style={{whiteSpace:"pre-wrap"}}>{i.script||"No script yet."}</p></details></div>)}</>:<p>Create a brand first.</p>}</section>}{tab==="Integrations"&&<><ProviderSettings token={token}/><section className="panel"><h2>Integration status</h2><p>Supabase: signed in</p><p>LangGraph: core workflow engine</p><p>Ollama: local inference; verify via AI Intelligence</p><p>n8n: optional, not required</p><p>TikTok and Facebook connections are available under Settings → Accounts.</p><p>Publishing requires explicit approval and supported platform permissions. Calendar dates alone do not publish content.</p></section></>}</>}</section></main>
}
