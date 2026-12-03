import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";

const bucket = "media-engine-production";

async function fingerprint(stream) {
  const hash = createHash("sha256");
  let bytes = 0;
  for await (const chunk of stream) {
    hash.update(chunk);
    bytes += chunk.byteLength;
  }
  return { checksum: hash.digest("hex"), bytes };
}

function storageError(code) {
  return Object.assign(new Error(code), { code });
}

export async function storeProductionArtifact(db, lease, artifact) {
  const { id, path, kind, mime, dependencies = [], provenance = {} } = artifact;
  const key = { job: lease.job, worker: lease.worker, fence: lease.fence, artifact: id };
  const local = await fingerprint(createReadStream(path));
  const reserved = await db.rpc("reserve_production_artifact", {
    ...key, kind, ...local, mime, dependencies, source: provenance,
  });
  if (reserved.error || !reserved.data?.object_path) {
    throw storageError(reserved.error?.code === "55000" ? "LEASE_LOST" : "ARTIFACT_RESERVATION_FAILED");
  }
  const remote = db.storage.from(bucket);
  const object = reserved.data.object_path;
  if (!reserved.data.verified_at) {
    const input = createReadStream(path);
    try {
      // A lost upload response can leave a complete object. Read it back below
      // even if upload reports an error. The reservation always uses upsert=false.
      await remote.upload(object, input, {
        upsert: false, contentType: mime, duplex: "half",
        headers: { "Content-Length": String(local.bytes) },
      });
    } finally {
      input.destroy();
    }
  }
  const downloaded = await remote.download(object).asStream();
  if (downloaded.error || !downloaded.data) throw storageError("ARTIFACT_STORAGE_READ_FAILED");
  const stored = await fingerprint(downloaded.data);
  if (stored.checksum !== local.checksum || stored.bytes !== local.bytes) {
    throw storageError("ARTIFACT_INTEGRITY_MISMATCH");
  }
  const verified = await db.rpc("verify_production_artifact", { ...key, ...stored });
  if (verified.error || !verified.data?.verified_at) {
    throw storageError(verified.error?.code === "55000" ? "LEASE_LOST" : "ARTIFACT_FINALIZATION_FAILED");
  }
  return verified.data;
}
