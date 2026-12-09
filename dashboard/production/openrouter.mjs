// OpenRouter client with hard spend rules. Shared by the Next.js routes (via src/lib/ollama.ts) and scripts.
// The key is read from OPENROUTER_API_KEY or OPENROUTER_ENV_FILE (default ~/media-engine-private/secrets/openrouter.env)
// at call time and is never logged, returned or put in an error message.
import { appendFileSync, existsSync, mkdirSync, readFileSync, openSync, closeSync, unlinkSync } from "node:fs";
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
const expectedOrigin = "https://openrouter.ai";
function trustedUrl(value) {
  let u; try { u = new URL(value); } catch { throw new SpendError("PROVIDER_ORIGIN"); }
  if (u.origin !== expectedOrigin || u.username || u.password || u.protocol !== "https:") throw new SpendError("PROVIDER_ORIGIN");
  return u.href;
}
const authFetch = (url, options = {}) => fetch(trustedUrl(url), { ...options, headers: headers(), redirect: "error" });
const headers = () => ({ Authorization: "Bearer " + apiKey(), "Content-Type": "application/json",
  "X-Title": "Media Engine" });

// ---- ledger ----
export function readLedger() {
  if (!existsSync(ledgerPath())) return [];
  return readFileSync(ledgerPath(), "utf8").split("\n").filter(Boolean).map(l => { try { return JSON.parse(l); } catch { throw new SpendError("LEDGER_CORRUPT"); } });
}
export function record(entry) {
  mkdirSync(dirname(ledgerPath()), { recursive: true, mode: 0o700 });
  const row = { at: new Date().toISOString(), ...entry };
  appendFileSync(ledgerPath(), JSON.stringify(row) + "\n", { mode: 0o600 });
  return row;
}
export const spent = (category, rows = readLedger()) =>
  +rows.filter(r => !category || r.category === category).reduce((s, r) => s + (Number(r.cost) || 0), 0).toFixed(6);
export const jobCost = job => {
 const rows=readLedger().filter(r=>r.job===job);
 if(rows.some(r=>typeof r.cost!=="number"||!Number.isFinite(r.cost)||r.cost<0))throw new SpendError("UNKNOWN_COST");
 return +rows.reduce((s,r)=>s+r.cost,0).toFixed(6);
};
// One in-flight paid call per shared local ledger, across processes. A crash leaves the
// lock intentionally: reconcile the provider charge before manually removing it.
async function withSpendLock(fn) {
 if(isDryRun())return fn();
 const path=ledgerPath()+".lock";
 mkdirSync(dirname(path),{recursive:true,mode:0o700});
 let fd;try{fd=openSync(path,"wx",0o600)}catch{throw new SpendError("LEDGER_BUSY","existing in-flight or unreconciled call")}
 try{return await fn()}finally{closeSync(fd);unlinkSync(path)}
}
const costOf = value => typeof value==="number"&&Number.isFinite(value)&&value>=0?value:null;


/** Refuse a call before it is made: per-call ceiling, category cap, total minus locked reserve, key limit. */
export async function preflight({ category, estimate, checkKey = true }) {
  if (!CAPS[category]) throw new SpendError("UNKNOWN_CATEGORY", category);
  if (!Number.isFinite(estimate) || estimate < 0) throw new SpendError("NO_ESTIMATE");
  if (estimate > PER_CALL_MAX_USD) throw new SpendError("CALL_OVER_LIMIT", `estimate $${estimate.toFixed(3)} > $${PER_CALL_MAX_USD}`);
  const rows = readLedger();
  if (rows.some(r=>costOf(r?.cost)===null)) throw new SpendError("UNKNOWN_COST","reconcile ledger before another paid call");
  if (spent(category, rows) + estimate > CAPS[category]) throw new SpendError("CATEGORY_CAP", `${category} cap $${CAPS[category]}`);
  if (spent(null, rows) + estimate > TOTAL_USD - RESERVE_USD) throw new SpendError("BUDGET_CAP", `reserve $${RESERVE_USD} is locked`);
  if (checkKey && !isDryRun()) {
    const k = await keyStatus();
    if (!Number.isFinite(k.limit) || !Number.isFinite(k.limit_remaining)) throw new SpendError("KEY_LIMIT_UNSET","enforce provider key limit first");
    if (k.limit_remaining < estimate) throw new SpendError("KEY_LIMIT", "key limit_remaining below estimate");
  }
  return { ok: true, estimate };
}

export async function keyStatus() {
  const r = await authFetch(API + "/key", { signal: AbortSignal.timeout(15000) });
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
 return withSpendLock(async () => {
  const estimate = estimateChat(model, { system, user, images: images.length, maxTokens });
  await preflight({ category, estimate });
  if (isDryRun()) return { dryRun: true, estimate };
  const content = images.length ? [{ type: "text", text: user }, ...images.map(url => ({ type: "image_url", image_url: { url } }))] : user;
  const body = { model: model.id, temperature: 0.2, max_tokens: maxTokens, usage: { include: true },
    messages: [{ role: "system", content: system }, { role: "user", content }],
    ...(schema ? { response_format: { type: "json_schema", json_schema: { name: "answer", strict: true, schema } } } : {}) };
  let r; try { r = await authFetch(API + "/chat/completions", { method: "POST", body: JSON.stringify(body), signal: signal || AbortSignal.timeout(120000) }); } catch { record({category,model:model.id,job,cost:null,estimate,status:"transport-unknown"}); throw new SpendError("CALL_TRANSPORT"); }
  const data = await r.json().catch(() => ({}));
  const cost = costOf(data.usage?.cost);
  record({ category, model: model.id, job, cost, estimate, status: r.status,
    tokens: { in: data.usage?.prompt_tokens ?? null, out: data.usage?.completion_tokens ?? null } });
  if (!r.ok) throw new SpendError("CALL_FAILED", "HTTP " + r.status);
  if (cost === null) throw new SpendError("UNKNOWN_COST");
  if (onEvent) await onEvent({ operation: "openrouter_call", category, cost });
  const choice = data.choices?.[0];
  if (choice?.finish_reason === "length") throw new SpendError("TRUNCATED");
  return { text: (choice?.message?.content || "").trim(), cost, model: model.id };
 });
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
 return withSpendLock(async () => {
  validateVideo(model, { duration, resolution, aspect_ratio, firstFrame });
  const estimate = estimateVideo(model, { duration, resolution, aspect_ratio });
  await preflight({ category: "video", estimate });
  if (isDryRun()) return { dryRun: true, estimate };
  const body = { model: model.id, prompt, duration, resolution, aspect_ratio, generate_audio: false,
    ...(seed != null ? { seed } : {}),
    ...(firstFrame ? { frame_images: [{ type: "image_url", image_url: { url: firstFrame }, frame_type: "first_frame" }] } : {}) };
  let sub; try { sub = await authFetch(API + "/videos", { method:"POST",body:JSON.stringify(body),signal:AbortSignal.timeout(60000) }); } catch { record({category:"video",model:model.id,job,cost:null,estimate,status:"submit-unknown"}); throw new SpendError("VIDEO_TRANSPORT"); }
  const job0 = await sub.json().catch(() => ({}));
  if (sub.status !== 202 && !sub.ok) {
    record({ category: "video", model: model.id, job, cost: null, estimate, status: sub.status, ...tag });
    throw new SpendError("VIDEO_SUBMIT", "HTTP " + sub.status);
  }
  const poll = job0.polling_url || `${API}/videos/${job0.id}`;
  let st = job0;
  try { trustedUrl(poll);
    for (let i = 0; i < 80 && !["completed", "failed", "cancelled", "expired"].includes(st.status); i++) {
      await sleep(15000);
      const p=await authFetch(poll,{signal:AbortSignal.timeout(30000)}); if(!p.ok)throw new SpendError("VIDEO_POLL"); st=await p.json();
    }
  } catch { record({category:"video",model:model.id,job,cost:null,estimate,status:"poll-unknown",video_id:job0.id}); throw new SpendError("VIDEO_POLL"); }
  const cost = ["completed","failed","cancelled","expired"].includes(st.status)?costOf(st.usage?.cost):null;
  record({ category: "video", model: model.id, job, cost, estimate, status: st.status, video_id: job0.id, ...tag });
  if (cost === null) throw new SpendError("UNKNOWN_COST");
  if (st.status !== "completed") throw new SpendError("VIDEO_" + String(st.status || "timeout").toUpperCase());
  const url = st.unsigned_urls?.[0];
  if (!url) throw new SpendError("VIDEO_URL");
  // Never follow unreviewed CDN redirects (even without the key); require an explicit future adapter.
  const res = await authFetch(url, { signal: AbortSignal.timeout(60000) });
  if (!res.ok) throw new SpendError("VIDEO_DOWNLOAD", "HTTP " + res.status);
  mkdirSync(dirname(out), { recursive: true });
  const { writeFileSync } = await import("node:fs");
  writeFileSync(out, Buffer.from(await res.arrayBuffer()));
  return { path: out, cost, estimate };
 });
}
