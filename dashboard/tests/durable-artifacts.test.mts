import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { Readable } from "node:stream";
import test from "node:test";
import { storeProductionArtifact } from "../production/durable-artifacts.mjs";

const path = new URL("../production/durable-artifacts.mjs", import.meta.url);
const lease = { job: "job", worker: "worker", fence: 3 };
const artifact = { id: "artifact", path, kind: "source", mime: "text/javascript" };

function storageFixture({ corrupt = false, expired = false } = {}) {
  const calls: string[] = [];
  let bytes = Buffer.alloc(0);
  const db = {
    async rpc(name: string, params: Record<string, unknown>) {
      calls.push(name);
      assert.equal(params.fence, lease.fence);
      if (name === "reserve_production_artifact") return { data: { object_path: "private/fixture" } };
      if (expired) return { error: { code: "55000" } };
      assert.equal(params.checksum, createHash("sha256").update(bytes).digest("hex"));
      assert.equal(params.bytes, bytes.length);
      return { data: { verified_at: "fixture" } };
    },
    storage: {
      from(bucket: string) {
        assert.equal(bucket, "media-engine-production");
        return {
          async upload(object: string, stream: AsyncIterable<Buffer>, options: { upsert: boolean }) {
            calls.push("upload");
            assert.equal(options.upsert, false);
            assert.equal(object, "private/fixture");
            const chunks: Buffer[] = [];
            for await (const chunk of stream) chunks.push(chunk);
            bytes = Buffer.concat(chunks);
            return { error: { message: "Simulate a lost upload response" } };
          },
          download() {
            calls.push("download");
            return { asStream: async () => ({ data: Readable.from([corrupt ? Buffer.from("altered") : bytes]) }) };
          },
        };
      },
    },
  };
  return { db, calls };
}

test("artifact storage reconciles an ambiguous upload by verifying downloaded bytes", async () => {
  const { db, calls } = storageFixture();
  assert.deepEqual(await storeProductionArtifact(db, lease, artifact), { verified_at: "fixture" });
  assert.deepEqual(calls, ["reserve_production_artifact", "upload", "download", "verify_production_artifact"]);
});

test("artifact storage refuses corrupt bytes and a lost finalization lease", async () => {
  const corrupt = storageFixture({ corrupt: true });
  await assert.rejects(storeProductionArtifact(corrupt.db, lease, artifact), { code: "ARTIFACT_INTEGRITY_MISMATCH" });
  assert.equal(corrupt.calls.includes("verify_production_artifact"), false);
  const expired = storageFixture({ expired: true });
  await assert.rejects(storeProductionArtifact(expired.db, lease, artifact), { code: "LEASE_LOST" });
});
