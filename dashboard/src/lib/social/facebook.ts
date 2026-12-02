import { SocialError } from "./tiktok.ts";

type Count = { summary?: { total_count?: number } };
export type FacebookPost = { id: string; message?: string; created_time: string; permalink_url?: string; full_picture?: string; reactions?: Count; comments?: Count; shares?: { count?: number }; attachments?: { data?: { media_type?: string }[] } };
type Insight = { name: string; values?: { value?: unknown }[] };

export function facebook() {
  const token = process.env.FACEBOOK_PAGE_ACCESS_TOKEN;
  const id = process.env.FACEBOOK_PAGE_ID;
  const version = process.env.FACEBOOK_GRAPH_API_VERSION || "v27.0";
  if (!token || !id || !/^\d+$/.test(id) || !/^v\d+\.\d+$/.test(version)) throw new SocialError("Configure Facebook Page credentials on the server.", 503);
  async function graph<T>(path: string, params: Record<string,string> = {}, body?: FormData | URLSearchParams): Promise<T> {
    const url = new URL("https://graph.facebook.com/" + version + "/" + path);
    for (const [key,value] of Object.entries(params)) url.searchParams.set(key,value);
    let response: Response;
    try { response = await fetch(url, { method: body ? "POST" : "GET", body, headers: { Authorization: "Bearer " + token }, cache:"no-store", redirect:"error", signal:AbortSignal.timeout(20000) }); }
    catch { throw new SocialError("Facebook request failed. Check status before repeating a submission.",502); }
    const result = await response.json().catch(() => ({}));
    if (!response.ok || result.error) {
      const code = Number(result.error?.code);
      if (code === 190) throw new SocialError("Facebook Page token expired or was revoked.",401,"facebook_token");
      if (code === 10 || code === 200) throw new SocialError("Facebook denied this operation. Check the Page token permissions.",403,"facebook_permission");
      if (response.status === 429 || [4,17,32,613].includes(code)) throw new SocialError("Facebook rate limit reached. Try again later.",429);
      if (code === 100) throw new SocialError("Facebook does not support this field or request for this account.",422,"facebook_field");
      throw new SocialError("Facebook rejected the request. Check Page permissions and configuration.",502);
    }
    return result as T;
  }
  async function profile() {
    let result: {id:string;name:string;followers_count?:number};
    try { result = await graph("me",{fields:"id,name,followers_count"}); }
    catch(e) {
      if (!(e instanceof SocialError) || ![403,422].includes(e.status)) throw e;
      result = await graph("me",{fields:"id,name"});
    }
    if (result.id !== id) throw new SocialError("The token does not belong to the configured Facebook Page.",409);
    return result;
  }
  return {
    id, profile,
    async posts(after?:string) {
      type Page = {data:FacebookPost[];paging?:{next?:string;cursors?:{after?:string}}};
      const params = {limit:"10",...(after?{after}:{})};
      const base = "id,message,created_time,permalink_url,full_picture,attachments{media_type}";
      try {
        return await graph<Page>(id+"/published_posts",{...params,fields:base+",reactions.limit(0).summary(true),comments.limit(0).summary(true),shares"});
      } catch(e) {
        if (!(e instanceof SocialError) || ![403,422].includes(e.status)) throw e;
        return graph<Page>(id+"/published_posts",{...params,fields:base});
      }
    },
    async insights(postId: string) {
      try {
        const result = await graph<{data:Insight[]}>(postId+"/insights",{metric:"post_media_view,post_total_media_view_unique",period:"lifetime"});
        const count = (name:string) => nonnegative(result.data.find(x=>x.name===name)?.values?.[0]?.value);
        return {views:count("post_media_view"),reach:count("post_total_media_view_unique"),available:true};
      } catch (e) {
        if (e instanceof SocialError && [403,422].includes(e.status)) return {views:null,reach:null,available:false};
        throw e;
      }
    },
    text: (caption:string) => graph<{id:string}>(id+"/feed",{},new URLSearchParams({message:caption})),
    photo: (caption:string,file:File) => {
      const form = new FormData(); form.set("source",file); form.set("message",caption);
      return graph<{id:string;post_id?:string}>(id+"/photos",{},form);
    },
    startReel: () => graph<{video_id:string;upload_url:string}>(id+"/video_reels",{},new URLSearchParams({upload_phase:"start"})),
    async uploadReel(url:string,file:File) {
      const target = URL.parse(url);
      if (!target || target.protocol!=="https:" || target.hostname!=="rupload.facebook.com" || target.port || target.username || target.password) throw new SocialError("Unexpected Facebook upload host.",502);
      const response = await fetch(target,{method:"POST",headers:{Authorization:"OAuth "+token,offset:"0",file_size:String(file.size),"Content-Type":"application/octet-stream"},body:file,redirect:"error",signal:AbortSignal.timeout(60000)});
      const result = await response.json().catch(()=>({}));
      if (!response.ok || result.success!==true) throw new SocialError("Facebook did not confirm the Reel upload.",502);
    },
    finishReel: (videoId:string,caption:string) => graph<{success:boolean;post_id?:string}>(id+"/video_reels",{},new URLSearchParams({upload_phase:"finish",video_id:videoId,video_state:"PUBLISHED",description:caption})),
    reelStatus: (videoId:string) => graph<{status?:{video_status?:string;publishing_phase?:{publish_status?:string}}}>(videoId,{fields:"status"}),
    postStatus: (postId:string) => graph<{id:string;is_published?:boolean;permalink_url?:string;created_time?:string}>(postId,{fields:"id,is_published,permalink_url,created_time"}),
  };
}
export function nonnegative(value: unknown): number | null {
  return typeof value==="number" && Number.isSafeInteger(value) && value>=0 ? value : null;
}
