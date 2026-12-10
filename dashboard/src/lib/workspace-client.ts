import { createClient } from "@supabase/supabase-js";

export type Brand={id:string;name:string;niche:string;audience:string;identity:{color?:string;tone?:string};status:string;monthly_budget_cents:number};
export type Account={id:string;brand_id:string;platform:string;handle:string;profile_url:string|null;retrieval_status:string};
export type Snapshot={account_id:string;observed_at:string;source:string;followers:number|null;published_count:number|null;lifetime_views:number|null;following?:number|null;total_likes?:number|null};
export type Item={id:string;brand_id:string;title:string;format:string;status:string;script:string};
const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
const key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
export const supabase = url && key ? createClient(url, key) : null;
export async function readWorkspace(token:string){
 return Promise.all([api("/rest/v1/brands?select=*&order=created_at.desc",token),api("/rest/v1/content_items?select=*&order=created_at.desc",token),api("/rest/v1/social_accounts?select=*&order=platform.asc",token),api("/rest/v1/account_snapshots?select=*&order=observed_at.desc,id.desc",token)]);
}
export async function api(path:string,token?:string,method="GET",body?:unknown){
 if(!url||!key)throw new Error("Configure Supabase in dashboard/.env.local.");
 const r=await fetch(url+path,{method,headers:{apikey:key,Authorization:"Bearer "+(token||key),"Content-Type":"application/json",Prefer:"return=representation"},body:body===undefined?undefined:JSON.stringify(body),cache:"no-store"});
 if(!r.ok)throw new Error("Request failed ("+r.status+"). Check credentials or input.");
 return r.json();
}
