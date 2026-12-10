// Plan and price OpenRouter work for a batch. Uses public endpoints only; never calls a paid endpoint.
//   node scripts/openrouter-plan.mjs --dry-run [--text-ceiling 0.5] [--vision-ceiling 1] [--shots 10] [--premium 3]
import * as or from "../production/openrouter.mjs";

const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i < 0 ? d : Number(process.argv[i + 1]); };
if (!process.argv.includes("--dry-run")) { console.error("Only --dry-run is supported here; spending runs through the batch scripts."); process.exit(2); }
process.env.OPENROUTER_DRY_RUN = "1";
const textCeil = arg("text-ceiling", 0.5), visionCeil = arg("vision-ceiling", 1), shots = arg("shots", 10), premium = arg("premium", 3);
const usd = n => "$" + n.toFixed(3);

const models = await or.listModels();
const text = or.pickModel(models, "text", textCeil), vision = or.pickModel(models, "vision", visionCeil);
const vids = await or.listVideoModels();
const req = { duration: 5, aspect_ratio: "9:16", firstFrame: true };
const usable = (m, resolution) => { try { or.validateVideo(m, { ...req, resolution }); return true; } catch { return false; } };
const priced = (resolution) => vids.filter(m => usable(m, resolution))
  .flatMap(m => { try { return [{ m, est: or.estimateVideo(m, { ...req, resolution }) }]; } catch { return []; } })  // unpriceable: skip
  .sort((a, b) => a.est - b.est);
const draft = priced("480p").filter(x => !/heygen|avatar/i.test(x.m.id))[0];
const prem = priced("720p").filter(x => x.est <= or.PER_CALL_MAX_USD).sort((a, b) => b.est - a.est)[0];

const plan = [
  { item: "Batch-02 copy and captions (text)", category: "text", calls: 14, each: text ? or.estimateChat(text, { system: "x".repeat(2400), user: "x".repeat(6000), maxTokens: 1800 }) : 0 },
  { item: "Creative review of contact sheets (vision)", category: "vision", calls: 8, each: vision ? or.estimateChat(vision, { system: "x".repeat(2000), user: "x".repeat(800), images: 1, maxTokens: 1000 }) : 0 },
  { item: `B-roll drafts: ${shots} shots, ${draft?.m.id} 480p 9:16 5 s`, category: "video", calls: shots, each: draft?.est ?? 0, retries: shots },
  { item: `Premium re-renders: top ${premium}, ${prem?.m.id} 720p`, category: "video", calls: premium, each: prem?.est ?? 0, retries: premium },
];

console.log("OpenRouter dry run: no paid calls are made.\n");
console.log(`Ceilings for approval: text <= $${textCeil}/M output tokens, vision <= $${visionCeil}/M output tokens, any single call <= ${usd(or.PER_CALL_MAX_USD)}`);
console.log(`  text model:   ${text ? `${text.id} (in $${text.inPerM.toFixed(3)}/M, out $${text.outPerM.toFixed(3)}/M)` : "none under ceiling"}`);
console.log(`  vision model: ${vision ? `${vision.id} (in $${vision.inPerM.toFixed(3)}/M, out $${vision.outPerM.toFixed(3)}/M)` : "none under ceiling"}`);
console.log(`  video draft:  ${draft ? `${draft.m.id} 480p ~${usd(draft.est)} per 5 s clip` : "none"}`);
console.log(`  video premium:${prem ? ` ${prem.m.id} 720p ${usd(prem.est)} per 5 s clip` : " none under the per-call cap"}\n`);
const caps = { ...or.CAPS };
let expected = 0, worst = 0;
for (const p of plan) {
  const e = p.calls * p.each, w = e + (p.retries || 0) * p.each;
  expected += e; worst += w;
  console.log(`${p.item.padEnd(58)} ${String(p.calls).padStart(3)} x ${usd(p.each)} = ${usd(e)}  (worst ${usd(w)}, ${p.category} cap $${caps[p.category]})`);
}
const byCat = c => plan.filter(p => p.category === c).reduce((s, p) => s + p.calls * p.each * (p.retries ? 2 : 1), 0);
console.log(`\nExpected ${usd(expected)}; worst case with 2 attempts per shot ${usd(worst)}.`);
for (const c of ["text", "vision", "video"]) if (byCat(c) > caps[c]) console.log(`WARNING: ${c} worst case ${usd(byCat(c))} exceeds its cap $${caps[c]}; the cap stops it first.`);
console.log(`Budget $${or.TOTAL_USD}: video $${caps.video}, text $${caps.text}, vision $${caps.vision}, reserve $${or.RESERVE_USD} locked. Spent so far: ${usd(or.spent(null))}.`);
