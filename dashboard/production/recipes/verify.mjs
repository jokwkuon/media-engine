// Technical checks on an encoded export. Passing them says the file is sound, not that the work is good:
// creative review of the exact artifact stays a separate, human decision.
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { promisify } from "node:util";

const exec = promisify(execFile);
const FFMPEG = process.env.MEDIA_FFMPEG || "ffmpeg";
const FFPROBE = process.env.MEDIA_FFPROBE || "ffprobe";

export async function sha256File(path) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest("hex");
}

/** @param {{ width: number, height: number, fps?: number, minSeconds?: number, maxSeconds?: number, loudness?: boolean }} expect */
export async function verifyVideo(path, expect) {
  const findings = [];
  const probe = JSON.parse((await exec(FFPROBE, ["-v", "error", "-show_entries",
    "format=duration:stream=codec_type,codec_name,width,height,avg_frame_rate,pix_fmt,color_space,color_transfer,color_primaries",
    "-of", "json", path])).stdout);
  const video = probe.streams.find(s => s.codec_type === "video");
  const audio = probe.streams.find(s => s.codec_type === "audio");
  const duration = Number(probe.format.duration);
  const [num, den] = String(video?.avg_frame_rate ?? "0/1").split("/").map(Number);
  const fps = den ? num / den : 0;
  if (!video) findings.push("no video stream");
  if (video && (video.width !== expect.width || video.height !== expect.height)) findings.push(`resolution ${video.width}x${video.height}`);
  if (expect.fps && Math.abs(fps - expect.fps) > 0.01) findings.push(`frame rate ${fps}`);
  if (expect.minSeconds && duration < expect.minSeconds) findings.push(`duration ${duration}s`);
  if (expect.maxSeconds && duration > expect.maxSeconds) findings.push(`duration ${duration}s`);
  if (video?.pix_fmt !== "yuv420p") findings.push(`pixel format ${video?.pix_fmt}`);
  // Full decode: any corrupt packet fails.
  await exec(FFMPEG, ["-nostdin", "-v", "error", "-xerror", "-i", path, "-f", "null", "-"], { maxBuffer: 8 << 20 })
    .catch(error => findings.push("decode error: " + String(error.stderr || error.message).slice(0, 200)));
  const scan = await exec(FFMPEG, ["-nostdin", "-hide_banner", "-nostats", "-i", path,
    "-vf", "blackdetect=d=0.5:pix_th=0.02,freezedetect=n=0.001:d=2.5", ...(audio ? ["-af", "ebur128=peak=true"] : ["-an"]),
    "-f", "null", "-"], { maxBuffer: 32 << 20 });
  const log = scan.stderr;
  const black = [...log.matchAll(/black_start:([\d.]+) black_end:([\d.]+)/g)].map(m => [+m[1], +m[2]]);
  const frozen = [...log.matchAll(/freeze_start: ([\d.]+)/g)].map(m => +m[1]);
  let loudness = null;
  if (audio) {
    const I = log.match(/Integrated loudness:\s+I:\s+(-?[\d.]+)/), TP = log.match(/True peak:\s+Peak:\s+(-?[\d.]+)/);
    loudness = { integratedLufs: I ? +I[1] : null, truePeakDbtp: TP ? +TP[1] : null };
    if (expect.loudness && (loudness.integratedLufs === null || Math.abs(loudness.integratedLufs + 14) > 1)) findings.push(`loudness ${loudness.integratedLufs} LUFS`);
    if (expect.loudness && (loudness.truePeakDbtp === null || loudness.truePeakDbtp > -1)) findings.push(`true peak ${loudness.truePeakDbtp} dBTP`);
  } else if (expect.loudness) findings.push("no audio stream");
  if (black.some(([a, b]) => b - a > 1)) findings.push("black segment over 1 s");
  return {
    technicalPass: findings.length === 0, findings, sha256: await sha256File(path), bytes: (await stat(path)).size,
    probe: { width: video?.width, height: video?.height, fps, duration, codec: video?.codec_name, pixFmt: video?.pix_fmt,
      colour: [video?.color_primaries, video?.color_transfer, video?.color_space], audio: audio?.codec_name ?? null },
    black, frozenStarts: frozen, loudness,
    creativeReview: "required: technical checks do not establish creative quality",
  };
}

export async function poster(video, out, at = 1.0) {
  await exec(FFMPEG, ["-nostdin", "-v", "error", "-y", "-ss", String(at), "-i", video, "-frames:v", "1", "-vf", "scale=540:-2", "-q:v", "3", out]);
  return out;
}

export async function contactSheet(video, out, columns = 6, rows = 2) {
  const { stdout } = await exec(FFPROBE, ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", video]);
  const step = Math.max(0.2, Number(stdout) / (columns * rows));
  await exec(FFMPEG, ["-nostdin", "-v", "error", "-y", "-i", video, "-vf",
    `fps=1/${step},scale=270:-2,tile=${columns}x${rows}:padding=6:color=black`, "-frames:v", "1", "-q:v", "3", out]);
  return out;
}
