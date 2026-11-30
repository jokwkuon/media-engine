import assert from "node:assert/strict";
import test from "node:test";
import { summarizeMeasurements } from "../src/lib/analytics.ts";
import { slideDocumentSchema } from "../src/lib/slides.ts";
import { decodePlan, modelPlanSchema, normalizeTitle, proposalSchema } from "../src/lib/proposal.ts";

const proposal = {
  accountId: "2cebf250-98c8-47ac-8269-12b444baf32a",
  title: "One more rep",
  format: "short_video",
  plannedDate: "2026-12-01",
  hook: "The coach turns the phone face down.",
  outline: "Film a set, record the reps by voice, then show the workout log.",
  cta: "Join the waitlist.",
  metric: "Waitlist signups",
};

test("validates and trims proposal fields", () => {
  assert.deepEqual(proposalSchema.parse({ ...proposal, title: " One more rep " }), proposal);
});

test("rejects missing, oversized and invalid fields", () => {
  for (const invalid of [
    { hook: undefined }, { outline: "a".repeat(901) }, { plannedDate: "2026-02-30" },
    { accountId: "A1" }, { format: "story" }, { title: "!!!" },
  ]) {
    assert.equal(proposalSchema.safeParse({ ...proposal, ...invalid }).success, false);
  }
});

test("decodes batches and rejects non-JSON and missing envelopes", () => {
  assert.deepEqual(decodePlan(JSON.stringify({ proposals: [proposal] })), [proposal]);
  assert.throws(() => decodePlan('{"proposals":['), SyntaxError);
  assert.throws(() => decodePlan("{}"), SyntaxError);
});

test("advertises short IDs and bounded batch size to Ollama", () => {
  const generated = JSON.stringify(modelPlanSchema(["A1"], 2));
  assert.match(generated, /"accountId":\{"type":"string","enum":\["A1"\]\}/);
  assert.match(generated, /"minItems":2/);
  assert.equal(normalizeTitle("ＯＮＥ -- more rep!"), "one more rep");
});

test("validates slide geometry, colors and private asset names", () => {
  const id = proposal.accountId;
  const layer = { id, kind:"image", x:0,y:0,w:400,h:400,color:"#ffffff",text:"",fontSize:60,align:"center",weight:700,asset:"private-photo.png" };
  const document = (input:unknown) => ({ format:"portrait",slides:[{id,background:"#123456",layers:[input]}] });
  assert.ok(slideDocumentSchema.safeParse(document(layer)).success);
  for(const invalid of [{x:Infinity},{y:1100},{color:"white"},{asset:"../another-brand/private.png"},{kind:"video"}]) {
    assert.equal(slideDocumentSchema.safeParse(document({...layer,...invalid})).success,false);
  }
});

test("keeps unmeasured metrics null and counts observed zeroes", () => {
  assert.deepEqual(summarizeMeasurements([null,undefined]),{total:null,mean:null,count:0});
  assert.deepEqual(summarizeMeasurements([0,null,24]),{total:24,mean:12,count:2});
});
