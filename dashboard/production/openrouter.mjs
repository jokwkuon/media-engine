// OpenRouter client with hard spend rules. Shared by the Next.js routes (via src/lib/ollama.ts) and scripts.
// The key is read from OPENROUTER_API_KEY or OPENROUTER_ENV_FILE (default ~/media-engine-private/secrets/openrouter.env)
// at call time and is never logged, returned or put in an error message.
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

const API = (process.env.OPENROUTER_BASE_URL || "https://openrouter.ai/api/v1").replace(/\/+$/, "");
const PRIVATE = join(homedir(), "media-engine-private");
export const CAPS = Object.freeze({ video: 6, text: 1, vision: 1 });
export const RESERVE_USD = 2;
export const TOTAL_USD = 10;
export const PER_CALL_MAX_USD = 0.6;

export class SpendError extends Error {
  constructor(code, detail) { super(code + (detail ? ": " + detail : "")); this.code = code; }
}

export const ledgerPath = () => process.env.OPENROUTER_LEDGER || join(PRIVATE, "ledger", "openrouter.jsonl");
export const isDryRun = () => process.env.OPENROUTER_DRY_RUN === "1";

function apiKey() {
  if (process.env.OPENROUTER_API_KEY) return process.env.OPENROUTER_API_KEY.trim();
  const file = process.env.OPENROUTER_ENV_FILE || join(PRIVATE, "secrets", "openrouter.env");
  if (!existsSync(file)) throw new SpendError("NO_KEY", "OpenRouter key file is missing");
  const line = readFileSync(file, "utf8").split("\n").find(l => /^\s*OPENROUTER_API_KEY\s*=/.test(l));
  const key = line?.split("=").slice(1).join("=").trim().replace(/^["']|["']$/g, "");
  if (!key) throw new SpendError("NO_KEY", "OPENROUTER_API_KEY is not set in the key file");
  return key;
}
const headers = () => ({ Authorization: "Bearer " + apiKey(), "Content-Type": "application/json",
  "X-Title": "Media Engine" });

// ---- ledger ----
export function readLedger() {
  if (!existsSync(ledgerPath())) return [];
  return readFileSync(ledgerPath(), "utf8").split("\n").filter(Boolean).flatMap(l => { try { return [JSON.parse(l)]; } catch { return []; } });
}
export function record(entry) {
  mkdirSync(dirname(ledgerPath()), { recursive: true, mode: 0o700 });
  const row = { at: new Date().toISOString(), ...entry };
  appendFileSync(ledgerPath(), JSON.stringify(row) + "\n", { mode: 0o600 });
  return row;
}
export const spent = (category, rows = readLedger()) =>
  +rows.filter(r => !category || r.category === category).reduce((s, r) => s + (Number(r.cost) || 0), 0).toFixed(6);
export const jobCost = job => +readLedger().filter(r => r.job === job).reduce((s, r) => s + (Number(r.cost) || 0), 0).toFixed(6);

/** Refuse a call before it is made: per-call ceiling, category cap, total minus locked reserve, key limit. */
export async function preflight({ category, estimate, checkKey = true }) {
  if (!CAPS[category]) throw new SpendError("UNKNOWN_CATEGORY", category);
  if (!(estimate >= 0)) throw new SpendError("NO_ESTIMATE");
  if (estimate > PER_CALL_MAX_USD) throw new SpendError("CALL_OVER_LIMIT", `estimate $${estimate.toFixed(3)} > $${PER_CALL_MAX_USD}`);
  const rows = readLedger();
  if (spent(category, rows) + estimate > CAPS[category]) throw new SpendError("CATEGORY_CAP", `${category} cap $${CAPS[category]}`);
  if (spent(null, rows) + estimate > TOTAL_USD - RESERVE_USD) throw new SpendError("BUDGET_CAP", `reserve $${RESERVE_USD} is locked`);
  if (checkKey && !isDryRun()) {
    const k = await keyStatus();
    if (k.limit_remaining != null && k.limit_remaining < estimate) throw new SpendError("KEY_LIMIT", "key limit_remaining below estimate");
  }
  return { ok: true, estimate };
}

export async function keyStatus() {
  const r = await fetch(API + "/key", { headers: headers(), signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new SpendError("KEY_STATUS", "HTTP " + r.status);
  const { data } = await r.json();
  return { limit: data.limit ?? null, limit_remaining: data.limit_remaining ?? null, usage: data.usage ?? null };
}

// ---- model selection (public endpoint, no key) ----
export async function listModels() {
  const r = await fetch(API + "/models", { signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new SpendError("MODELS", "HTTP " + r.status);
  return (await r.json()).data;
}
/** Cheapest paid model with structured outputs (and image input for vision) under a $/M output-token ceiling. */
export function pickModel(models, kind, ceilingPerM) {
  const ok = models.filter(m => {
    const sp = m.supported_parameters || [], mods = m.architecture?.input_modalities || [];
    const pin = +m.pricing?.prompt * 1e6, pout = +m.pricing?.completion * 1e6;
    return sp.includes("structured_outputs") && (kind !== "vision" || mods.includes("image")) && pin > 0 && pout > 0
      && pout <= ceilingPerM && !/:(free|batch)$/.test(m.id) && !/^(stealth|openrouter)\/|^~/.test(m.id);
  }).map(m => ({ id: m.id, inPerM: +m.pricing.prompt * 1e6, outPerM: +m.pricing.completion * 1e6,
    image: +(m.pricing.image || 0) }))
    .sort((a, b) => (3000 * a.inPerM + 1200 * a.outPerM) - (3000 * b.inPerM + 1200 * b.outPerM));
  return ok[0] || null;
}
const pinned = kind => process.env[`OPENROUTER_${kind.toUpperCase()}_MODEL`];

// ---- chat (text + vision) ----
export function estimateChat(model, { system, user, images = 0, maxTokens }) {
  const inTok = Math.ceil((Buffer.byteLength(system) + Buffer.byteLength(user)) / 3.5) + images * 1600;
  return +((inTok * model.inPerM + maxTokens * model.outPerM) / 1e6 + images * model.image).toFixed(6) * 1.2;
}

/** One chat call. images: data URLs. Returns the text answer. Records usage.cost to the ledger. */
export async function chat({ category, model, system, user, images = [], schema, maxTokens, signal, job = null, onEvent }) {
  const estimate = estimateChat(model, { system, user, images: images.length, maxTokens });
  await preflight({ category, estimate });
  if (isDryRun()) return { dryRun: true, estimate };
  const content = images.length ? [{ type: "text", text: user }, ...images.map(url => ({ type: "image_url", image_url: { url } }))] : user;
  const body = { model: model.id, temperature: 0.2, max_tokens: maxTokens, usage: { include: true },
    messages: [{ role: "system", content: system }, { role: "user", content }],
    ...(schema ? { response_format: { type: "json_schema", json_schema: { name: "answer", strict: true, schema } } } : {}) };
  const r = await fetch(API + "/chat/completions", { method: "POST", headers: headers(), body: JSON.stringify(body), signal });
  const data = await r.json().catch(() => ({}));
  const cost = Number(data.usage?.cost ?? 0);
  record({ category, model: model.id, job, cost, estimate, status: r.status,
    tokens: { in: data.usage?.prompt_tokens ?? null, out: data.usage?.completion_tokens ?? null } });
  if (onEvent) await onEvent({ operation: "openrouter_call", category, cost });
  if (!r.ok) throw new SpendError("CALL_FAILED", "HTTP " + r.status);
  const choice = data.choices?.[0];
  if (choice?.finish_reason === "length") throw new SpendError("TRUNCATED");
  return { text: (choice?.message?.content || "").trim(), cost, model: model.id };
}

export function resolveModel(kind, models) {
  const id = pinned(kind);
  const picked = id ? models.find(m => m.id === id) : null;
  if (id && !picked) throw new SpendError("MODEL_NOT_FOUND", id);
  return picked ? pickModel([picked], kind, Infinity) : null;
}

// ---- video (async: POST /videos, poll polling_url, download unsigned_urls) ----
export async function listVideoModels() {
  const r = await fetch(API + "/videos/models", { signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new SpendError("MODELS", "HTTP " + r.status);
  return (await r.json()).data;
}
const DIMS = { "480p": 480, "720p": 720, "768p": 768, "1080p": 1080 };
/** Reject a request the model can't serve (checked against GET /videos/models before submitting). */
export function validateVideo(m, { duration, resolution, aspect_ratio, firstFrame }) {
  const bad = [];
  if (!(m.supported_durations || []).includes(duration)) bad.push("duration " + duration);
  if (!(m.supported_resolutions || []).includes(resolution)) bad.push("resolution " + resolution);
  if (!(m.supported_aspect_ratios || []).includes(aspect_ratio)) bad.push("aspect " + aspect_ratio);
  if (firstFrame && !(m.supported_frame_images || []).includes("first_frame")) bad.push("first_frame");
  if (bad.length) throw new SpendError("VIDEO_UNSUPPORTED", `${m.id}: ${bad.join(", ")}`);
}
/** Price from pricing_skus: exact per-second price at the resolution, or video tokens (w*h*24fps*s/1024) +30% margin. */
export function estimateVideo(m, { duration, resolution, aspect_ratio }) {
  const s = m.pricing_skus || {};
  const perSec = s[`duration_seconds_${resolution}`] ?? s.duration_seconds_without_audio ?? s.duration_seconds;
  if (perSec != null) return +(Number(perSec) * duration).toFixed(4);            // exact list price
  const tokPrice = s.video_tokens_without_audio ?? s.video_tokens;
  if (tokPrice == null) throw new SpendError("NO_PRICE", m.id);
  const [a, b] = aspect_ratio.split(":").map(Number), short = DIMS[resolution] || 720;
  const w = a < b ? short : Math.round(short * a / b), h = a < b ? Math.round(short * b / a) : short;
  return +((w * h * 24 * duration / 1024) * Number(tokPrice) * 1.3).toFixed(4);
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

/** Submit, poll and download one clip. Returns { path, cost, estimate } or { dryRun, estimate }. */
export async function generateVideo({ model, prompt, firstFrame, duration, resolution, aspect_ratio, seed, out, job = null, tag = {} }) {
  validateVideo(model, { duration, resolution, aspect_ratio, firstFrame });
  const estimate = estimateVideo(model, { duration, resolution, aspect_ratio });
  await preflight({ category: "video", estimate });
  if (isDryRun()) return { dryRun: true, estimate };
  const body = { model: model.id, prompt, duration, resolution, aspect_ratio, generate_audio: false,
    ...(seed != null ? { seed } : {}),
    ...(firstFrame ? { frame_images: [{ type: "image_url", image_url: { url: firstFrame }, frame_type: "first_frame" }] } : {}) };
  const sub = await fetch(API + "/videos", { method: "POST", headers: headers(), body: JSON.stringify(body) });
  const job0 = await sub.json().catch(() => ({}));
  if (sub.status !== 202 && !sub.ok) {
    record({ category: "video", model: model.id, job, cost: 0, estimate, status: sub.status, ...tag });
    throw new SpendError("VIDEO_SUBMIT", "HTTP " + sub.status);
  }
  const poll = job0.polling_url || `${API}/videos/${job0.id}`;
  if (!poll.startsWith(new URL(API).origin)) throw new SpendError("VIDEO_ORIGIN", "unexpected polling origin");
  let st = job0;
  for (let i = 0; i < 80 && !["completed", "failed", "cancelled", "expired"].includes(st.status); i++) {
    await sleep(15000);
    st = await (await fetch(poll, { headers: headers() })).json();
  }
  const cost = Number(st.usage?.cost ?? 0);
  record({ category: "video", model: model.id, job, cost, estimate, status: st.status, video_id: job0.id, ...tag });
  if (st.status !== "completed") throw new SpendError("VIDEO_" + String(st.status || "timeout").toUpperCase());
  const url = st.unsigned_urls?.[0];
  if (!url || !url.startsWith(new URL(API).origin)) throw new SpendError("VIDEO_URL");
  let res = await fetch(url, { headers: headers(), redirect: "manual" });
  if (res.status >= 300 && res.status < 400) res = await fetch(res.headers.get("location"));  // no key off-origin
  if (!res.ok) throw new SpendError("VIDEO_DOWNLOAD", "HTTP " + res.status);
  mkdirSync(dirname(out), { recursive: true });
  const { writeFileSync } = await import("node:fs");
  writeFileSync(out, Buffer.from(await res.arrayBuffer()));
  return { path: out, cost, estimate };
}
