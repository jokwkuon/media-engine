import { createHash, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, readdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";

const eventFile = /^\d{13}-[a-f0-9-]{36}\.json$/;

export async function artifactDigest(path) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest("hex");
}

// Callers must supply only structured operational data. Never pass subprocess
// errors, raw manifests, credentials, process environment or local file paths.
export async function recordWorkspaceEvent(directory, runId, stage, type, details = {}, severity = "info") {
  const timestamp = new Date();
  const id = String(timestamp.getTime()).padStart(13, "0") + "-" + randomUUID() + ".json";
  const events = join(directory, "events");
  await mkdir(events, { recursive: true, mode: 0o700 });
  const temporary = join(events, id + ".tmp");
  await writeFile(temporary, JSON.stringify({ id, timestamp: timestamp.toISOString(), runId, stage, type, severity, details }), {
    mode: 0o600, flag: "wx"
  });
  await rename(temporary, join(events, id));
}

export async function readWorkspaceEvents(directory, { cursor = "", stage, severity, limit = 50 } = {}) {
  const root = join(directory, "events");
  const files = await readdir(root).catch(error => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  const events = [];
  for (const file of files.filter(file => eventFile.test(file) && file > cursor).sort()) {
    const event = JSON.parse(await readFile(join(root, file), "utf8"));
    if ((stage && event.stage !== stage) || (severity && event.severity !== severity)) continue;
    if (events.length === limit) return { events, nextCursor: events.at(-1).id };
    events.push(event);
  }
  return { events, nextCursor: null };
}
