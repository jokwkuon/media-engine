import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

const paths = process.argv.slice(2);
if (!paths.length) throw Error("Usage: node inspect-motion-glb.mjs MOTION.glb [MOTION.glb ...]");

const inventory = await Promise.all(paths.map(async path => {
  const bytes = await readFile(path);
  if (bytes.length < 20 || bytes.toString("ascii", 0, 4) !== "glTF" ||
      bytes.readUInt32LE(4) !== 2 || bytes.readUInt32LE(8) !== bytes.length ||
      bytes.toString("ascii", 16, 20) !== "JSON" || bytes.readUInt32LE(12) > bytes.length - 20) {
    throw Error("Expected binary glTF v2 with a JSON chunk");
  }
  const file = JSON.parse(bytes.toString("utf8", 20, 20 + bytes.readUInt32LE(12)));
  const clips = (file.animations || []).map(item => {
    const inputs = item.samplers.map(sampler => file.accessors[sampler.input]);
    return {
      name: item.name ?? "", tracks: item.channels.length,
      startSeconds: Math.min(...inputs.map(accessor => accessor.min[0])),
      endSeconds: Math.max(...inputs.map(accessor => accessor.max[0])),
    };
  });
  return { path, sha256: createHash("sha256").update(bytes).digest("hex"),
    skeletons: (file.skins || []).map(skin => skin.joints.length), clips };
}));
console.log(JSON.stringify(inventory, null, 2));
