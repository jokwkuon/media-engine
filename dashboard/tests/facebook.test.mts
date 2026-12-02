import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { facebook, nonnegative } from "../src/lib/social/facebook.ts";
import { SocialError } from "../src/lib/social/tiktok.ts";

function config(t: TestContext) {
  // Fixture token only; never contact Meta from tests.
  const old = {token:process.env.FACEBOOK_PAGE_ACCESS_TOKEN,id:process.env.FACEBOOK_PAGE_ID,version:process.env.FACEBOOK_GRAPH_API_VERSION};
  process.env.FACEBOOK_PAGE_ACCESS_TOKEN="fixture-token";
  process.env.FACEBOOK_PAGE_ID="123456";
  process.env.FACEBOOK_GRAPH_API_VERSION="v27.0";
  t.after(()=>{
    for(const [key,value] of Object.entries({FACEBOOK_PAGE_ACCESS_TOKEN:old.token,FACEBOOK_PAGE_ID:old.id,FACEBOOK_GRAPH_API_VERSION:old.version})){
      if(value===undefined) delete process.env[key]; else process.env[key]=value;
    }
  });
}
test("verifies the configured Page and sends credentials in headers, never URLs",async t=>{
  config(t);
  t.mock.method(globalThis,"fetch",async (url:URL,options:RequestInit)=>{
    assert.equal(url.hostname,"graph.facebook.com");
    assert.equal(url.searchParams.has("access_token"),false);
    assert.equal((options.headers as Record<string,string>).Authorization,"Bearer fixture-token");
    return Response.json({id:"123456",name:"Fixture Page",followers_count:12});
  });
  assert.equal((await facebook().profile()).followers_count,12);
});
test("rejects mismatched identities and untrusted upload hosts",async t=>{
  config(t);
  t.mock.method(globalThis,"fetch",async()=>Response.json({id:"999",name:"Wrong Page"}));
  await assert.rejects(facebook().profile(),(e:unknown)=>e instanceof SocialError&&e.status===409);
  await assert.rejects(facebook().uploadReel("https://rupload.facebook.com.invalid/file",new File(["fixture"],"test.mp4")),/Unexpected Facebook upload host/);
});
test("keeps missing insights unknown and sanitizes provider errors",async t=>{
  config(t);
  t.mock.method(globalThis,"fetch",async()=>Response.json({error:{code:200,message:"fixture-token"}},{status:403}));
  assert.deepEqual(await facebook().insights("123456_1"),{views:null,reach:null,available:false});
  await assert.rejects(facebook().text("draft"),(e:unknown)=>e instanceof SocialError&&e.status===403&&!e.message.includes("fixture-token"));
  assert.equal(nonnegative(undefined),null);
  assert.equal(nonnegative(0),0);
});
test("uses current media view metrics and preserves pagination cursors",async t=>{
  config(t);
  const calls:URL[]=[];
  t.mock.method(globalThis,"fetch",async(url:URL)=>{
    calls.push(url);
    return url.pathname.endsWith("/insights")?Response.json({data:[{name:"post_media_view",values:[{value:100}]},{name:"post_total_media_view_unique",values:[{value:70}]}]}):Response.json({data:[],paging:{cursors:{after:"next"}}});
  });
  await facebook().posts("cursor-value");
  assert.equal(calls[0].searchParams.get("after"),"cursor-value");
  assert.deepEqual(await facebook().insights("123456_1"),{views:100,reach:70,available:true});
});
