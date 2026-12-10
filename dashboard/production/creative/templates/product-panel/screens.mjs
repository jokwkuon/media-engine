// Screens for the product-panel template, resolved by stable asset reference instead of a pinned file path.
//
// A job screen can name its own asset:   { "asset_id": "...", "sha256": "...", "at": 19.0, "note": "..." }
// or inherit the spec's default footage: spec.footage = { "asset_id": "...", "sha256": "..." }
// The older form spec.footage = { "lock": "...inputs.lock.json", "key": "siri_bench_220" } still works: the lock
// supplies the asset ID and sha256, and the file still comes from the product vault.
// Video assets give a frame at `at` seconds; screenshots and images are used as they are.
// Every reference is authorized for one explicit use through assets/product-library.mjs.
import { execFileSync } from "node:child_process";
import { chmodSync, copyFileSync, existsSync, readFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";

// Vault blobs are read-only (0440); a working copy must be replaceable on the next render.
function copyPrivate(from, to) { rmSync(to, { force: true }); copyFileSync(from, to); chmodSync(to, 0o600); }
import { authorizeRenderAsset } from "../../assets/product-library.mjs";

function defaultRef(spec, dashboard) {
  const f = spec.footage;
  if (!f) return null;
  if (f.asset_id) return { asset_id: f.asset_id, sha256: f.sha256 };
  if (f.lock && f.key) {
    const entry = JSON.parse(readFileSync(resolve(dashboard, f.lock), "utf8")).footage[f.key];
    if (!entry) throw new Error(`lock ${f.lock} has no footage ${f.key}`);
    return { asset_id: entry.asset_id, sha256: entry.sha256 };
  }
  throw new Error("spec.footage needs asset_id (+ sha256) or lock + key");
}

function frameFilter(file) {
  const probe = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries",
    "stream=color_range,color_space", "-of", "json", file], { encoding: "utf8" })).streams[0] ?? {};
  const matrix = { bt709: "bt709", bt470bg: "bt601", smpte170m: "bt601" }[probe.color_space] ?? "bt709";
  const range = probe.color_range === "pc" ? "pc" : "tv";
  return `scale=in_color_matrix=${matrix}:out_color_matrix=bt709:in_range=${range}:out_range=pc`;
}

/**
 * @returns {Promise<{ screens: Array<{ file: string|null, note: string }>, inputs: object[] }>}
 *   file is null for a labelled placeholder (no reference and no vault use requested).
 */
export async function resolveScreens(spec, job, { use, dashboard, outDir, placeholder = false }) {
  const fallback = placeholder ? null : defaultRef(spec, dashboard);
  const screens = [], inputs = [];
  for (const [i, s] of (job.screens || []).entries()) {
    const ref = s.asset_id ? { asset_id: s.asset_id, sha256: s.sha256 } : fallback;
    if (s.clip && !s.asset_id) throw new Error(`screen ${i}: a clip needs its own asset_id`);
    if (!ref || placeholder) { screens.push({ file: null, note: s.note }); continue; }
    const a = await authorizeRenderAsset({ assetId: ref.asset_id, sha256: ref.sha256, use, productId: spec.product ?? spec.brand, brand: spec.brand });
    if (!a.sha256 || (ref.sha256 && a.sha256 !== ref.sha256)) throw new Error(`screen ${i}: ${ref.asset_id} version mismatch`);
    const png = join(outDir, `screen-${job.name}-${i}.png`);
    const isVideo = /\.(mp4|mov|m4v)$/i.test(a.path);
    if (isVideo && s.clip) {
      // A derived clip: [in, out] seconds of the authorized source, all-intra for frame-accurate seeking, BT.709,
      // audio kept only when the source has it. Provenance records the source asset, version and range.
      const [from, to] = s.clip;
      if (!(to > from)) throw new Error(`screen ${i}: clip range must increase`);
      const mp4 = join(outDir, `clip-${job.name}-${i}.mp4`);
      const hasAudio = execFileSync("ffprobe", ["-v", "error", "-select_streams", "a", "-show_entries", "stream=index", "-of", "csv=p=0", a.path], { encoding: "utf8" }).trim() !== "";
      execFileSync("ffmpeg", ["-v", "error", "-y", "-ss", String(from), "-t", String(to - from), "-i", a.path,
        "-vf", `${frameFilter(a.path).replace("out_range=pc", "out_range=tv")},fps=30,format=yuv420p`, "-c:v", "libx264", "-preset", "medium", "-crf", "14", "-g", "1",
        "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709",
        ...(hasAudio ? ["-c:a", "aac", "-b:a", "192k", "-ar", "48000"] : ["-an"]), mp4]);
      screens.push({ file: mp4, kind: "video", audio: hasAudio, note: s.note });
      inputs.push({ screen: i, asset_id: ref.asset_id, sha256: a.sha256, clip: [from, to], derived: "clip", approval: a.approval,
        privacy: a.privacy, use, permitted_uses: a.permittedUses });
      continue;
    }
    if (isVideo) {
      if (typeof s.at !== "number") throw new Error(`screen ${i}: ${ref.asset_id} is a video; give "at" seconds`);
      execFileSync("ffmpeg", ["-v", "error", "-y", "-ss", String(s.at), "-i", a.path, "-frames:v", "1", "-vf", frameFilter(a.path), png]);
    } else if (existsSync(a.path)) {
      copyPrivate(a.path, png);
    }
    screens.push({ file: png, note: s.note });
    inputs.push({ screen: i, asset_id: ref.asset_id, sha256: a.sha256, at: s.at ?? null, approval: a.approval,
      privacy: a.privacy, use, permitted_uses: a.permittedUses });
  }
  return { screens, inputs };
}

export function usageOf(args) {
  const i = args.indexOf("--use");
  const use = i >= 0 ? args[i + 1] : "test";
  if (!["test", "production", "distribution"].includes(use)) throw new Error("--use must be test, production or distribution");
  return use;
}
