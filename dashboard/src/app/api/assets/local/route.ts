import { readFile, realpath, stat } from "node:fs/promises";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { registrySchema } from "../../../../../production/creative/scene/manifest.mjs";
import { actor } from "@/lib/social/store";
import { SocialError } from "@/lib/social/tiktok";
import { z } from "zod";

const inspection = z.object({
  assets: z.record(z.string(), z.object({
    boundsMeters: z.array(z.number()),
    previews: z.record(z.string(), z.object({ path: z.string() })),
  })),
});
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

async function contained(root: string, name: string) {
  const path = await realpath(resolve(root, name));
  const child = relative(root, path);
  if (!child || child === ".." || child.startsWith(".." + sep) || isAbsolute(child)) throw Error("Path outside vault");
  return path;
}

export async function GET(request: Request) {
  try {
    const owner = await actor(request);
    const directory = process.env.MEDIA_ENGINE_ASSET_VAULT;
    if (!directory || owner !== process.env.MEDIA_ENGINE_ASSET_VAULT_OWNER) {
      return Response.json({ error: "No production vault is assigned to this workspace." }, { status: 404, headers });
    }

    const root = await realpath(directory);
    const load = async (name: string) => JSON.parse(await readFile(await contained(root, name), "utf8"));
    const registry = registrySchema.parse(await load("registry.json"));
    const inspections = await Promise.all(["gym-inspection.json", "rocketbox-inspection.json"].map(async name => {
      try { return inspection.parse(await load(name)).assets; } catch { return {}; }
    }));
    const lookup = Object.assign({}, ...inspections) as z.infer<typeof inspection>["assets"];
    const getPreview = (asset: string) => {
      const item = Object.hasOwn(lookup, asset) ? lookup[asset] : undefined;
      const preferred = item?.previews.detail;
      const candidates = [preferred, ...Object.values(item?.previews ?? {})];
      return candidates.find(view => view && /^previews\/[a-z0-9-]+\.png$/.test(view.path))?.path;
    };
    const id = new URL(request.url).searchParams.get("preview");
    if (id !== null) {
      const preview = Object.hasOwn(registry.assets, id) ? getPreview(id) : undefined;
      if (!preview) return new Response(null, { status: 404, headers });
      const path = await contained(root, preview);
      const file = await stat(path);
      if (!file.isFile() || file.size > 8 * 1024 * 1024) return new Response(null, { status: 404, headers });
      const bytes = await readFile(path);
      if (!bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
        return new Response(null, { status: 415, headers });
      }
      return new Response(new Uint8Array(bytes), { headers: { ...headers, "Content-Type": "image/png" } });
    }

    const assets = await Promise.all(Object.entries(registry.assets).map(async ([id, entry]) => ({
      id, name: entry.description, kind: entry.kind, checksum: entry.sha256, version: entry.version,
      license: entry.license, origin: entry.origin, uses: entry.permittedUses, rig: "rig" in entry ? entry.rig : null,
      hasPreview: Boolean(getPreview(id)), bounds: Object.hasOwn(lookup, id) ? lookup[id].boundsMeters : null,
      located: typeof entry.location === "string" && await contained(root, entry.location).then(path => stat(path)).then(info => info.isFile()).catch(() => false),
    })));
    return Response.json({ assets }, { headers });
  } catch (failure) {
    const status = failure instanceof SocialError ? failure.status : 503;
    return Response.json({ error: status === 401 ? "Sign in to view production assets." :
      "Could not read the assigned production vault. Check its registry and files on the dashboard server." }, { status, headers });
  }
}
