import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from "node:crypto";

export const stateDigest = (state: string) => createHash("sha256").update(state).digest("hex");

export function validState(state: string, cookie: string) {
  return /^[A-Za-z0-9_-]{43}$/.test(state) &&
    timingSafeEqual(Buffer.from(stateDigest(state)), Buffer.from(stateDigest(cookie)));
}

export function encryptionKey(encoded = process.env.TIKTOK_TOKEN_ENCRYPTION_KEY ?? "") {
  const key = Buffer.from(encoded, "base64");
  if (key.length !== 32 || key.toString("base64") !== encoded) {
    throw new Error("Configure TIKTOK_TOKEN_ENCRYPTION_KEY as a base64-encoded 32-byte key.");
  }
  return key;
}

export function seal(value: string, context: string, key = encryptionKey()) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv).setAAD(Buffer.from(context));
  const data = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), data.toString("base64url")].join(".");
}

export function unseal(value: string, context: string, key = encryptionKey()) {
  const [version, iv, tag, data, extra] = value.split(".");
  if (version !== "v1" || !iv || !tag || !data || extra !== undefined) throw new Error("Invalid credential envelope.");
  const cipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"), { authTagLength: 16 });
  cipher.setAAD(Buffer.from(context));
  cipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([cipher.update(Buffer.from(data, "base64url")), cipher.final()]).toString("utf8");
}
