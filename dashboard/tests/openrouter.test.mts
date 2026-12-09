import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import * as or from "../production/openrouter.mjs";
import { resolveRecipe } from "../production/recipes/registry.mjs";

const KEY = "sk-or-v1-" + "test".repeat(12);           // sentinel: must never appear in output
const model = { id: "cheap/model", inPerM: 0.1, outPerM: 0.2, image: 0 };
const H = "a".repeat(64);

function sandbox() {
  const dir = mkdtempSync(join(tmpdir(), "or-test-"));
  process.env.OPENROUTER_LEDGER = join(dir, "ledger.jsonl");
  process.env.OPENROUTER_API_KEY = KEY;
  delete process.env.OPENROUTER_DRY_RUN;
  return dir;
}
function stubFetch(handler: (url: string, init?: RequestInit) => Response) {
  const calls: { url: string; auth: string | null }[] = [];
  globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, auth: new Headers(init?.headers).get("authorization") });
    return handler(url, init);
  }) as typeof fetch;
  return calls;
}
const keyResponse = () => Response.json({ data: { limit: 10, limit_remaining: 9.5, usage: 0.5 } });

test("a job whose budget is over its recipe cap is refused", () => {
  const spec = { version: 1, recipe: { id: "product-panel", version: "1" }, product: { productId: "demo" },
    brief: { briefId: "b", title: "t", claims: [{ featureId: "f", text: "x", evidenceAssetIds: ["clip"] }] },
    inputs: {}, assets: [{ asset_id: "clip", sha256: H }], use: "test", export: { width: 1080, height: 1920 }, budget: { paidUsd: 1 } };
  assert.throws(() => resolveRecipe(spec), { code: "BUDGET_EXCEEDED" });
  assert.throws(() => resolveRecipe({ ...spec, budget: { paidUsd: 7 } }));
});

test("preflight enforces the per-call ceiling, category caps and the locked reserve", async () => {
  sandbox();
  await assert.rejects(or.preflight({ category: "video", estimate: 0.61, checkKey: false }), { code: "CALL_OVER_LIMIT" });
  or.record({ category: "text", cost: 0.95 });
  await assert.rejects(or.preflight({ category: "text", estimate: 0.06, checkKey: false }), { code: "CATEGORY_CAP" });
  for (let i = 0; i < 10; i++) or.record({ category: "video", cost: 0.59 });
  await assert.rejects(or.preflight({ category: "video", estimate: 0.2, checkKey: false }), { code: "CATEGORY_CAP" });
  // the caps alone keep the $2 reserve untouched
  assert.equal(or.CAPS.video + or.CAPS.text + or.CAPS.vision, or.TOTAL_USD - or.RESERVE_USD);
  // actual costs can overshoot estimates; the total check still protects the reserve
  or.record({ category: "video", cost: 0.6 });
  or.record({ category: "vision", cost: 0.5 });
  // total 0.95 + 6.5 + 0.5 = 7.95; + 0.06 > 10 - 2
  await assert.rejects(or.preflight({ category: "vision", estimate: 0.06, checkKey: false }), { code: "BUDGET_CAP" });
});

test("a call checks the key limit first and records usage.cost in the ledger", async () => {
  sandbox();
  const calls = stubFetch(url => url.endsWith("/key") ? keyResponse()
    : Response.json({ choices: [{ message: { content: '{"ok":true}' }, finish_reason: "stop" }],
      usage: { cost: 0.0012, prompt_tokens: 40, completion_tokens: 8 } }));
  const r = await or.chat({ category: "text", model, system: "s", user: "u", maxTokens: 100, job: "job-1" });
  assert.equal("text" in r && r.text, '{"ok":true}');
  assert.deepEqual(calls.map(c => new URL(c.url).pathname), ["/api/v1/key", "/api/v1/chat/completions"]);
  const rows = or.readLedger();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].cost, 0.0012);
  assert.equal(or.jobCost("job-1"), 0.0012);
});

test("a key whose limit is too low refuses the call before it is made", async () => {
  sandbox();
  const calls = stubFetch(() => Response.json({ data: { limit: 1, limit_remaining: 0.00001, usage: 1 } }));
  await assert.rejects(or.chat({ category: "text", model, system: "s", user: "u".repeat(4000), maxTokens: 1800 }), { code: "KEY_LIMIT" });
  assert.equal(calls.length, 1);
});

test("dry run makes no calls and returns the estimate", async () => {
  sandbox();
  process.env.OPENROUTER_DRY_RUN = "1";
  const calls = stubFetch(() => { throw new Error("no network in dry run"); });
  const r = await or.chat({ category: "text", model, system: "s", user: "u", maxTokens: 1000 });
  assert.ok("dryRun" in r && r.estimate > 0);
  assert.equal(calls.length, 0);
  delete process.env.OPENROUTER_DRY_RUN;
});

test("the key is never logged, stored or put in an error", async () => {
  const dir = sandbox();
  const seen: string[] = [];
  const orig = { log: console.log, error: console.error, warn: console.warn };
  console.log = console.error = console.warn = (...a: unknown[]) => { seen.push(a.map(String).join(" ")); };
  try {
    stubFetch(url => url.endsWith("/key") ? keyResponse() : new Response("upstream error " + KEY.slice(0, 4), { status: 500 }));
    const err = await or.chat({ category: "text", model, system: "s", user: "u", maxTokens: 10 }).catch(e => e);
    assert.equal(err.code, "CALL_FAILED");
    seen.push(String(err.message), String(err.stack));
    await assert.rejects(or.chat({ category: "text", model, system: "s", user: "u", maxTokens: 10 }), { code: "UNKNOWN_COST" });
    // New isolated test ledger; an operator must reconcile the old one before real use.
    process.env.OPENROUTER_LEDGER = join(dir, "second.jsonl");
    // also with the key file instead of the environment
    delete process.env.OPENROUTER_API_KEY;
    process.env.OPENROUTER_ENV_FILE = join(dir, "openrouter.env");
    writeFileSync(process.env.OPENROUTER_ENV_FILE, `OPENROUTER_API_KEY=${KEY}\n`);
    const calls = stubFetch(url => url.endsWith("/key") ? keyResponse() : Response.json({ choices: [{ message: { content: "x" } }], usage: { cost: 0 } }));
    await or.chat({ category: "text", model, system: "s", user: "u", maxTokens: 10 });
    assert.ok(calls.every(c => c.auth === "Bearer " + KEY && new URL(c.url).origin === "https://openrouter.ai"));
  } finally { Object.assign(console, orig); delete process.env.OPENROUTER_ENV_FILE; }
  const ledger = readFileSync(process.env.OPENROUTER_LEDGER!, "utf8");
  for (const text of [...seen, ledger]) assert.ok(!text.includes(KEY), "key leaked");
});

test("unlimited provider key refused before paid call",async()=>{
 sandbox();const calls=stubFetch(()=>Response.json({data:{limit:null,limit_remaining:null}}));
 await assert.rejects(or.chat({category:"text",model,system:"s",user:"u",maxTokens:10}),{code:"KEY_LIMIT_UNSET"});assert.equal(calls.length,1);
});
test("concurrent calls share exclusive ledger lock; unknown cost blocks subsequent calls",async()=>{
 sandbox();let release:()=>void=()=>{};const hold=new Promise<void>(r=>{release=r});
 globalThis.fetch=(async(input:string|URL)=>String(input).endsWith("/key")?keyResponse(): (await hold,Response.json({choices:[{message:{content:"x"}}],usage:{}}))) as typeof fetch;
 const first=or.chat({category:"text",model,system:"s",user:"u",maxTokens:10});
 await assert.rejects(or.chat({category:"text",model,system:"s",user:"u",maxTokens:10}),{code:"LEDGER_BUSY"});
 release();await assert.rejects(first,{code:"UNKNOWN_COST"});
 await assert.rejects(or.chat({category:"text",model,system:"s",user:"u",maxTokens:10}),{code:"UNKNOWN_COST"});
});
