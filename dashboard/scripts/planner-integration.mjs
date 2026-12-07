import { checkHosted } from "./hosted-smoke.mjs";
import { unzipSync, strFromU8 } from "fflate";
// Runs the actual Next.js handler and LangGraph against isolated HTTP evidence fixtures.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdir } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";

const browserMode = process.argv.includes("--browser");
const real = process.argv.includes("--ollama");
const brandId = "10000000-0000-4000-8000-000000000001";
const tiktokId = "20000000-0000-4000-8000-000000000001";
const networkTikTokId = "20000000-0000-4000-8000-000000000003";
const instagramId = "20000000-0000-4000-8000-000000000002";
const facebookId = "20000000-0000-4000-8000-000000000004";
const researchId = "30000000-0000-4000-8000-000000000001";
const dailyId = "10000000-0000-4000-8000-000000000002";
const user = { id: "40000000-0000-4000-8000-000000000001", email: "fixture@example.test", aud: "authenticated" };
const expires = Math.floor(Date.now()/1000)+3600;
const jwt = ["eyJhbGciOiJIUzI1NiJ9",Buffer.from(JSON.stringify({sub:user.id,exp:expires})).toString("base64url"),"fixture"].join(".");
const session = { user, access_token: jwt, refresh_token: "fixture-refresh", token_type: "bearer", expires_in: 3600, expires_at:expires };
const brands = [
  { id: brandId, name: "FitWithJim", audience: "People who track strength training",identity:{},status:"active" },
  { id: dailyId, name: "GymScience", audience: "Fitness readers",identity:{},status:"active" },
];
const research = { id: researchId, brand_id: brandId, title: "Training between sets", source_url: "https://example.test/clip", source: "fixture", observed_at: "2026-11-27T00:00:00Z", description: "Show real interruptions between sets.", metric_basis: "views", kind:"post", platform:"tiktok", beats:[], saved:false };
const posts = [], projects = [], creativeRevisions = [];
const competitorObservations = [];
const approvalRequests = [];
const discoverPayloads = [];
const discoverPrompts = [];
const communitySources = [];
let signouts = 0;
const tracks = [];
let generated = 0;
let calls = 0;
let scenario = "recover";
const tiktokConnections = [
  { account_id:tiktokId, brand_id:brandId, display_name:"FitWithJim (fixture)", username:"getfitwithjim", environment:"sandbox",
    scopes:["user.info.basic","user.info.profile","video.list","video.upload","video.publish"], status:"connected", last_sync_at:"2026-12-02T16:00:00Z" },
  { account_id:networkTikTokId, brand_id:dailyId, display_name:"GymScience (fixture)", username:"gymscience8", environment:"sandbox",
    scopes:["user.info.basic","video.list"], status:"connected", last_sync_at:null },
];
const accounts = [
  { id: tiktokId, platform: "tiktok", handle: "getfitwithjim", brand_id: brandId, content_style: "Gym-floor micro sketches" },
  { id: facebookId, platform: "facebook", handle: "fitwithjim.2026", brand_id: brandId },
  { id: instagramId, platform: "instagram", handle: "fixture", brand_id: dailyId },
];
function send(res, status, value) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(value));
}
const mock = createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  res.setHeader("Access-Control-Allow-Origin","*");
  res.setHeader("Access-Control-Allow-Headers","*");
  res.setHeader("Access-Control-Allow-Methods","GET,POST,PATCH,OPTIONS");
  if (req.method === "OPTIONS") return send(res, 200, {});
  const json = async () => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    return JSON.parse(Buffer.concat(chunks));
  };
  const eq = (key, value) => !url.searchParams.has(key) || url.searchParams.get(key)==="eq."+value;
  if (url.pathname === "/auth/v1/token") return send(res,200,session);
  if (url.pathname === "/auth/v1/logout") {signouts++;return send(res,200,{})}
  const authorized = ["Bearer fixture","Bearer "+jwt].includes(req.headers.authorization);
  if (url.pathname === "/auth/v1/user") return send(res, authorized ? 200 : 401, user);
  if (url.pathname.startsWith("/rest/v1/") && !authorized) return send(res,401,{});
  if (url.pathname === "/rest/v1/social_connections") return send(res,200,tiktokConnections);
  if (url.pathname === "/rest/v1/brands") return send(res, 200, brands.filter(row=>eq("id",row.id)));
  if (url.pathname === "/rest/v1/social_accounts") {
    tracks.push(url.searchParams.get("platform"));
    return send(res, 200, accounts.filter(a=>eq("platform",a.platform)&&eq("brand_id",a.brand_id)&&eq("id",a.id)));
  }
  if (url.pathname === "/rest/v1/competitor_observations") {
    const platform = url.searchParams.get("platform");
    const measured = url.searchParams.has("or");
    const rows = competitorObservations.filter(row => {
      if (!eq("brand_id", row.brand_id) || !eq("owner_id", row.owner_id)) return false;
      if (measured && row.views == null && row.likes == null && row.saves == null) return false;
      if (!platform) return true;
      if (platform.startsWith("eq.")) return row.platform === platform.slice(3);
      if (platform.startsWith("neq.")) return row.platform !== platform.slice(4);
      return false;
    }).sort((a, b) => b.observed_at.localeCompare(a.observed_at) || a.id.localeCompare(b.id));
    return send(res, 200, rows.slice(0, Number(url.searchParams.get("limit") || rows.length)));
  }
  if (url.pathname === "/rest/v1/research_library") {
    if(req.method==="POST"){
      const row={...await json(),id:crypto.randomUUID(),observed_at:new Date().toISOString()};
      communitySources.push(row);
      return send(res,201,[row]);
    }
    if(url.searchParams.get("platform")==="in.(x,reddit)") return send(res,200,communitySources.filter(row=>eq("brand_id",row.brand_id)));
    if (req.method==="PATCH") Object.assign(research,await json());
    return send(res,200,eq("brand_id",brandId)?[research]:[]);
  }
  if (url.pathname === "/rest/v1/rpc/approve_creative_opportunity") {
    const p = await json();
    approvalRequests.push(p);
    let evidence = p.opportunity ?? null;
    if (p.opportunity) {
      const account = accounts.find(row => row.id === p.target_account);
      const source = competitorObservations.find(row => row.id === p.opportunity.sourceId);
      if (!account || !source || source.brand_id !== account.brand_id || source.owner_id !== user.id) {
        return send(res, 403, { code: "P0002", message: "Evidence not accessible" });
      }
      evidence = { id: source.id, platform: source.platform, creator: source.competitor, url: source.post_url,
        caption: source.caption, observedAt: source.observed_at, views: source.views, likes: source.likes, source: source.source };
    }
    const post = {id:crypto.randomUUID(), account_id:p.target_account,title:p.proposal_title,format:p.proposal_format,hook:p.proposal_hook,planned_date:p.proposal_date,status:"draft",campaign:p.proposal_campaign};
    const revision = { id: crypto.randomUUID(), content_id: crypto.randomUUID(), calendar_post_id: post.id,
      creative_epoch: 0, brief: { hook: p.proposal_hook, outline: p.proposal_outline,
        cta: p.proposal_cta, metric: p.proposal_metric, rationale: p.opportunity?.rationale, feasibility: p.opportunity?.feasibility },
      evidence };
    creativeRevisions.push(revision);
    posts.push({ ...post, owner_id: user.id, creative_epoch: 0, approved_at: new Date().toISOString(),
      creative_revisions: [{ id: revision.id }] });
    return send(res, 200, { id: post.id, revisionId: revision.id, contentId: revision.content_id, alreadyAdded: false });
  }
  if (url.pathname === "/rest/v1/creative_revisions") {
    return send(res, 200, creativeRevisions.filter(row => eq("calendar_post_id", row.calendar_post_id)));
  }
  if (url.pathname === "/rest/v1/marketing_posts") {
    const scoped = posts.filter(post => eq("account_id",post.account_id) && eq("id",post.id)
      && eq("social_accounts.brand_id",accounts.find(a=>a.id===post.account_id)?.brand_id));
    return send(res,200,scoped.slice(0,Number(url.searchParams.get("limit") || scoped.length)));
  }
  if (url.pathname === "/rest/v1/slide_projects") {
    if (req.method==="POST") {
      const row={...await json(),id:crypto.randomUUID(),revision:1,updated_at:new Date().toISOString()};
      projects.push(row);
      return send(res,201,[row]);
    }
    if (req.method==="PATCH") {
      const row=projects.find(p=>eq("id",p.id)&&eq("revision",p.revision));
      return send(res,200,row?[Object.assign(row,await json())]:[]);
    }
    return send(res,200,projects.filter(p=>eq("brand_id",p.brand_id)));
  }
  if (url.pathname === "/storage/v1/object/list/media-engine-assets") return send(res,200,[{name:"fixture.png",id:"fixture-image"}]);
  if (url.pathname.endsWith("/fixture.png")) {
    res.writeHead(200,{"Content-Type":"image/png"});
    return res.end(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC","base64"));
  }
  if (url.pathname.startsWith("/rest/v1/")) return send(res, 200, []);
  if (url.pathname === "/api/tags") return send(res, 200, { models: [{ name: "fixture" }] });
  if (url.pathname !== "/api/chat") return send(res, 404, {});
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const body = JSON.parse(Buffer.concat(chunks));
  if (!body.format) {
    if (body.messages?.some(message => message.content?.includes("You are a media strategy analyst"))) {
      await delay(400);
      return reply("Analysis fixture result: measure saves on technique guides.");
    }
    return send(res, 500, { error: "Fixture reviewer unavailable" });
  }
  if (body.format.properties?.suggestions) {
    const feedback={title:"Keep the current set visible",category:"tracking",insight:"Two lifters describe losing their place.",draft:"",pricingQuote:""};
    return reply(JSON.stringify({suggestions:[
      {...feedback,evidence:["C1","C2"]},
      {...feedback,category:"pricing",pricingQuote:"I would pay $100",evidence:["C1","C2"]},
      {...feedback,evidence:["C1","C1"]},
    ]}));
  }
  if (body.format.properties?.ideas) {
    const payload = body.messages?.map(message => message.content).find(content => typeof content === "string" && content.includes("\"sources\""));
    if (typeof payload === "string") discoverPayloads.push(JSON.parse(payload));
    const prompt = body.messages?.map(message => message.content).find(content => typeof content === "string" && content.includes("different platform"));
    if (typeof prompt === "string") discoverPrompts.push(prompt);
    const idea = {title:"The Unwritten Cooldown",hook:"The trainer leaves the clock unplugged.",outline:"Use a locked camera to show an athlete choosing when the scene ends.",format:"short_video",
      cta:"Share your cooldown routine",metric:"Comments per post",rationale:"A single visual reveal opens a discussion about routines.",feasibility:"One performer, timer and locked camera."};
    return reply(JSON.stringify({ideas:[
      {...idea,sourceId:"S999"},
      {...idea,sourceId:"S1"},
      {...idea,sourceId:"S1"}
    ]}));
  }
  const schema = body.format.properties?.proposals;
  if (!schema || JSON.stringify(schema.items.properties.accountId.enum) !== '["A1"]') {
    return send(res, 400, { error: "Invalid format or account scope" });
  }
  calls++;
  const proposals = Array.from({ length: schema.maxItems }, () => ({
    accountId: "A1", title: "Creative concept #" + (++generated), format: "short_video",
    plannedDate: "2026-12-01", hook: "Film the lifter setting down the phone.",
    outline: "Reveal the rep count, show hands-free logging, then cut to the workout summary.",
    cta: "Join the waitlist", metric: "Waitlist signups",
  }));
  if (scenario === "recover" && calls === 1) proposals[1].hook = "";
  if (scenario === "recover" && calls === 2) return reply("{not JSON");
  if (scenario === "partial" && calls > 1) for (const p of proposals) p.accountId = "B1";
  return reply(JSON.stringify({ proposals }));
  function reply(content) {
    return send(res, 200, { model: "fixture", message: { role: "assistant", content }, done: true, done_reason: "stop" });
  }
});
await new Promise(resolve => mock.listen(0, "127.0.0.1", resolve));
const fixture = "http://127.0.0.1:" + mock.address().port;
const port = process.env.PLANNER_TEST_PORT ?? (real ? "3318" : "3317");
const app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "--hostname", "127.0.0.1", "--port", port], {
  stdio: ["ignore","pipe","pipe"],
  env: {
    ...process.env, MEDIA_WORKSPACE_ROOT: ".next/planner-workspace-fixture", MEDIA_ENGINE_PLANNER_TEST: real ? "ollama" : "1", NEXT_PUBLIC_SUPABASE_URL: fixture, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "fixture",
    TIKTOK_REDIRECT_URI: "https://127.0.0.1:"+port+"/api/auth/tiktok/callback",
    TIKTOK_CLIENT_KEY:"fixture-client-key", TIKTOK_CLIENT_SECRET:"fixture-client-secret",
    TIKTOK_TOKEN_ENCRYPTION_KEY:Buffer.alloc(32,3).toString("base64"), SUPABASE_SERVICE_ROLE_KEY:"fixture",
    MEDIA_ENGINE_ASSET_VAULT: process.env.MEDIA_ENGINE_TEST_ASSET_VAULT ?? "",
    MEDIA_ENGINE_ASSET_VAULT_OWNER: user.id,
    OLLAMA_BASE_URL: real ? process.env.OLLAMA_BASE_URL || "http://127.0.0.1:11434" : fixture,
    OLLAMA_MODEL: real ? process.env.OLLAMA_MODEL || "qwen3:8b" : "fixture",
  },
});
let logs = "";
for (const output of [app.stdout, app.stderr]) output.on("data", chunk => { logs = (logs + chunk).slice(-8000); });
async function plan(count, token="fixture") {
  const response = await fetch("http://127.0.0.1:"+port+"/api/intelligence", {
    method: "POST",
    headers: { Authorization: "Bearer "+token, "Content-Type": "application/json" },
    body: JSON.stringify({
      brandId, mode: "planning", question: "Create "+count+" original TikTok ideas for the FitWithJim waitlist.",
      researchIds: [researchId], count, startDate:"2026-12-01",endDate:"2026-12-31",
      objective:"Show a relatable problem with manual logging and acquire waitlist signups.",
    }),
    signal: AbortSignal.timeout(real ? 540000 : 30000),
  });
  return { status: response.status, result: await response.json() };
}
async function verifyBrowser() {
  const { chromium } = await import("playwright");
  const folder = process.env.MEDIA_ENGINE_SCREENSHOTS || ".next/screenshots";
  await mkdir(folder,{recursive:true});
  const browser = await chromium.launch({headless:true});
  const page = await browser.newPage({
    viewport:{width:1440,height:1000},acceptDownloads:true,
    ...(process.env.MEDIA_ENGINE_BROWSER_RECORDINGS ? {recordVideo:{dir:process.env.MEDIA_ENGINE_BROWSER_RECORDINGS}} : {}),
  });
  try {
    const errors = [];
    page.on("pageerror",error=>errors.push(error.message));
    page.on("console", message => {
      if (message.type() === "error" && /same key|unique "key" prop|hydration/i.test(message.text())) errors.push(message.text());
    });
    let inspectedAsset;
    if (process.env.MEDIA_ENGINE_TEST_ASSET_VAULT) {
      const endpoint = "http://127.0.0.1:" + port + "/api/assets/local";
      assert.equal((await page.request.get(endpoint)).status(), 401);
      const headers = { Authorization: "Bearer " + jwt };
      const catalog = await page.request.get(endpoint, { headers });
      assert.equal(catalog.status(), 200);
      const { assets } = await catalog.json();
      const asset = assets.find(entry => entry.located && entry.hasPreview);
      assert.ok(asset, "Expected a located registry asset with an inspected preview");
      inspectedAsset = asset;
      assert.ok(!("location" in asset));
      const preview = await page.request.get(endpoint + "?" + new URLSearchParams({ preview: asset.id }), { headers });
      assert.equal(preview.status(), 200);
      assert.equal(preview.headers()["content-type"], "image/png");
      assert.equal(preview.headers()["cache-control"], "private, no-store");
      assert.equal((await preview.body()).subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
      const traversal = await page.request.get(endpoint + "?preview=..%2Fregistry.json", { headers });
      assert.equal(traversal.status(), 404);
    }
    await page.goto("http://127.0.0.1:"+port);
    await page.getByLabel("Email").fill(user.email);
    await page.getByLabel("Password").fill("fixture-password");
    await page.getByRole("button",{name:"Sign in",exact:true}).click();
    await page.getByRole("button",{name:"Sign out"}).waitFor();
    await page.reload();
    await page.getByRole("button",{name:"Sign out"}).waitFor();
    const selector=page.getByLabel("Working brand");
    await selector.locator("option").filter({hasText:"FitWithJim"}).waitFor({state:"attached"});
    const nav=name=>page.getByRole("navigation").getByRole("button",{name,exact:true});
    assert.deepEqual(await page.getByRole("navigation").getByRole("button").allTextContents(),["Home","Discover","Studio","Assets","Community","Calendar","Analytics"]);
    if (inspectedAsset) {
      await nav("Assets").click();
      await page.getByRole("searchbox", { name: "Search production assets" }).fill(inspectedAsset.id);
      const card = page.locator(".asset-card").filter({ hasText: inspectedAsset.name });
      await card.getByRole("button", { name: "Inspect asset" }).click();
      await card.getByRole("img", { name: inspectedAsset.name, exact: true }).waitFor();
      await page.screenshot({ path: folder + "/production-assets.png", fullPage: true });
    }
    if (process.env.MEDIA_ENGINE_TEST_LIVE_YOUTUBE === "1") {
      await nav("Discover").click();
      await page.getByRole("searchbox", { name: "Research topic" }).fill("resistance training reps in reserve exercise science");
      await page.getByRole("button", { name: "Search public videos" }).click();
      const video = page.getByRole("link", { name: "Open on YouTube" }).first();
      await video.waitFor();
      assert.match(await video.getAttribute("href"), /^https:\/\/www\.youtube\.com\/watch\?v=[A-Za-z0-9_-]{11}$/);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await page.screenshot({ path: folder + "/youtube-research.png", fullPage: true });
    }
    await selector.selectOption(dailyId);
    assert.equal(await selector.inputValue(),dailyId);
    const unauthenticated = await page.request.post("http://127.0.0.1:"+port+"/api/social/tiktok",{data:{action:"sync"}});
    assert.equal(unauthenticated.status(),401);
    const callback = await page.request.get("http://127.0.0.1:"+port+"/api/auth/tiktok/callback?state=tampered", {maxRedirects:0});
    assert.equal(callback.status(),303);
    assert.equal(new URL(callback.headers().location).searchParams.get("tiktok"),"invalid-state");
    assert.equal(callback.headers()["referrer-policy"],"no-referrer");
    const oauthStart = await page.request.post("http://127.0.0.1:"+port+"/api/social/tiktok",{
      headers:{Authorization:"Bearer "+jwt,Origin:"https://127.0.0.1:"+port},data:{action:"connect",brandId},
    });
    assert.equal(oauthStart.status(),200);
    assert.match(oauthStart.headers()["set-cookie"],/HttpOnly/i);
    assert.match(oauthStart.headers()["set-cookie"],/Secure/i);
    assert.match(oauthStart.headers()["set-cookie"],/SameSite=lax/i);
    const authorize = new URL((await oauthStart.json()).url);
    assert.equal(authorize.hostname,"www.tiktok.com");
    assert.equal(authorize.searchParams.has("client_secret"),false);
    await page.route("**/api/social/tiktok", async route => {
      const payload = route.request().postDataJSON();
      assert.equal(route.request().headers().authorization,"Bearer "+jwt);
      if (payload.action === "sync") return route.fulfill({json:{count:2,more:true}});
      if (payload.action === "options") return route.fulfill({json:{inbox:true,direct:true,photo:false,creator:{
        creator_nickname:"FitWithJim",creator_username:"getfitwithjim",comment_disabled:false,
        duet_disabled:true,stitch_disabled:false,max_video_post_duration_sec:180,
      }}});
      throw Error("Unexpected TikTok browser fixture operation "+payload.action);
    });
    await page.getByRole("button",{name:"Settings",exact:true}).click();
    await page.getByText("GymScience (fixture)",{exact:true}).waitFor();
    assert.equal(await page.getByText("FitWithJim (fixture)",{exact:true}).count(),0);
    await selector.selectOption("all");
    await page.getByText("FitWithJim (fixture)",{exact:true}).waitFor();
    await page.getByRole("button",{name:"Synchronize content",exact:true}).first().click();
    await page.getByText("2 TikTok records synchronized. Select Synchronize content again to continue.",{exact:true}).waitFor();
    await page.screenshot({path:folder+"/tiktok-accounts.png",fullPage:true});
    await selector.selectOption(dailyId);
    await nav("Discover").click();
    await page.getByRole("button",{name:"Research",exact:true}).click();
    await page.getByText(research.title,{exact:true}).waitFor({state:"hidden"});
    await selector.selectOption(brandId);
    assert.equal(await selector.inputValue(),brandId);
    await page.getByText(research.title,{exact:true}).click();
    const saveResearch=page.getByRole("button",{name:"Save ☆",exact:true});
    await saveResearch.first().click();
    await page.screenshot({path:folder+"/library.png"});
    await page.getByRole("button",{name:"Develop original ideas"}).click();
    await page.getByLabel("Target account").selectOption(tiktokId);
    await page.getByText("Optional dates & campaign",{exact:true}).click();
    await page.getByLabel("Start date").fill("2026-12-01");
    await page.getByLabel("End date").fill("2026-12-31");
    // The server sees the account and the explicit TikTok request.
    await page.getByRole("textbox",{name:"Your request"}).fill("Create three original TikTok ideas.");
    await page.getByRole("button",{name:"Generate content plan"}).click();
    await page.getByText("All 3 requested proposals passed validation.").waitFor();
    assert.equal(await page.locator(".proposal-card").count(),3);
    await page.screenshot({path:folder+"/planner.png",fullPage:true});
    await nav("Discover").click();
    await page.getByRole("button",{name:"Advanced analysis",exact:true}).click();
    await page.getByRole("button",{name:"Run analysis",exact:true}).click();
    await nav("Home").click();
    await nav("Studio").click();
    await page.getByRole("button",{name:"Plan & review",exact:true}).click();
    assert.equal(await page.locator(".proposal-card").count(),3);
    assert.equal(await page.getByText("Analysis fixture result:",{exact:false}).count(),0);
    await nav("Discover").click();
    await page.getByRole("button",{name:"Advanced analysis",exact:true}).click();
    await page.getByText("Analysis fixture result:",{exact:false}).waitFor();
    await nav("Studio").click();
    await page.getByRole("button",{name:"Plan & review",exact:true}).click();

    await page.getByRole("button",{name:"Approve and add as draft"}).first().click();
    await page.getByText("Saved as a calendar draft.").waitFor();
    await nav("Home").click();
    await page.getByText(posts[0].title,{exact:true}).waitFor();
    await selector.selectOption(dailyId);
    await page.getByText("No planned posts",{exact:true}).waitFor();
    // A crowded network account must never push out the main brand's single draft.
    const crowd=Array.from({length:1001},(_,i)=>({...posts[0],id:"network-"+i,account_id:instagramId}));
    posts.unshift(...crowd);
    await selector.selectOption(brandId);
    await page.locator(".record-row").filter({hasText:"tiktok"}).filter({hasText:posts.at(-1).title}).waitFor();
    posts.splice(0,crowd.length);
    await nav("Calendar").click();
    await page.getByLabel("Month",{exact:true}).fill(posts[0].planned_date.slice(0,7));
    await page.getByText(posts[0].title,{exact:true}).first().waitFor();
    await page.screenshot({path:folder+"/calendar.png"});
    creativeRevisions[0].evidence = { id: researchId, platform: "x", creator: "Fixture creator",
      url: "https://example.test/training-log", caption: "Observed", observedAt: "2026-11-27T00:00:00+00:00",
      views: 15234, likes: null, source: "Fixture observation" };
    await page.getByText(posts[0].title,{exact:true}).first().click();
    await page.getByText("Approved brief and evidence", { exact: true }).click();
    await page.getByRole("link", { name: "Fixture creator on x" }).waitFor();
    await page.getByRole("button",{name:"Review TikTok delivery",exact:true}).click();
    await page.getByLabel("Delivery method").selectOption("direct");
    await page.getByLabel("Visibility").selectOption("SELF_ONLY");
    assert.equal(await page.getByLabel("Allow Duet").isDisabled(),true);
    await page.getByRole("heading",{name:"TikTok delivery",exact:true}).locator("..").screenshot({path:folder+"/tiktok-delivery.png"});
    await page.getByRole("button",{name:"Close",exact:true}).click();
    await nav("Studio").click();
    await page.getByRole("button",{name:"Slideshows",exact:true}).click();
    await page.getByRole("button",{name:"Create slideshow"}).first().click();
    await page.getByLabel("Start from calendar draft").selectOption(posts[0].id);
    await page.getByLabel("Template",{exact:true}).selectOption("story");
    await page.locator("form.slide-create").getByRole("button",{name:"Create project",exact:true}).click();
    const canvas=page.getByLabel("Editable slide canvas");
    await canvas.waitFor();
    await page.getByRole("button",{name:"+ Text",exact:true}).click();
    await page.getByLabel("Text",{exact:true}).fill("Test the next rep");
    await page.getByRole("button",{name:"+ Shape",exact:true}).click();
    await page.getByLabel("Width",{exact:true}).fill("500");
    const bounds=await canvas.boundingBox();
    await page.mouse.move(bounds.x+50,bounds.y+130);
    await page.mouse.down();
    await page.mouse.move(bounds.x+80,bounds.y+150,{steps:4});
    await page.mouse.up();
    await page.getByLabel("Private brand image").selectOption("fixture.png");
    await page.getByRole("button",{name:"+ Image",exact:true}).click();
    await page.getByRole("button",{name:"Undo",exact:true}).click();
    await page.getByRole("button",{name:"Redo",exact:true}).click();
    await page.locator(".layer-list").getByRole("button",{name:"Image",exact:true}).click();
    await page.getByRole("button",{name:"Back",exact:true}).click();
    await page.getByRole("button",{name:"Back",exact:true}).click();
    await page.getByRole("button",{name:"Save",exact:true}).click();
    await page.getByText("Saved revision 2.").waitFor();
    assert.equal(projects[0].source_post_id,posts[0].id);
    const shape=projects[0].slides[0].layers.find(layer=>layer.kind==="shape");
    assert.equal(shape.w,500);
    assert.notEqual(shape.x,80);
    await page.reload();
    await nav("Studio").click();
    await page.getByRole("button",{name:"Slideshows",exact:true}).click();
    await page.getByText(projects[0].title,{exact:true}).first().click();
    await page.getByText("Revision 2",{exact:true}).waitFor();
    await page.waitForFunction(()=>document.querySelector(".slide-canvas")?.getContext("2d")?.getImageData(0,0,1,1).data[0]===255);
    const downloadPromise=page.waitForEvent("download");
    await page.getByRole("button",{name:"Export PNG",exact:true}).click();
    const download=await downloadPromise;
    const stream=await download.createReadStream(), chunks=[];
    for await(const chunk of stream)chunks.push(chunk);
    const png=Buffer.concat(chunks);
    assert.equal(png.readUInt32BE(16),1080);
    assert.equal(png.readUInt32BE(20),1920);
    const bundleDownload=page.waitForEvent("download");
    await page.getByRole("button",{name:"Ready to post ZIP"}).click();
    const bundleStream=await (await bundleDownload).createReadStream(), bundleParts=[];
    for await(const part of bundleStream)bundleParts.push(part);
    const files=unzipSync(Buffer.concat(bundleParts));
    const names=projects[0].slides.map((_,i)=>String(i+1).padStart(2,"0")+".png");
    assert.deepEqual(Object.keys(files).filter(key=>key.endsWith(".png")),names);
    for(const name of names){
      assert.equal(Buffer.from(files[name]).readUInt32BE(16),1080);
      assert.equal(Buffer.from(files[name]).readUInt32BE(20),1920);
    }
    assert.equal(strFromU8(files["caption.txt"]),projects[0].caption);
    assert.ok(strFromU8(files["post.txt"]).includes("tiktok · @getfitwithjim"));
    assert.ok(strFromU8(files["post.txt"]).includes(posts[0].planned_date));
    await page.screenshot({path:folder+"/editor-desktop.png"});
    assert.ok(await page.locator("nav svg").first().evaluate(svg=>svg.getBoundingClientRect().width<=24));
    await page.setViewportSize({width:390,height:844});
    await page.getByRole("button",{name:"Dark appearance"}).click();
    await page.locator('main[data-theme="dark"]').waitFor();
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1));
    await page.screenshot({path:folder+"/editor-mobile-dark.png",fullPage:true});
    page.on("dialog",dialog=>dialog.accept());
    await page.getByRole("button",{name:"Sign out"}).click();
    await page.getByRole("button",{name:"Sign in",exact:true}).waitFor();
    assert.equal(signouts,1);
    const smoke=await browser.newPage();
    try{
      const url="http://127.0.0.1:"+port;
      await checkHosted(smoke,{url});
      await checkHosted(smoke,{url,email:user.email,password:"fixture-password",brandId,draftId:posts[0].id});
    }finally{await smoke.close()}
    assert.deepEqual(errors,[]);
    console.log("Browser session, TikTok OAuth entry and review fixtures, brand scoping, research, planner, calendar, editor, export and appearance checks passed.");
  }catch(error){await page.screenshot({path:folder+"/failure.png",fullPage:true});throw error}finally{await browser.close()}
}

try {
  for (let attempt = 0; !logs.includes("Ready") && attempt < 120; attempt++) {
    if (app.exitCode !== null) throw Error("Next.js exited before startup");
    await delay(500);
  }
  if(browserMode){await verifyBrowser()}else{
  assert.equal((await plan(3,"expired")).status,401);
  for (const count of real ? [3,5,3,5] : [3,5]) {
    calls = 0;
    const {status, result} = await plan(count);
    assert.equal(status,200);
    console.log(JSON.stringify({count,accepted:result.proposals.length,status:result.status,rejections:result.rejections,durationMs:result.durationMs,review:result.review.slice(0,140)}));
    assert.equal(result.proposals.length,count);
    assert.equal(result.status,"complete");
    assert.equal(result.includedEvidence.creativeInspiration[0].id,researchId);
    assert.ok(result.proposals.every(p=>p.accountId===tiktokId));
    assert.equal(tracks.at(-1),"eq.tiktok");
    if (!real) {
      assert.equal(result.rejections.length,2);
      assert.match(result.review,/REVIEW UNAVAILABLE/);
    }
  }
  if (!real) {
    calls = 0;
    scenario = "partial";
    const {result} = await plan(5);
    assert.equal(result.status,"partial");
    assert.equal(result.proposals.length,2);
    console.log("Partial plans retain valid proposals and reject accounts outside the requested scope.");
    const discover=()=>fetch("http://127.0.0.1:"+port+"/api/discover",{
      method:"POST",headers:{Authorization:"Bearer fixture","Content-Type":"application/json"},
      body:JSON.stringify({brandId,accountId:tiktokId}),
    });
    assert.deepEqual((await (await discover()).json()).ideas,[]);
    competitorObservations.push({id:researchId,owner_id:user.id,brand_id:brandId,competitor:"Fixture creator",platform:"tiktok",
      post_url:"https://example.test/training-log",caption:"A training session is shown through a series of journal entries.",
      views:15234,likes:null,saves:null,outlier_multiple:null,outlier_metric:null,observed_at:"2026-11-27T00:00:00+00:00",source:"Fixture observation"});
    const discovery=await discover();
    assert.equal(discovery.status,200);
    const found=await discovery.json();
    assert.equal(found.ideas.length,1);
    assert.equal(found.ideas[0].source.post_url,"https://example.test/training-log");
    assert.equal(found.ideas[0].source.platform,"tiktok");
    assert.equal(found.ideas[0].source.views,15234);
    assert.equal(found.ideas[0].source.likes,null);
    assert.equal(discoverPayloads.at(-1).account.platform,"tiktok");
    assert.equal(discoverPayloads.at(-1).sources[0].platform,"tiktok");
    assert.match(discoverPrompts.at(-1), /adapt the format to the target platform/);
    const xId = "30000000-0000-4000-8000-000000000020";
    const unmeasuredId = "30000000-0000-4000-8000-000000000021";
    const otherBrandSourceId = "30000000-0000-4000-8000-000000000022";
    const otherOwnerSourceId = "30000000-0000-4000-8000-000000000023";
    competitorObservations.push(
      {id:xId,owner_id:user.id,brand_id:brandId,competitor:"Newer creator",platform:"x",
        post_url:"https://example.test/cross-platform",caption:"A newer thread shows the same training log format.",
        views:900,likes:70,saves:4,outlier_multiple:null,outlier_metric:null,observed_at:"2026-12-01T00:00:00+00:00",source:"Fixture observation"},
      {id:unmeasuredId,owner_id:user.id,brand_id:brandId,competitor:"Unmeasured creator",platform:"youtube",
        post_url:"https://example.test/unmeasured",caption:"This row has no stored metrics.",
        views:null,likes:null,saves:null,outlier_multiple:null,outlier_metric:null,observed_at:"2026-12-02T00:00:00+00:00",source:"Fixture observation"},
      {id:otherBrandSourceId,owner_id:user.id,brand_id:dailyId,competitor:"Other brand",platform:"instagram",
        post_url:"https://example.test/other-brand",caption:"Another brand recorded this.",
        views:11,likes:2,saves:null,outlier_multiple:null,outlier_metric:null,observed_at:"2026-12-02T00:00:00+00:00",source:"Fixture observation"},
      {id:otherOwnerSourceId,owner_id:"40000000-0000-4000-8000-000000000099",brand_id:brandId,competitor:"Other owner",platform:"youtube",
        post_url:"https://example.test/other-owner",caption:"Another owner recorded this.",
        views:12,likes:3,saves:null,outlier_multiple:null,outlier_metric:null,observed_at:"2026-12-02T00:00:00+00:00",source:"Fixture observation"},
    );
    const preferred = await (await discover()).json();
    assert.equal(preferred.ideas.length,1);
    assert.equal(preferred.ideas[0].source.platform,"tiktok");
    assert.equal(preferred.ideas[0].source.id,researchId);
    assert.deepEqual(discoverPayloads.at(-1).sources.map(source => source.platform), ["tiktok", "x"]);
    const idea = found.ideas[0];
    const source = idea.source;
    const opportunity = { id: idea.opportunityId, sourceId: source.id, observedAt: source.observed_at,
      url: source.post_url, views: source.views, likes: source.likes, source: source.source, creator: source.competitor,
      caption: source.caption, rationale: idea.rationale, feasibility: idea.feasibility };
    const approval = await fetch("http://127.0.0.1:" + port + "/api/intelligence/approve", {
      method: "POST", headers: { Authorization: "Bearer fixture", "Content-Type": "application/json" },
      body: JSON.stringify({ accountId: tiktokId, title: idea.title, format: idea.format, plannedDate: "2026-12-16",
        hook: idea.hook, outline: idea.outline, cta: idea.cta, metric: idea.metric, opportunity }),
    });
    assert.equal(approval.status, 201);
    assert.deepEqual(approvalRequests.at(-1).opportunity, opportunity);
    const canonical = creativeRevisions.at(-1);
    const unrelated = await fetch("http://127.0.0.1:" + port + "/api/production?post=" + canonical.calendar_post_id, {
      method: "POST", headers: { Authorization: "Bearer fixture" },
      body: JSON.stringify({ version: "2.2", shots: [{ id: "unrelated" }] }),
    });
    assert.equal(unrelated.status, 409);
    assert.match((await unrelated.json()).error, /approved production specification/);
    console.log("Discover filters ungrounded ideas and approval forwards the exact displayed observation and feasibility.");
    const crossDiscovery = await fetch("http://127.0.0.1:"+port+"/api/discover",{
      method:"POST",headers:{Authorization:"Bearer fixture","Content-Type":"application/json"},
      body:JSON.stringify({brandId,accountId:facebookId}),
    });
    assert.equal(crossDiscovery.status,200);
    const crossFound = await crossDiscovery.json();
    assert.equal(crossFound.ideas.length,1);
    assert.equal(crossFound.ideas[0].source.platform,"x");
    assert.equal(crossFound.ideas[0].source.id,xId);
    assert.equal(crossFound.ideas[0].source.views,900);
    assert.equal(discoverPayloads.at(-1).account.platform,"facebook");
    assert.deepEqual(discoverPayloads.at(-1).sources.map(source => source.platform), ["x","tiktok"]);
    const crossIdea = crossFound.ideas[0];
    const crossSource = crossIdea.source;
    const crossOpportunity = { id: crossIdea.opportunityId, sourceId: crossSource.id, observedAt: crossSource.observed_at,
      url: crossSource.post_url, views: crossSource.views, likes: crossSource.likes, source: crossSource.source, creator: crossSource.competitor,
      caption: crossSource.caption, rationale: crossIdea.rationale, feasibility: crossIdea.feasibility };
    const crossApproval = await fetch("http://127.0.0.1:" + port + "/api/intelligence/approve", {
      method: "POST", headers: { Authorization: "Bearer fixture", "Content-Type": "application/json" },
      body: JSON.stringify({ accountId: facebookId, title: crossIdea.title + " for Facebook", format: crossIdea.format, plannedDate: "2026-12-18",
        hook: crossIdea.hook, outline: crossIdea.outline, cta: crossIdea.cta, metric: crossIdea.metric, opportunity: crossOpportunity }),
    });
    assert.equal(crossApproval.status, 201);
    const crossDraft = posts.at(-1);
    const crossRevision = creativeRevisions.at(-1);
    assert.equal(crossDraft.account_id, facebookId);
    assert.equal(crossDraft.status, "draft");
    assert.equal(crossRevision.calendar_post_id, crossDraft.id);
    assert.equal(crossRevision.evidence.platform, "x");
    assert.equal(crossRevision.evidence.id, xId);
    assert.equal(crossRevision.evidence.views, 900);
    const deny = (sourceId, creator, caption, url) => fetch("http://127.0.0.1:" + port + "/api/intelligence/approve", {
      method: "POST", headers: { Authorization: "Bearer fixture", "Content-Type": "application/json" },
      body: JSON.stringify({ accountId: facebookId, title: "Blocked evidence " + sourceId.slice(0, 8), format: "image", plannedDate: "2026-12-19",
        hook: "A separate hook", outline: "A separate outline", cta: "Save this", metric: "Saves",
        opportunity: { ...crossOpportunity, id: crypto.randomUUID(), sourceId, creator, caption, url } }),
    });
    assert.equal((await deny(otherBrandSourceId, "Other brand", "Another brand recorded this.", "https://example.test/other-brand")).status, 404);
    assert.equal((await deny(otherOwnerSourceId, "Other owner", "Another owner recorded this.", "https://example.test/other-owner")).status, 404);
    assert.equal(posts.at(-1).id, crossDraft.id);
    console.log("Discover prefers same-platform evidence, reuses another platform for this brand, and approval rejects other-brand and other-owner evidence.");
    const community=body=>fetch("http://127.0.0.1:"+port+"/api/community?brand="+brandId,{
      method:"POST",headers:{Authorization:"Bearer fixture","Content-Type":"application/json"},body:JSON.stringify(body),
    });
    const analyze={action:"analyze",mode:"Product feedback"};
    assert.deepEqual((await (await community(analyze)).json()).suggestions,[]);
    assert.equal((await community({action:"save",url:"https://x.com.invalid/example/status/17",title:"Invalid source",excerpt:"Wrong host"})).status,400);
    const x=await community({action:"save",url:"https://twitter.com/lifter/status/17?test=1",title:"Set uncertainty",excerpt:"I keep losing track of my set number."});
    assert.equal(x.status,201);
    assert.equal((await x.json()).sources[0].source_url,"https://x.com/lifter/status/17");
    assert.equal((await community({action:"save",url:"https://www.reddit.com/r/fitness/comments/a8f11/log/abcde/",title:"Logging feedback",author:"second-lifter",excerpt:"I forget which set I am on."})).status,201);
    const findings=await community(analyze);
    assert.equal(findings.status,200);
    const feedback=await findings.json();
    assert.equal(feedback.suggestions.length,1);
    assert.equal(feedback.suggestions[0].sources.length,2);
    assert.equal(feedback.suggestions[0].category,"tracking");
    console.log("Community resolves canonical source links and rejects fabricated pricing quotes and repeated evidence.");
  }
  }
} catch (error) {
  console.error(logs);
  throw error;
} finally {
  app.kill("SIGTERM");
  mock.closeAllConnections();
  mock.close();
}
