import assert from "node:assert/strict";
import test from "node:test";
import { runProductionTool } from "../production/subprocess.mjs";

test("renderer subprocesses receive an allowlisted environment", async () => {
  const name = "MEDIA_ENGINE_TEST_PRIVATE_TOKEN";
  process.env[name] = "test-sentinel";
  try {
    const { stdout } = await runProductionTool(process.execPath, [
      "-e", "console.log(JSON.stringify({ secret: process.env.MEDIA_ENGINE_TEST_PRIVATE_TOKEN, telemetry: process.env.HYPERFRAMES_NO_TELEMETRY, ffmpeg: process.env.HYPERFRAMES_FFMPEG_PATH }))"
    ], { ffmpeg: "fixture-ffmpeg" });
    assert.deepEqual(JSON.parse(stdout), { telemetry: "1", ffmpeg: "fixture-ffmpeg" });
  } finally {
    delete process.env[name];
  }
});
