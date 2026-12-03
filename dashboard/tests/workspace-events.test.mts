import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { artifactDigest, readWorkspaceEvents, recordWorkspaceEvent } from "../production/workspace-events.mjs";

test("workspace history filters and paginates completed events without exposing staged files", async () => {
  const directory = await mkdtemp(join(tmpdir(), "media-workspace-events-"));
  try {
    const runId = randomUUID();
    await recordWorkspaceEvent(directory, runId, "rendering", "shot_started", { shot: 1 });
    await recordWorkspaceEvent(directory, runId, "rendering", "shot_failed", { shot: 1 }, "error");
    await recordWorkspaceEvent(directory, runId, "assembling", "export_failed", {}, "error");
    await writeFile(join(directory, "events", "0000000000000-" + randomUUID() + ".json.tmp"), "{");
    const first = await readWorkspaceEvents(directory, { limit: 1 });
    assert.equal(first.events.length, 1);
    assert.ok(first.nextCursor);
    const rest = await readWorkspaceEvents(directory, { cursor: first.nextCursor });
    assert.deepEqual([...first.events, ...rest.events].map(event => event.type).sort(),
      ["export_failed", "shot_failed", "shot_started"]);
    assert.ok(rest.events.every(event => event.runId === runId));
    assert.equal(rest.nextCursor, null);
    const errors = await readWorkspaceEvents(directory, { stage: "rendering", severity: "error" });
    assert.deepEqual(errors.events.map(event => event.type), ["shot_failed"]);
    const artifact = join(directory, "preview");
    await writeFile(artifact, "rendered");
    assert.equal(await artifactDigest(artifact), createHash("sha256").update("rendered").digest("hex"));
  } finally {
    await rm(directory, { recursive: true });
  }
});
