import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, mkdtemp, readFile, realpath, rename, stat, writeFile } from "node:fs/promises";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { runProductionTool as run } from "../../subprocess.mjs";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import { registrySchema, validateScene } from "./manifest.mjs";
import { writeJson } from "../vision.mjs";

export { run };
const script = fileURLToPath(new URL("assemble.py", import.meta.url));
const ffmpeg = () => process.env.MEDIA_FFMPEG || "ffmpeg";
const ffprobe = () => process.env.MEDIA_FFPROBE || "ffprobe";
const blenderDevice = () => process.env.MEDIA_BLENDER_DEVICE || "CPU";
const digest = data => createHash("sha256").update(data).digest("hex");
async function hashFile(path) {
  const hash = createHash("sha256");
  for await (const data of createReadStream(path)) hash.update(data);
  return hash.digest("hex");
}

function dependencyIds(shot) {
  const audio = [shot.ambience, ...shot.sound.map(event => event.asset)].filter(Boolean);
  const visual = shot.renderer === "blender" ? [
    shot.environment, shot.lighting, ...shot.actors.flatMap(actor => [actor.asset, actor.action]),
    ...shot.props.map(prop => prop.asset)
  ] : [shot.asset];
  return [...new Set([...visual, ...audio])].sort();
}

async function assetsFor(ids, registry, root) {
  return Object.fromEntries(await Promise.all(ids.map(async id => {
    const entry = registry.assets[id];
    const path = await realpath(resolve(root, entry.location));
    const location = relative(root, path);
    if (!location || isAbsolute(entry.location) || isAbsolute(location) || location === ".." ||
        location.startsWith(".." + sep) || !(await stat(path)).isFile() ||
        await hashFile(path) !== entry.sha256) throw new Error("Asset integrity check failed for " + id);
    return [id, { ...entry, path }];
  })));
}

async function probe(path) {
  const { stdout } = await run(ffprobe(), ["-v", "error", "-show_streams", "-of", "json", path]);
  return JSON.parse(stdout).streams;
}

async function verifyVideo(path, frames, scale) {
  const streams = await probe(path);
  const video = streams.find(stream => stream.codec_type === "video");
  const audio = streams.find(stream => stream.codec_type === "audio");
  if (!video || video.width !== 1080 * scale / 100 || video.height !== 1920 * scale / 100 ||
      video.avg_frame_rate !== "30/1" || Number(video.nb_frames) !== frames ||
      video.codec_name !== "h264" || video.pix_fmt !== "yuv420p" ||
      !audio || audio.codec_name !== "aac" || audio.sample_rate !== "48000" || audio.channels !== 2) {
    throw new Error("Shot failed encoding verification");
  }
  const durationError = Math.abs(Number(audio.duration) - frames / 30);
  const startDifference = Math.abs(Number(audio.start_time) - Number(video.start_time));
  if (!(durationError <= 1 / 30 && startDifference <= 1 / 30)) {
    throw new Error("Audio timeline differs from the video timeline by more than one frame");
  }
}

async function verifyAudioSamples(path, policy) {
  const { stderr } = await run(ffmpeg(), ["-nostdin", "-hide_banner", "-nostats", "-i", path,
    "-vn", "-af", "astats=measure_perchannel=none:measure_overall=Peak_level", "-f", "null", "-"],
  { timeout: 120000 });
  const peak = stderr.match(/Peak level dB: (-inf|-?\d+(?:\.\d+)?)/)?.[1];
  if (!peak) throw new Error("Audio sample verification is unavailable");
  if (policy === "intentional-silence") {
    if (peak !== "-inf") throw new Error("Intentional silence contains audible samples");
    return null;
  }
  if (peak === "-inf") throw new Error("Exported audio is silent");
  if (Number(peak) >= 0) throw new Error("Exported audio reaches digital full scale");
  return Number(peak);
}

async function conformedClip(shot, assets, scale) {
  const path = assets[shot.asset].path;
  const streams = await probe(path);
  const stream = streams.find(item => item.codec_type === "video");
  if (scale !== 100 || !stream || stream.width !== 1080 || stream.height !== 1920 ||
      stream.avg_frame_rate !== "30/1" || Number(stream.nb_frames) < shot.inFrame + shot.frames ||
      !Number.isInteger(Number(stream.nb_frames))) throw new Error("Clip cannot satisfy native shot specifications");
  return { input: ["-protocol_whitelist", "file,pipe", "-i", path], trim: shot.inFrame, hasAudio: streams.some(item => item.codec_type === "audio") };
}

const adapters = {
  blender: async (shot, assets, scale, samples, output) => {
    const request = join(output, "assembly.json");
    await writeJson(request, { shot, assets, scale, samples, output, device: blenderDevice() });
    try {
      const { stdout, stderr } = await run(process.env.MEDIA_BLENDER || "blender", [
      "-b", "--factory-startup", "--disable-autoexec", "--python-exit-code", "1", "--python", script, "--", request
    ], { timeout: 3600000, maxBuffer: 32 * 1024 * 1024 });
      await writeFile(join(output, "blender.log"), stdout + stderr);
    } catch (error) {
      await writeFile(join(output, "blender.log"), (error.stdout || "") + (error.stderr || "") + error.message);
      throw error;
    }
    return { input: ["-framerate", "30", "-start_number", "1", "-i", join(output, "frame-%04d.png")], trim: 0 };
  },
  hyperframes: async (shot, assets, scale, _samples, output) => {
    const asset = assets[shot.asset];
    if (asset.format !== "html") return conformedClip(shot, assets, scale);
    if (scale !== 100) throw new Error("HyperFrames projects require native dimensions");
    const project = join(output, "hyperframes");
    await mkdir(project);
    await writeFile(join(project, "index.html"), await readFile(asset.path));
    const media = join(output, "hyperframes.mp4");
    const cli = process.env.MEDIA_HYPERFRAMES || fileURLToPath(
      new URL("../../hyperframes/node_modules/hyperframes/bin/hyperframes.mjs", import.meta.url)
    );
    try {
      const result = await run(process.execPath, [cli, "render", project, "--workers", "1",
        "--no-browser-gpu", "--no-best-effort", "--output", media, "--json"], {
        timeout: 360000, maxBuffer: 8 * 1024 * 1024,
        ffmpeg: process.env.MEDIA_FFMPEG, ffprobe: process.env.MEDIA_FFPROBE
      });
      await writeFile(join(output, "hyperframes.log"), result.stdout + result.stderr);
    } catch (error) {
      await writeFile(join(output, "hyperframes.log"), (error.stdout || "") + (error.stderr || "") + error.message);
      throw error;
    }
    return conformedClip(shot, { [shot.asset]: { path: media } }, scale);
  },
  comfyui: conformedClip,
  "licensed-footage": conformedClip
};

async function editShot(shot, assets, source, output) {
  const duration = (shot.frames / 30).toFixed(9);
  const audio = [
    ...(shot.ambience ? [{ frame: 0, asset: shot.ambience }] : []), ...shot.sound
  ];
  const policy = shot.audioPolicy ?? (source.hasAudio
    ? (audio.length ? "preserve-source-and-mix-cues" : "preserve-source")
    : (audio.length ? "mix-declared-audio" : "intentional-silence"));
  const preserveSource = policy.startsWith("preserve-source");
  if (preserveSource && !source.hasAudio) throw new Error("Audio policy requires a source audio stream");
  const inputs = [...source.input, "-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo"];
  const filters = [
    `[0:v]trim=start_frame=${source.trim}:end_frame=${source.trim + shot.frames},setpts=PTS-STARTPTS[v0]`
  ];
  let videoOutput = "v0";
  if (shot.transition === "fade-out") {
    filters.push(`[v0]fade=t=out:s=${shot.frames - 6}:n=5[vfade]`);
    videoOutput = "vfade";
  }
  if (shot.overlays.length) {
    const header = `[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
WrapStyle: 0
[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Top,DejaVu Sans,52,&H00FFFFFF,&H00FFFFFF,&H80000000,&H80000000,-1,0,0,0,100,100,0,0,3,8,0,8,120,120,224,1
Style: Bottom,DejaVu Sans,52,&H00FFFFFF,&H00FFFFFF,&H80000000,&H80000000,-1,0,0,0,100,100,0,0,3,8,0,2,120,120,320,1
[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;
    const timestamp = frame => {
      const ticks = Math.floor(frame * 100 / 30);
      return `0:${String(Math.floor(ticks / 6000)).padStart(2, "0")}:${String(Math.floor(ticks / 100) % 60).padStart(2, "0")}.${String(ticks % 100).padStart(2, "0")}`;
    };
    const lines = shot.overlays.map(({ start, end, anchor, text }) =>
      `Dialogue: 0,${timestamp(start)},${timestamp(end)},${anchor === "top" ? "Top" : "Bottom"},,0,0,0,,${text.replace(/[{}\\\r\n]/g, " ")}`);
    await writeFile(join(output, "overlays.ass"), header + lines.join("\n") + "\n");
    filters.push(`[${videoOutput}]ass=overlays.ass[v1]`);
    videoOutput = "v1";
  }
  filters.push(`[1:a]atrim=duration=${duration}[silence]`);
  for (const [index, event] of audio.entries()) {
    inputs.push("-protocol_whitelist", "file,pipe", "-i", assets[event.asset].path);
    filters.push(`[${index + 2}:a]aresample=48000,aformat=channel_layouts=stereo,adelay=${event.frame * 1600}S:all=1[a${index}]`);
  }
  const tracks = audio.map((_, index) => `[a${index}]`);
  if (preserveSource) {
    const firstSample = source.trim * 1600;
    const lastSample = firstSample + shot.frames * 1600;
    filters.push(`[0:a]aresample=48000:first_pts=0,aformat=channel_layouts=stereo,atrim=start_sample=${firstSample}:end_sample=${lastSample},asetpts=PTS-STARTPTS[source]`);
    tracks.unshift("[source]");
  }
  const limiter = tracks.length > 1 ? ",alimiter=limit=0.85:latency=1" : "";
  filters.push(`[silence]${tracks.join("")}amix=inputs=${tracks.length + 1}:duration=first:normalize=0${limiter},asplit[aout][master]`);
  await run(ffmpeg(), [
    "-nostdin", "-v", "error", ...inputs, "-filter_complex_threads", "2", "-filter_complex", filters.join(";"),
    "-map", `[${videoOutput}]`, "-map", "[aout]", "-t", duration,
    "-r", "30", "-c:v", "libx264", "-crf", "17", "-pix_fmt", "yuv420p", "-c:a", "aac", "shot.mp4",
    "-map", "[master]", "-t", duration, "-c:a", "pcm_s24le", "mix.wav"
  ], { cwd: output, timeout: 300000 });
  return policy;
}

async function renderShot(shot, assets, root, scale, samples) {
  const key = digest(JSON.stringify({ shot, assets, scale, samples,
    pipeline: await Promise.all([script, fileURLToPath(import.meta.url)].map(hashFile)),
    tools: [ffmpeg(), process.env.MEDIA_BLENDER || "blender", blenderDevice(), process.env.MEDIA_HYPERFRAMES] }));
  const target = join(root, key);
  const media = join(target, "shot.mp4");
  let checkpoint;
  try {
    checkpoint = JSON.parse(await readFile(join(target, "checkpoint.json"), "utf8"));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  if (checkpoint) {
    if (await hashFile(media) !== checkpoint.sha256 || await hashFile(join(target, "mix.wav")) !== checkpoint.audioSha256) throw new Error("Checkpoint hash mismatch");
    await verifyVideo(media, shot.frames, scale);
    return { ...checkpoint, path: media, reused: true };
  }
  const output = await mkdtemp(join(root, ".shot-"));
  const started = performance.now();
  const source = await adapters[shot.renderer](shot, assets, scale, samples, output);
  const audioPolicy = await editShot(shot, assets, source, output);
  const localMedia = join(output, "shot.mp4");
  await verifyVideo(localMedia, shot.frames, scale);
  const audioPeakDbfs = await verifyAudioSamples(localMedia, audioPolicy);
  checkpoint = { id: shot.id, renderer: shot.renderer, frames: shot.frames, key, audioPolicy, audioPeakDbfs,
    sha256: await hashFile(localMedia), audioSha256: await hashFile(join(output, "mix.wav")), wallSeconds: (performance.now() - started) / 1000 };
  await writeJson(join(output, "checkpoint.json"), checkpoint);
  try {
    await rename(output, target);
  } catch (error) {
    if (!["EEXIST", "ENOTEMPTY"].includes(error.code)) throw error;
    const winner = JSON.parse(await readFile(join(target, "checkpoint.json"), "utf8"));
    if (winner.sha256 !== await hashFile(media) || winner.audioSha256 !== await hashFile(join(target, "mix.wav"))) throw new Error("Concurrent checkpoint hash mismatch");
    return { ...winner, path: media, reused: true };
  }
  return { ...checkpoint, path: media, reused: false };
}

export async function renderScene(input, { registry, assetRoot, output, use = "production",
  evidence, scale = 100, samples = 24, onProgress = async () => {}, onShot = async () => {} }) {
  if (!["CPU", "CUDA"].includes(blenderDevice()) || ![25, 50, 100].includes(scale) || !Number.isInteger(samples) || samples < 1 || samples > 512) {
    throw new Error("Invalid render settings");
  }
  registry = registrySchema.parse(registry);
  const scene = validateScene(input, registry, use, evidence);
  await onProgress({ stage: "validating", completed: 0, total: scene.shots.length });
  const allAssets = await assetsFor([...new Set(scene.shots.flatMap(dependencyIds))], registry, await realpath(assetRoot));
  const root = resolve(output);
  const cache = join(root, "shots");
  await mkdir(cache, { recursive: true, mode: 0o700 });
  const shots = [];
  for (const shot of scene.shots) {
    const assets = Object.fromEntries(dependencyIds(shot).map(id => [id, allAssets[id]]));
    await onProgress({ stage: "rendering", completed: shots.length, total: scene.shots.length });
    const operation = shot.renderer === "blender" ? "render_animation"
      : shot.renderer === "hyperframes" && assets[shot.asset]?.format === "html" ? "render_template_composition"
        : "trim_transcode_and_composite_existing_media";
    const context = {
      shot: shots.length + 1, renderer: shot.renderer, operation, frames: shot.frames,
      assetHashes: Object.values(assets).map(asset => asset.sha256), scale, samples
    };
    await onShot("shot_started", context);
    let result;
    try {
      result = await renderShot(shot, assets, cache, scale, samples);
    } catch (error) {
      await onShot("shot_failed", context);
      throw error;
    }
    await onShot(result.reused ? "shot_checkpoint_reused" : "shot_completed", {
      ...context, videoSha256: result.sha256, audioSha256: result.audioSha256,
      audioPolicy: result.audioPolicy, audioPeakDbfs: result.audioPeakDbfs,
      ...(result.reused ? {} : { wallSeconds: result.wallSeconds })
    });
    shots.push(result);
  }
  await onProgress({ stage: "assembling", completed: shots.length, total: scene.shots.length });
  const revision = await mkdtemp(join(root, "revision-"));
  await writeJson(join(revision, "manifest.json"), scene);
  await writeFile(join(revision, "concat.txt"), shots.map(shot => `file '../shots/${shot.key}/shot.mp4'\nduration ${(shot.frames / 30).toFixed(9)}`).join("\n") + "\n");
  await writeFile(join(revision, "audio.txt"), shots.map(shot => `file '../shots/${shot.key}/mix.wav'`).join("\n") + "\n");
  const video = join(revision, "video.mp4");
  await run(ffmpeg(), ["-nostdin", "-v", "error", "-f", "concat", "-safe", "0", "-i", join(revision, "concat.txt"),
    "-f", "concat", "-safe", "0", "-i", join(revision, "audio.txt"),
    "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", "-c:a", "aac", "-movflags", "+faststart", video], { timeout: 300000 });
  await verifyVideo(video, shots.reduce((sum, shot) => sum + shot.frames, 0), scale);
  await verifyAudioSamples(video, shots.every(shot => shot.audioPolicy === "intentional-silence")
    ? "intentional-silence" : "mix-declared-audio");
  const loudness = await run(ffmpeg(), ["-nostdin", "-hide_banner", "-nostats", "-i", video,
    "-vn", "-af", "ebur128=peak=true", "-f", "null", "-"], { timeout: 120000, maxBuffer: 2 * 1024 * 1024 });
  await writeFile(join(revision, "loudness.log"), loudness.stderr);
  const result = { video, revision, shots, use, technicalPass: true, creativeStatus: "pending", publishing: "disabled" };
  await writeJson(join(revision, "technical.json"), result);
  return result;
}
