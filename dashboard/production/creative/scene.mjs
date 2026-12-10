import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { jobs } from "../catalog.mjs";
import { renderScene } from "./scene/render.mjs";

const { positionals: [manifest, registryPath, assetRoot, output, extra], values } = parseArgs({
  allowPositionals: true, options: { preview: { type: "boolean" }, use: { type: "string", default: "production" } }
});
if (!manifest || !registryPath || !assetRoot || !output || extra || !["test", "production"].includes(values.use)) {
  throw new Error("Usage: production/creative/run scene MANIFEST REGISTRY ASSET_ROOT OUTPUT [--preview] [--use test|production]");
}
const read = async path => JSON.parse(await readFile(path, "utf8"));
const evidence = new Set(jobs.filter(job => job.evidence).map(job => job.evidence.url));
const result = await renderScene(await read(manifest), {
  registry: await read(registryPath), assetRoot, output, evidence, use: values.use,
  scale: values.preview ? 25 : 100, samples: values.preview ? 2 : 24
});
console.log(JSON.stringify(result));
