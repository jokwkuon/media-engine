// Find resources for a job, or validate the registry.
// node production/resources/find.mjs [--category C] [--horizon v0|long-term|rejected] [--style S] [--text WORD]
// node production/resources/find.mjs --validate
import { readFile } from "node:fs/promises";
const reg = JSON.parse(await readFile(new URL("./registry.json", import.meta.url), "utf8"));
const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, all) =>
  v.startsWith("--") ? [...a, [v.slice(2), all[i + 1]?.startsWith("--") || all[i + 1] === undefined ? true : all[i + 1]]] : a, []));
if (args.validate) {
  const need = Object.keys(reg.fields), errors = [], seen = new Set();
  for (const r of reg.resources) {
    for (const f of need) if (r[f] === undefined || r[f] === "") errors.push(`${r.id ?? "?"}: missing ${f}`);
    if (!reg.categories.includes(r.category)) errors.push(`${r.id}: unknown category ${r.category}`);
    if (!["v0", "long-term", "rejected"].includes(r.horizon)) errors.push(`${r.id}: bad horizon ${r.horizon}`);
    if (r.category === "asset-libraries" && !r.creator) errors.push(`${r.id}: asset library needs creator`);
    if (seen.has(r.id)) errors.push(`duplicate ${r.id}`); seen.add(r.id);
  }
  for (const c of reg.categories) if (!reg.resources.some(r => r.category === c)) errors.push(`category ${c} is empty`);
  if (errors.length) { console.error(errors.join("\n")); process.exit(1); }
  console.log(`registry ok: ${reg.resources.length} resources, ${reg.categories.length} categories`); process.exit(0);
}
const hit = reg.resources.filter(r =>
  (!args.category || r.category === args.category) && (!args.horizon || r.horizon === args.horizon) &&
  (!args.style || r.styles.includes(args.style) || r.styles.includes("any")) &&
  (!args.text || JSON.stringify(r).toLowerCase().includes(String(args.text).toLowerCase())));
for (const r of hit) console.log(`${r.horizon.padEnd(9)} ${r.category.padEnd(19)} ${r.id.padEnd(34)} ${r.verification}\n          ${r.use}`);
console.error(`${hit.length} of ${reg.resources.length}`);
