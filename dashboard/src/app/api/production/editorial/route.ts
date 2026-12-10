import { runProductionTool } from "../../../../../production/subprocess.mjs";
import { createReadStream } from "node:fs";
import { mkdir, rm, stat } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { Readable } from "node:stream";
const root = process.cwd();
const editorial = join(root, "production", "editorial");
const outputs = join(root, "production-output", "editorial");
const assetNames = /^(gymscience-rest-clock\.mp4|dailygym-push-up(?:-0[1-5]\.png|\.zip))$/;
const types: Record<string, string> = { mp4: "video/mp4", zip: "application/zip", png: "image/png" };
const loopback = new Set(["localhost", "127.0.0.1", "[::1]"]);

function enabled(request: Request) {
  const host = request.headers.get("host");
  if (process.env.MEDIA_EDITORIAL_LOCAL !== "1" || !host) return false;
  try {
    const url = new URL("http://" + host);
    const origin = request.headers.get("origin");
    return loopback.has(url.hostname) && (!origin || new URL(origin).host === url.host);
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  if (!enabled(request)) return new Response(null, { status: 404 });
  const concept = new URL(request.url).searchParams.get("concept");
  if (concept !== "video" && concept !== "carousel") {
    return Response.json({ error: "Select a production concept." }, { status: 400 });
  }
  // A browser cannot issue a cross-origin render through a regular HTML form.
  if (request.headers.get("x-editorial-action") !== "render") {
    return Response.json({ error: "Start the render from Production studio." }, { status: 403 });
  }
  const run = randomUUID();
  const destination = join(outputs, run);
  try {
    await mkdir(destination, { recursive: true, mode: 0o700 });
    await runProductionTool(process.execPath, [join(editorial, "render.mjs"), concept, destination],
      { cwd: root, ffmpeg: process.env.MEDIA_FFMPEG, timeout: 150_000, maxBuffer: 128 * 1024 });
    return Response.json({ run }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    await rm(destination, { recursive: true, force: true }).catch(() => {});
    console.error("Editorial render failed", concept, error);
    return Response.json({ error: "Render failed. Check the dashboard terminal for details, then retry." }, { status: 500 });
  }
}

export async function GET(request: Request) {
  if (!enabled(request)) return new Response(null, { status: 404 });
  const query = new URL(request.url).searchParams;
  const asset = query.get("asset");
  if (!asset) return Response.json({ available: true });
  if (!assetNames.test(asset)) return new Response(null, { status: 404 });
  const run = query.get("run");
  if (run && !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(run)) {
    return new Response(null, { status: 404 });
  }
  const path = join(run ? join(outputs, run) : join(outputs, "masters"), asset);
  const info = await stat(path).catch(() => null);
  if (!info?.isFile()) return new Response(null, { status: 404 });
  const headers = new Headers({
    "Content-Type": types[asset.split(".").at(-1)!],
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff"
  });
  if (query.has("download")) headers.set("Content-Disposition", `attachment; filename="${asset}"`);
  const requestedRange = request.headers.get("range");
  const range = requestedRange?.match(/^bytes=(\d*)-(\d*)$/);
  if (!range || !range[1] && !range[2]) {
    headers.set("Content-Length", String(info.size));
    return new Response(Readable.toWeb(createReadStream(path)) as ReadableStream, { headers });
  }
  const start = range[1] ? Number(range[1]) : Math.max(0, info.size - Number(range[2]));
  const end = range[1] && range[2] ? Math.min(info.size - 1, Number(range[2])) : info.size - 1;
  if (start > end) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${info.size}` } });
  headers.set("Content-Range", `bytes ${start}-${end}/${info.size}`);
  headers.set("Content-Length", String(end - start + 1));
  return new Response(Readable.toWeb(createReadStream(path, { start, end })) as ReadableStream, { status: 206, headers });
}
