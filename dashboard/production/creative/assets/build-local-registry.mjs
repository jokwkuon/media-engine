import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { registrySchema } from "../scene/manifest.mjs";

const [root] = process.argv.slice(2);
if (!root) throw Error("Usage: node build-local-registry.mjs ASSET_ROOT");
const read = async name => JSON.parse(await readFile(join(root, name), "utf8"));
const entries = await Promise.all([
  "gym-registry.json", "rocketbox-registry.json", "walk-registry.json", "walk-stage-registry.json",
].map(read));
for (const name of ["bench-registry.json", "bench-full-registry.json"]) {
  try {
    entries.push(await read(name));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}
const registry = registrySchema.parse({ version: 1, assets: Object.assign({}, ...entries.map(entry => entry.assets)) });
await writeFile(join(root, "registry.json"), JSON.stringify(registry, null, 2) + "\n");
