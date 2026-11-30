"use client";
import {calendarPosts} from "../lib/calendar-query";
import {useEffect,useRef,useState,type FormEvent,type PointerEvent as ReactPointerEvent} from "react";
import {slideDocumentSchema, slideHeight as height, type Layer, type Slide} from "../lib/slides";
type Brand={id:string;name:string;identity?:{color?:string}};
type Account={id:string;brand_id:string;platform:string;handle:string};
type Draft={id:string;account_id:string;title:string;hook:string;planned_date:string|null};
type Project={id:string;brand_id:string;title:string;format:"vertical"|"portrait";caption:string;slides:Slide[];revision:number;updated_at:string;source_post_id?:string|null;source_account_id?:string|null};
type HistoryEntry=Pick<Project,"title"|"caption"|"slides">;
type Asset={name:string;id:string};
const base=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const uid=()=>crypto.randomUUID();
function headers(token:string){if(!base||!key)throw Error("Missing Supabase configuration");return {apikey:key,Authorization:"Bearer "+token};}
async function api(token:string,path:string,method="GET",body?:unknown){const r=await fetch(base+"/rest/v1/"+path,{method,headers:{...headers(token),"Content-Type":"application/json",Prefer:"return=representation"},body:body===undefined?undefined:JSON.stringify(body),cache:"no-store"});if(!r.ok)throw Error("Request failed ("+r.status+").");return r.json();}
async function storage(token:string,path:string,body?:unknown){const r=await fetch(base+"/storage/v1/"+path,{method:body===undefined?"GET":"POST",headers:{...headers(token),...(body===undefined?{}:{"Content-Type":"application/json"})},body:body===undefined?undefined:JSON.stringify(body),cache:"no-store"});if(!r.ok)throw Error("Media request failed ("+r.status+").");return r;}
const clamp=(v:number,min:number,max:number)=>Math.min(max,Math.max(min,v));
function newLayer(kind:Layer["kind"],h:number):Layer{return {id:uid(),kind,x:kind==="image"?0:80,y:kind==="image"?0:Math.round(h*.24),w:kind==="image"?1080:920,h:kind==="image"?h:kind==="shape"?320:300,color:kind==="shape"?"#087d4e":"#ffffff",text:kind==="text"?"Your headline": "",fontSize:90,align:"center",weight:700}}
function newSlide(h:number,title="",background="#18191b"):Slide{const layers:Layer[]=title?[{...newLayer("text",h),text:title}]:[];return {id:uid(),background,layers}}
function lines(ctx:CanvasRenderingContext2D,text:string,max:number){const out:string[]=[];for(const para of text.split("\n")){let line="";for(const word of para.split(/\s+/)){const next=line?line+" "+word:word;if(ctx.measureText(next).width<=max){line=next;continue}if(line)out.push(line);line="";for(const char of word){if(line&&ctx.measureText(line+char).width>max){out.push(line);line=char}else line+=char}}out.push(line)}return out}
function draw(canvas:HTMLCanvasElement,slide:Slide,h:number,images:Map<string,HTMLImageElement>,selection?:string,scale=1){const ctx=canvas.getContext("2d");if(!ctx)return;canvas.width=Math.round(1080*scale);canvas.height=Math.round(h*scale);ctx.setTransform(scale,0,0,scale,0,0);ctx.fillStyle=slide.background;ctx.fillRect(0,0,1080,h);for(const l of slide.layers){ctx.save();ctx.beginPath();ctx.rect(l.x,l.y,l.w,l.h);ctx.clip();if(l.kind==="shape"){ctx.fillStyle=l.color;ctx.fillRect(l.x,l.y,l.w,l.h)}else if(l.kind==="image"){const img=l.asset?images.get(l.asset):undefined;if(img){const scale=Math.max(l.w/img.naturalWidth,l.h/img.naturalHeight),w=img.naturalWidth*scale,ih=img.naturalHeight*scale;ctx.drawImage(img,l.x+(l.w-w)/2,l.y+(l.h-ih)/2,w,ih)}else{ctx.fillStyle="#44464a";ctx.fillRect(l.x,l.y,l.w,l.h);ctx.fillStyle="#ffffff";ctx.font="28px sans-serif";ctx.fillText("Image unavailable",l.x+12,l.y+38)}}else{let size=l.fontSize;let wrapped:string[]=[];for(;size>=12;size-=2){ctx.font=l.weight+" "+size+"px Arial, sans-serif";wrapped=lines(ctx,l.text,Math.max(1,l.w-16));if(wrapped.length*size*1.18<=l.h-12)break}size=Math.max(size,12);ctx.fillStyle=l.color;ctx.textAlign=l.align;ctx.textBaseline="top";const x=l.align==="center"?l.x+l.w/2:l.align==="right"?l.x+l.w-8:l.x+8;const y=l.y+Math.max(6,(l.h-wrapped.length*size*1.18)/2);wrapped.forEach((line,i)=>ctx.fillText(line,x,y+i*size*1.18));}ctx.restore()}
 if(selection){const l=slide.layers.find(x=>x.id===selection);if(l){ctx.strokeStyle="#16c98a";ctx.lineWidth=5;ctx.setLineDash([14,8]);ctx.strokeRect(l.x,l.y,l.w,l.h);ctx.setLineDash([])}}}
function SlideThumbnail({slide,h,images,version}:{slide:Slide;h:number;images:React.RefObject<Map<string,HTMLImageElement>>;version:number}){
 const thumbnail=useRef<HTMLCanvasElement>(null);
 useEffect(()=>{if(thumbnail.current)draw(thumbnail.current,slide,h,images.current,undefined,.15)},[slide,h,images,version]);
 return <canvas ref={thumbnail} className="slide-mini" aria-hidden="true" />;
}
function downloadBlob(blob:Blob,name:string){
 const url=URL.createObjectURL(blob), link=document.createElement("a");
 link.href=url;link.download=name;link.click();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function downloadPng(canvas:HTMLCanvasElement,name:string){
 canvas.toBlob(blob=>{if(blob)downloadBlob(blob,name+".png")},"image/png");
}
export default function SlideEditor({token,brands,accounts,brandId,onDirty,onPlan}:{token:string;brands:Brand[];accounts:Account[];brandId:string;onDirty:(v:boolean)=>void;onPlan:()=>void}){
 const [projects,setProjects]=useState<Project[]>([]),[drafts,setDrafts]=useState<Draft[]>([]),[project,setProject]=useState<Project|null>(null),[newOpen,setNewOpen]=useState(false),[newBrand,setNewBrand]=useState(brandId==="all"?brands[0]?.id||"":brandId),[draftId,setDraftId]=useState(""),[slideIndex,setSlideIndex]=useState(0),[layerId,setLayerId]=useState(""),[dirty,setDirty]=useState(false),[busy,setBusy]=useState(false),[notice,setNotice]=useState(""),[assets,setAssets]=useState<Asset[]>([]),[owner,setOwner]=useState(""),[assetName,setAssetName]=useState(""),[imageTick,setImageTick]=useState(0);
 const [exportAccount,setExportAccount]=useState(""),[exportDate,setExportDate]=useState("");
 const canvas=useRef<HTMLCanvasElement>(null),images=useRef(new Map<string,HTMLImageElement>()),drag=useRef<{id:string;startX:number;startY:number;x:number;y:number}|null>(null),loadingImages=useRef(new Set<string>());
 const mounted=useRef(true);
 const [past,setPast]=useState<HistoryEntry[]>([]),[future,setFuture]=useState<HistoryEntry[]>([]);
 const projectBrand=project?.brand_id,projectId=project?.id;
 const assetScope=useRef(0);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[]);
 const scope=brands.filter(b=>brandId==="all"||b.id===brandId);
 const h=project?height(project.format):1920;
 const slide=project?.slides[slideIndex];
 const layer=slide?.layers.find(l=>l.id===layerId);
 useEffect(()=>{let live=true;Promise.all([api(token,"slide_projects?select=*&order=updated_at.desc&limit=200"+(brandId==="all"?"":"&brand_id=eq."+brandId)),api(token,calendarPosts(brandId,"id,account_id,title,hook,planned_date","status=in.(draft,scheduled)&limit=500"))]).then(([p,d])=>{if(live){setProjects(p);setDrafts(d)}}).catch(e=>{if(live)setNotice(e.message)});return()=>{live=false}},[token,brandId]);
 useEffect(()=>{onDirty(dirty);const handler=(e:BeforeUnloadEvent)=>{if(dirty){e.preventDefault();e.returnValue=""}};window.addEventListener("beforeunload",handler);return()=>window.removeEventListener("beforeunload",handler)},[dirty,onDirty]);
 useEffect(()=>{if(!projectBrand)return;let live=true;async function get(){try{const r=await fetch(base+"/auth/v1/user",{headers:headers(token),cache:"no-store"});if(!r.ok)throw Error("Sign in again.");const user=await r.json();const resp=await storage(token,"object/list/media-engine-assets",{prefix:user.id+"/"+projectBrand,limit:1000,offset:0});const rows:Asset[]=await resp.json();if(live){setOwner(user.id);setAssets(rows.filter(x=>x.id&&x.name));setAssetName("")}}catch(e){if(live)setNotice(e instanceof Error?e.message:"Could not load media")}}void get();return()=>{live=false}},[token,projectBrand,projectId]);
 useEffect(()=>{
  if(!owner||!projectBrand||!project)return;
  const scopeVersion=assetScope.current;
  for(const name of new Set(project.slides.flatMap(s=>s.layers.flatMap(l=>l.kind==="image"&&l.asset?[l.asset]:[])))){
   if(images.current.has(name)||loadingImages.current.has(name)||!assets.some(a=>a.name===name))continue;
   loadingImages.current.add(name);
   const path=[owner,projectBrand,name].map(encodeURIComponent).join("/");
   storage(token,"object/authenticated/media-engine-assets/"+path).then(r=>r.blob()).then(blob=>{
    if(!mounted.current||scopeVersion!==assetScope.current)return;
    const url=URL.createObjectURL(blob),img=new Image();
    img.onload=()=>{
     URL.revokeObjectURL(url);
     if(!mounted.current||scopeVersion!==assetScope.current)return;
     images.current.set(name,img);loadingImages.current.delete(name);setImageTick(t=>t+1);
    };
    img.onerror=()=>{URL.revokeObjectURL(url);throwImageError("Could not decode a private image.")};
    img.src=url;
   }).catch(()=>throwImageError("Could not load a private image."));
   function throwImageError(message:string){
    if(!mounted.current||scopeVersion!==assetScope.current)return;
    loadingImages.current.delete(name);setNotice(message);
   }
  }
 },[project,projectBrand,owner,assets,token]);
 useEffect(()=>{if(canvas.current&&slide)draw(canvas.current,slide,h,images.current,layerId)},[slide,h,layerId,imageTick]);
 function snapshot():HistoryEntry|null{
  return project?{slides:project.slides,title:project.title,caption:project.caption}:null;
 }
 function remember(){
  const entry=snapshot();
  if(entry){setPast(old=>[...old.slice(-39),entry]);setFuture([])}
 }
 function restore(undo:boolean){
  const history=undo?past:future, next=history.at(-1), current=snapshot();
  if(!next||!current||busy)return;
  if(undo){setPast(past.slice(0,-1));setFuture([...future,current])}
  else{setFuture(future.slice(0,-1));setPast([...past,current])}
  setProject(p=>p?{...p,...next}:p);
  setSlideIndex(i=>Math.min(i,next.slides.length-1));setLayerId("");setDirty(true);
 }
 function edit(patch:Partial<Project>){remember();setProject(p=>p?{...p,...patch}:p);setDirty(true)}
 function updateSlide(fn:(s:Slide)=>Slide){if(!drag.current)remember();setProject(p=>p?{...p,slides:p.slides.map((s,i)=>i===slideIndex?fn(s):s)}:p);setDirty(true)}
 function patchLayer(id:string,patch:Partial<Layer>){updateSlide(s=>({...s,layers:s.layers.map(l=>l.id===id?{...l,...patch}:l)}))}
 function open(p:Project){if(dirty&&!window.confirm("Discard unsaved changes?"))return;if(!slideDocumentSchema.safeParse(p).success){setNotice("This project contains an invalid slide document.");return;}assetScope.current++;setPast([]);setFuture([]);images.current.clear();loadingImages.current.clear();setAssets([]);setOwner("");setAssetName("");setProject(p);setExportAccount("");setExportDate("");setSlideIndex(0);setLayerId("");setDirty(false);setNotice("");setNewOpen(false)}
 async function create(e:FormEvent<HTMLFormElement>){e.preventDefault();const d=new FormData(e.currentTarget),draft=drafts.find(x=>x.id===draftId),title=String(d.get("title")||draft?.title||"").trim(),format=String(d.get("format")) as Project["format"],template=String(d.get("template"));if(!title||!scope.some(b=>b.id===newBrand))return;setBusy(true);setNotice("");try{const ph=height(format);const slides=template==="blank"?[newSlide(ph)]:template==="story"?[newSlide(ph,title),newSlide(ph,"The problem"),newSlide(ph,"The payoff"),newSlide(ph,"What happens next?")]:[newSlide(ph,title,"#101113"),newSlide(ph,"Make the first point","#101113"),newSlide(ph,"Make the next point","#101113")];const rows=await api(token,"slide_projects","POST",{brand_id:newBrand,title,format,caption:(draft?.hook||"").slice(0,10000),source_post_id:draft?.id??null,source_account_id:draft?.account_id??null,slides});if(rows.length!==1)throw Error("Project was not created");setProjects(old=>[rows[0],...old]);open(rows[0]);}catch(e){setNotice(e instanceof Error?e.message:"Create failed")}finally{setBusy(false)}}
 async function save(){if(!project||busy)return;setBusy(true);setNotice("");try{if(!project.title.trim())throw Error("Project needs a title.");if(!slideDocumentSchema.safeParse(project).success)throw Error("Check layer bounds, slide limits and image references before saving.");const rows=await api(token,"slide_projects?id=eq."+project.id+"&revision=eq."+project.revision,"PATCH",{title:project.title.trim(),caption:project.caption,slides:project.slides,revision:project.revision+1,updated_at:new Date().toISOString()});if(rows.length!==1)throw Error("This project changed elsewhere. Your local changes are retained; export before reopening.");setProject(rows[0]);setProjects(old=>old.map(p=>p.id===rows[0].id?rows[0]:p));setDirty(false);setNotice("Saved revision "+rows[0].revision+".")}catch(e){setNotice(e instanceof Error?e.message:"Save failed")}finally{setBusy(false)}}
 function add(kind:Layer["kind"]){if(!slide||slide.layers.length>=60)return;const l=newLayer(kind,h);if(kind==="image"){if(!assetName)return;l.asset=assetName}updateSlide(s=>({...s,layers:[...s.layers,l]}));setLayerId(l.id)}
 function moveLayer(delta:number){if(!layer)return;updateSlide(s=>{const layers=[...s.layers],i=layers.findIndex(l=>l.id===layer.id),j=i+delta;if(j<0||j>=layers.length)return s;[layers[i],layers[j]]=[layers[j],layers[i]];return {...s,layers}})}
 function addSlide(copy=false){if(!project||!slide||project.slides.length>=35)return;const next=copy?{...slide,id:uid(),layers:slide.layers.map(l=>({...l,id:uid()}))}:newSlide(h);const slides=[...project.slides];slides.splice(slideIndex+1,0,next);edit({slides});setSlideIndex(slideIndex+1);setLayerId("")}
 function moveSlide(delta:number){if(!project)return;const j=slideIndex+delta;if(j<0||j>=project.slides.length)return;const slides=[...project.slides];[slides[slideIndex],slides[j]]=[slides[j],slides[slideIndex]];edit({slides});setSlideIndex(j)}
 function point(e:ReactPointerEvent<HTMLCanvasElement>){const b=e.currentTarget.getBoundingClientRect();return {x:(e.clientX-b.left)*1080/b.width,y:(e.clientY-b.top)*h/b.height}}
 function down(e:ReactPointerEvent<HTMLCanvasElement>){if(busy||!slide)return;const p=point(e),l=[...slide.layers].reverse().find(l=>p.x>=l.x&&p.x<=l.x+l.w&&p.y>=l.y&&p.y<=l.y+l.h);setLayerId(l?.id||"");if(l){remember();drag.current={id:l.id,startX:p.x,startY:p.y,x:l.x,y:l.y};e.currentTarget.setPointerCapture(e.pointerId)}}
 function move(e:ReactPointerEvent<HTMLCanvasElement>){const d=drag.current;if(!d||!slide)return;const l=slide.layers.find(x=>x.id===d.id);if(!l)return;const p=point(e);patchLayer(l.id,{x:Math.round(clamp(d.x+p.x-d.startX,0,1080-l.w)),y:Math.round(clamp(d.y+p.y-d.startY,0,h-l.h))})}
 function exportSlides(all=false){
  if(!slide||!project)return;
  const slides=all?project.slides:[slide];
  if(slides.some(s=>s.layers.some(l=>l.kind==="image"&&(!l.asset||!images.current.has(l.asset))))){
   setNotice("Wait for images to load or remove unavailable layers before exporting.");return;
  }
  const tile=document.createElement("canvas");
  const filename=project.title.replace(/[^a-zA-Z0-9_-]+/g,"-")||"slide";
  if(!all){draw(tile,slide,h,images.current);downloadPng(tile,filename+"-"+(slideIndex+1));return}
  const columns=Math.min(4,slides.length), out=document.createElement("canvas");
  const tileWidth=270,tileHeight=Math.round(h/4);
  out.width=columns*tileWidth;out.height=Math.ceil(slides.length/columns)*tileHeight;
  const ctx=out.getContext("2d");if(!ctx)return;
  slides.forEach((slide,i)=>{
   draw(tile,slide,h,images.current,undefined,.25);
   ctx.drawImage(tile,(i%columns)*tileWidth,Math.floor(i/columns)*tileHeight);
  });
  downloadPng(out,filename+"-contact-sheet");
 }
 const target=accounts.find(a=>a.brand_id===project?.brand_id&&a.id===(project?.source_account_id||exportAccount));
 async function exportBundle(){
  if(!project||!target||busy)return;
  const collection=images.current;
  const missing=project.slides.some(s=>s.layers.some(l=>l.kind==="image"&&(!l.asset||!collection.has(l.asset))));
  if(missing){setNotice("Wait for the slideshow images to load before exporting.");return}
  setBusy(true);setNotice("");
  try{
   let plannedDate=exportDate;
   if(project.source_post_id){
    const [post]=await api(token,"marketing_posts?select=planned_date&id=eq."+project.source_post_id+"&account_id=eq."+target.id);
    if(!post)throw Error("The linked calendar post is unavailable. Reopen the project and check its source.");
    plannedDate=post.planned_date;
   }
   const {zipSync,strToU8}=await import("fflate");
   const files:Record<string,Uint8Array>={
    "caption.txt":strToU8(project.caption),
    "post.txt":strToU8([project.title,target.platform+" · @"+target.handle.replace(/^@/,""),"Planned date: "+(plannedDate||"Unscheduled")].join("\n"))
   };
   const tile=document.createElement("canvas");
   for(const [i,entry] of project.slides.entries()){
    draw(tile,entry,h,collection);
    const png=await new Promise<Blob>((resolve,reject)=>tile.toBlob(blob=>blob?resolve(blob):reject(Error("Could not render slide "+(i+1))),"image/png"));
    files[String(i+1).padStart(2,"0")+".png"]=new Uint8Array(await png.arrayBuffer());
   }
   if(!mounted.current)return;
   const archive=zipSync(files,{level:0});
   downloadBlob(new Blob([new Uint8Array(archive)],{type:"application/zip"}),(project.title.replace(/[^a-zA-Z0-9_-]+/g,"-")||"slideshow")+".zip");
  }catch(error){if(mounted.current)setNotice(error instanceof Error?error.message:"Export failed.")}
  finally{if(mounted.current)setBusy(false)}
 }
 async function duplicateProject(){
  if(!project||busy)return;
  setBusy(true);setNotice("");
  try{
   if(!slideDocumentSchema.safeParse(project).success)throw Error("Fix the slide document before duplicating.");
   const {brand_id,format,caption,slides,source_post_id,source_account_id}=project;
   const [copy]=await api(token,"slide_projects","POST",{brand_id,format,caption,slides,source_post_id,source_account_id,title:project.title.trim().slice(0,193)+" (copy)"});
   if(!copy)throw Error("The copy could not be saved.");
   setProjects(old=>[copy,...old]);
   setNotice("Copied the current document to Projects.");
  }catch(error){setNotice(error instanceof Error?error.message:"Copy failed.")}finally{setBusy(false)}
 }
 const scopedDrafts=drafts.filter(d=>accounts.some(a=>a.id===d.account_id&&a.brand_id===newBrand));
 if(!project)return <div className="page-stack"><div className="toolbar"><div><h2>Slideshows</h2><p className="muted">{projects.length} saved projects</p></div><button className="primary" onClick={()=>setNewOpen(v=>!v)} disabled={!scope.length||busy}>{newOpen?"Close":"+ Create slideshow"}</button></div>{notice&&<p className="notice" role="status">{notice}</p>}{newOpen&&<form className="panel slide-create" onSubmit={create}><label>Brand<select aria-label="Brand" value={newBrand} onChange={e=>{setNewBrand(e.target.value);setDraftId("")}}>{scope.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label><label>Start from calendar draft (optional)<select value={draftId} onChange={e=>setDraftId(e.target.value)}><option value="">Start fresh</option>{scopedDrafts.map(d=><option value={d.id} key={d.id}>{d.title}</option>)}</select></label><label>Title<input key={draftId} name="title" defaultValue={drafts.find(d=>d.id===draftId)?.title||""} required maxLength={200}/></label><div className="columns"><label>Canvas<select name="format"><option value="vertical">TikTok / Reels · 9:16</option><option value="portrait">Instagram · 4:5</option></select></label><label>Template<select aria-label="Template" name="template"><option value="blank">Blank</option><option value="story">Four-beat story</option><option value="editorial">Three-slide editorial</option></select></label></div><button className="primary" disabled={busy}>Create project</button></form>}<div className="editor-callout"><div><h2>Start with an idea</h2><p className="muted">Use your research to plan original content, then turn a draft into slides.</p></div><button onClick={onPlan}>Open AI planner →</button></div>{projects.length?<div className="record-list">{projects.map(p=><button className="record-row" key={p.id} onClick={()=>open(p)}><span className="project-mini" style={{background:p.slides[0]?.background||"#18191b",color:"#fff"}}>▤</span><span className="record-main"><strong>{p.title}</strong><small>{p.slides.length} slides · {p.format==="vertical"?"9:16":"4:5"} · {brands.find(b=>b.id===p.brand_id)?.name}</small></span><span className="record-meta">Edited {new Date(p.updated_at).toLocaleDateString()} →</span></button>)}</div>:<div className="panel empty-state media-empty"><h3>No slideshows yet</h3><p className="muted">Create your first editable project.</p><button className="primary" disabled={!scope.length} onClick={()=>setNewOpen(true)}>+ Create slideshow</button></div>}</div>;
 if(!slide)return <p className="notice">Project has no valid slides. Reopen a project.</p>;
 return <div className="visual-editor"><div className="toolbar"><div className="toolbar-actions"><button disabled={busy} onClick={()=>{if(dirty&&!window.confirm("Discard unsaved changes?"))return;assetScope.current++;setDirty(false);setProject(null);setNotice("")}}>← Projects</button><input aria-label="Project title" maxLength={200} value={project.title} disabled={busy} onChange={e=>edit({title:e.target.value})}/>{target&&<small>{target.platform} · @{target.handle.replace(/^@/,"")}</small>}<small>{dirty?"Unsaved changes":"Revision "+project.revision}</small></div><div className="toolbar-actions">{!project.source_account_id&&<><label>Posting account<select value={exportAccount} disabled={busy} onChange={e=>setExportAccount(e.target.value)}><option value="">Choose account</option>{accounts.filter(a=>a.brand_id===project.brand_id).map(a=><option key={a.id} value={a.id}>{a.platform} · @{a.handle}</option>)}</select></label><label>Planned date<input type="date" value={exportDate} disabled={busy} onChange={e=>setExportDate(e.target.value)}/></label></>}<button onClick={()=>void exportBundle()} disabled={busy||!target}>Ready to post ZIP</button><button onClick={()=>exportSlides()} disabled={busy}>Export PNG</button><button onClick={()=>exportSlides(true)} disabled={busy||project.slides.length<2}>Export contact sheet</button><button onClick={()=>void duplicateProject()} disabled={busy}>Duplicate project</button><button className="primary" onClick={()=>void save()} disabled={busy||!dirty}>{busy?"Saving…":"Save"}</button></div></div>{notice&&<p className="notice" role="status">{notice}</p>}
 <div className="studio-layout"><aside className="slide-strip"><div className="section-heading"><h3>Slides</h3><button title="Add slide" disabled={busy||project.slides.length>=35} onClick={()=>addSlide()}>+</button></div>{project.slides.map((s,i)=><button key={s.id} className={"slide-thumb"+(i===slideIndex?" selected":"")} onClick={()=>{setSlideIndex(i);setLayerId("")}}><SlideThumbnail slide={s} h={h} images={images} version={imageTick}/><small>{i+1}</small></button>)}<button disabled={busy||project.slides.length>=35} onClick={()=>addSlide(true)}>Duplicate slide</button><div className="toolbar-actions"><button disabled={busy||slideIndex===0} onClick={()=>moveSlide(-1)}>↑</button><button disabled={busy||slideIndex===project.slides.length-1} onClick={()=>moveSlide(1)}>↓</button></div><button disabled={busy||project.slides.length===1} onClick={()=>{edit({slides:project.slides.filter((_,i)=>i!==slideIndex)});setSlideIndex(Math.max(0,slideIndex-1));setLayerId("")}}>Remove slide</button></aside>
 <section className="canvas-stage"><div className="canvas-tools"><button disabled={busy||!past.length} onClick={()=>restore(true)}>Undo</button><button disabled={busy||!future.length} onClick={()=>restore(false)}>Redo</button><button disabled={busy||slide.layers.length>=60} onClick={()=>add("text")}>+ Text</button><button disabled={busy||slide.layers.length>=60} onClick={()=>add("shape")}>+ Shape</button><select aria-label="Private brand image" value={assetName} onChange={e=>setAssetName(e.target.value)}><option value="">Choose image</option>{assets.map(a=><option key={a.id} value={a.name}>{a.name.replace(/^[0-9a-f-]{36}-/i,"")}</option>)}</select><button disabled={busy||!assetName||slide.layers.length>=60} onClick={()=>add("image")}>+ Image</button></div><canvas ref={canvas} className="slide-canvas" style={{aspectRatio:"1080 / "+h,width:"min(100%, "+(1080/h*480)+"px)",height:"auto",maxHeight:"none"}} onPointerDown={down} onPointerMove={move} onPointerUp={()=>{drag.current=null}} onPointerCancel={()=>{drag.current=null}} aria-label="Editable slide canvas"/><small>1080 × {h} · Slide {slideIndex+1} / {project.slides.length} · Drag layers or use position fields.</small></section>
 <aside className="slide-inspector"><h3>Slide</h3><label>Background<input type="color" value={slide.background} disabled={busy} onChange={e=>updateSlide(s=>({...s,background:e.target.value}))}/></label><div className="section-heading"><h3>Layers</h3><small>{slide.layers.length}</small></div><div className="layer-list">{[...slide.layers].reverse().map(l=><button key={l.id} className={l.id===layerId?"selected":""} onClick={()=>setLayerId(l.id)}>{l.kind==="text"?l.text.slice(0,40)||"Text":l.kind==="shape"?"Shape":"Image"}</button>)}</div>{layer&&<div className="layer-properties"><h3>{layer.kind==="text"?"Typography":"Layer"}</h3>{layer.kind==="text"&&<><label>Text<textarea aria-label="Text" maxLength={2000} disabled={busy} value={layer.text} onChange={e=>patchLayer(layer.id,{text:e.target.value})}/></label><label>Font size<input type="number" min={12} max={240} value={layer.fontSize} disabled={busy} onChange={e=>patchLayer(layer.id,{fontSize:clamp(Number(e.target.value),12,240)})}/></label><label>Alignment<select value={layer.align} disabled={busy} onChange={e=>patchLayer(layer.id,{align:e.target.value as Layer["align"]})}><option>left</option><option>center</option><option>right</option></select></label><label>Weight<select value={layer.weight} disabled={busy} onChange={e=>patchLayer(layer.id,{weight:e.target.value==="700"?700:400})}><option value={400}>Regular</option><option value={700}>Bold</option></select></label></>}{layer.kind!=="image"&&<label>Color<input type="color" value={layer.color} disabled={busy} onChange={e=>patchLayer(layer.id,{color:e.target.value})}/></label>}<div className="columns">{(["x","y","w","h"] as const).map(k=><label key={k}>{({x:"X",y:"Y",w:"Width",h:"Height"})[k]}<input type="number" disabled={busy} min={k==="w"||k==="h"?16:0} value={layer[k]} onChange={e=>{const n=Number(e.target.value);const limits={x:1080-layer.w,y:h-layer.h,w:1080-layer.x,h:h-layer.y};patchLayer(layer.id,{[k]:clamp(n,k==="w"||k==="h"?16:0,limits[k])})}}/></label>)}</div><div className="toolbar-actions"><button disabled={busy} onClick={()=>moveLayer(1)}>Forward</button><button disabled={busy} onClick={()=>moveLayer(-1)}>Back</button></div><button disabled={busy} onClick={()=>{updateSlide(s=>({...s,layers:s.layers.filter(l=>l.id!==layer.id)}));setLayerId("")}}>Remove layer</button></div>}<label>Caption / brief<textarea value={project.caption} disabled={busy} maxLength={10000} onChange={e=>edit({caption:e.target.value})}/></label></aside></div><p className="muted">PNG exports use the canvas resolution. Contact sheets fit up to four previews per row.</p></div>
}
