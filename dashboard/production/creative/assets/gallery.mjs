import { readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { registrySchema } from "../scene/manifest.mjs";

const [directory] = process.argv.slice(2);
if (!directory) throw Error("Usage: node gallery.mjs ASSET_ROOT");
const root = resolve(directory);
const read = async name => JSON.parse(await readFile(join(root, name), "utf8"));
const registry = registrySchema.parse(await read("registry.json"));
const inspections = await Promise.all(["gym-inspection.json", "rocketbox-inspection.json"].map(read));

const escape = value => String(value).replace(/[&<>"']/g, char =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
const localPath = path => {
  if (!/^(library|previews)\/[a-z0-9-]+\.(blend|png)$/.test(path)) throw Error("Invalid gallery path");
  return escape(path);
};

const publisherUrl = value => {
  const url = new URL(value);
  if (url.protocol !== "https:") throw Error("Expected an HTTPS publisher URL");
  return escape(url.href);
};

const cards = inspections.flatMap(inspection => Object.entries(inspection.assets)).map(([id, item]) => {
  const entry = registry.assets[id];
  if (!entry) throw Error("Unregistered gallery item " + id);
  const views = Object.entries(item.previews).map(([angle, view]) => {
    const path = localPath(view.path);
    return `<figure><a href="${path}"><img loading="lazy" alt="${escape(entry.description + " " + angle)}" src="${path}"></a><figcaption>${escape(angle)}</figcaption></figure>`;
  });
  const compatible = entry.kind === "character" ? Object.values(registry.assets)
    .filter(asset => asset.kind === "action" && asset.rig === entry.rig)
    .map(asset => `<li><a href="${localPath(asset.location)}">${escape(asset.action)}</a></li>`) : [];
  return `<article><h2>${escape(entry.description)}</h2>
    <p>${escape(entry.kind)} · ${escape(entry.permittedUses.join(", "))} · ${escape(entry.license)} · ${escape(entry.version)}</p>
    <div class="views">${views.join("")}</div>
    <p>${escape(item.boundsMeters.join(" × "))} m · ${escape(item.meshes)} meshes · ${escape(item.triangles)} triangles${item.bones ? ` · ${Object.keys(item.bones).length} bones` : ""}</p>
    <p><a href="${localPath(entry.location)}">Editable Blender file</a> · <a href="${publisherUrl(entry.origin)}">Publisher</a></p>
    ${entry.rig ? `<p>Rig ID <code>${escape(entry.rig)}</code></p>` : ""}
    ${compatible.length ? `<p>Compatible review actions</p><ul>${compatible.join("")}</ul>` : ""}
    <details><summary>File hashes</summary><p>Source <code>${escape(item.sourceSha256)}</code></p><p>Blender <code>${escape(entry.sha256)}</code></p></details>
    </article>`;
});

await writeFile(join(root, "gallery.html"), `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Media Engine asset review</title>
<style>
:root{color-scheme:dark;font:1rem system-ui;background:#10171b;color:#ecf1f3}
body{max-width:66rem;margin:auto;padding:1.5rem}h1{margin-bottom:1rem}
input{width:min(100%,32rem);box-sizing:border-box;padding:.75rem;margin:.5rem 0 1rem}
article{padding:1rem 1.25rem;margin:1rem 0;border:1px solid #344952;border-radius:.5rem;background:#172329}
.views{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,12rem),1fr));gap:1rem}
figure{margin:0}figcaption{margin-top:.25rem;text-transform:capitalize}
img{width:100%;height:auto;display:block;border-radius:.25rem}a{color:#a8e4ef}code{overflow-wrap:anywhere}
</style>
<main><h1>Media Engine asset review</h1>
<label for="search">Search assets</label><br><input id="search" type="search">
<p id="count" role="status"></p>
${cards.join("\n")}</main>
<script>
const input = document.querySelector("#search");
const publisherUrl = value => {
  const url = new URL(value);
  if (url.protocol !== "https:") throw Error("Expected an HTTPS publisher URL");
  return escape(url.href);
};

const cards = [...document.querySelectorAll("article")];
function filter() {
  const query = input.value.trim().toLowerCase();
  for (const card of cards) card.hidden = !card.textContent.toLowerCase().includes(query);
  document.querySelector("#count").textContent = cards.filter(card => !card.hidden).length + " assets";
}
input.addEventListener("input", filter);
filter();
</script></html>\n`);
