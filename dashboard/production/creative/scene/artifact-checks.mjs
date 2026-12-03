import { promisify } from "node:util";
import { execFile } from "node:child_process";

const exec = promisify(execFile);
const ffmpeg = () => process.env.MEDIA_FFMPEG || "ffmpeg";

export async function checkArtifact(path, { width, height, frames, motionExpected }) {
  const { stdout } = await exec(process.env.MEDIA_FFPROBE || "ffprobe", [
    "-v", "error", "-show_streams", "-of", "json", path
  ], { timeout: 60000 });
  const video = JSON.parse(stdout).streams.find(stream => stream.codec_type === "video");
  if (!video) throw new Error("Missing decoded video stream");
  const { stdout: pixels } = await exec(ffmpeg(), [
    "-nostdin", "-v", "error", "-i", path, "-vf", "scale=64:64,format=gray",
    "-an", "-fps_mode", "passthrough", "-f", "rawvideo", "-"
  ], { encoding: "buffer", maxBuffer: 8 * 1024 * 1024, timeout: 60000 });
  const size = 64 * 64;
  const count = pixels.length / size;
  if (!Number.isInteger(count) || !count) throw new Error("Incomplete decoded frames");
  let longestDark = 0;
  let dark = 0;
  let longestStill = 0;
  let still = 0;
  for (let frame = 0; frame < count; frame++) {
    let sum = 0;
    let difference = 0;
    for (let index = frame * size; index < (frame + 1) * size; index++) {
      sum += pixels[index];
      if (frame) difference += Math.abs(pixels[index] - pixels[index - size]);
    }
    dark = sum / size < 8 ? dark + 1 : 0;
    still = frame && difference / size < 0.25 ? still + 1 : 0;
    longestDark = Math.max(dark, longestDark);
    longestStill = Math.max(still, longestStill);
  }
  return {
    "dimensions": video.width !== width || video.height !== height ? "fail" : "pass",
    "frame-timing": video.avg_frame_rate !== "30/1" || count !== frames ? "fail" : "pass",
    "black-segment": longestDark >= 3 ? "fail" : "pass",
    "frozen-motion": motionExpected ? (longestStill >= Math.ceil(count * 0.75) ? "fail" : "pass") : "not-applicable"
  };
}
