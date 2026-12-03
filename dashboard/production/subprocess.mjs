import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execute = promisify(execFile);
const runtimeVariables = [
  "PATH", "Path", "HOME", "USERPROFILE", "LOCALAPPDATA", "APPDATA", "SystemRoot", "WINDIR",
  "TEMP", "TMP", "TMPDIR", "LANG", "LC_ALL", "LD_LIBRARY_PATH", "DYLD_LIBRARY_PATH",
  "XDG_CACHE_HOME", "XDG_RUNTIME_DIR", "DISPLAY", "WAYLAND_DISPLAY",
  "CUDA_VISIBLE_DEVICES", "HIP_VISIBLE_DEVICES", "FONTCONFIG_FILE", "FONTCONFIG_PATH",
  "PUPPETEER_EXECUTABLE_PATH", "PUPPETEER_CACHE_DIR", "PLAYWRIGHT_BROWSERS_PATH",
];

export function runProductionTool(file, args, { ffmpeg, ffprobe, ...options } = {}) {
  const env = Object.fromEntries(runtimeVariables.flatMap(name =>
    process.env[name] === undefined ? [] : [[name, process.env[name]]]
  ));
  env.HYPERFRAMES_NO_TELEMETRY = "1";
  env.HYPERFRAMES_NO_UPDATE_CHECK = "1";
  if (ffmpeg) env.HYPERFRAMES_FFMPEG_PATH = ffmpeg;
  if (ffprobe) env.HYPERFRAMES_FFPROBE_PATH = ffprobe;
  return execute(file, args, { ...options, env });
}
