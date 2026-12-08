// Resolve product assets from the private product library written by product-intelligence/ingest.py.
//
// Every renderer and route that needs product media goes through resolveProductAsset(): it is the execution
// boundary where authorization is checked, not a label copied into a render manifest.
//
//   vault/products/<product>/library.json   records keyed by asset_id (never by filename)
//   vault/products/<product>/approvals.json owner decisions, each bound to the sha256 it was made for (optional)
//   vault/blobs/sha256/<aa>/<sha256><ext>    bytes
//
// Rules (same as ads/fitwithjim/scripts/asset-approval.mjs, which this module calls):
// - every approval source must say "approved" for production; one review_required keeps the asset test-only
// - distribution additionally needs an owner decision that lists "distribution" and the run must ask for it
// - an owner decision made for different bytes does not apply (a changed file invalidates it)
// - withdrawn or restricted assets cannot be selected for any use
// - personal_data_visible originals cannot be selected at all; only a reviewed derived crop can stand in for them
// - the blob is re-hashed on every resolve; a mismatch is an error, never a silent fallback
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { readFile, realpath, stat } from "node:fs/promises";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { bundleApprovals, ownerAssetUses } from "../ads/fitwithjim/scripts/asset-approval.mjs";

export const USES = ["test", "production", "distribution"];
const ID = /^[a-z0-9][a-z0-9_-]*$/;

export class ProductAssetError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

export function brandKey(name) {
  return String(name ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function vaultRoot(explicit) {
  const root = explicit ?? process.env.MEDIA_ENGINE_PRODUCT_VAULT;
  if (!root) throw new ProductAssetError("NO_VAULT", "No product vault is configured (MEDIA_ENGINE_PRODUCT_VAULT).");
  return resolve(root);
}

async function readJson(path, fallback) {
  try { return JSON.parse(await readFile(path, "utf8")); }
  catch (error) { if (error.code === "ENOENT" && fallback !== undefined) return fallback; throw error; }
}

async function contained(root, rel) {
  const path = await realpath(resolve(root, rel));
  const child = relative(await realpath(root), path);
  if (!child || child.startsWith(".." + sep) || child === ".." || isAbsolute(child)) {
    throw new ProductAssetError("PATH_OUTSIDE_VAULT", "Asset path is outside the product vault.");
  }
  return path;
}

const digestCache = new Map();
export async function fileSha256(path) {
  const info = await stat(path);
  const key = `${path}:${info.size}:${info.mtimeMs}:${info.ino}`;
  if (digestCache.has(key)) return digestCache.get(key);
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  const digest = hash.digest("hex");
  digestCache.set(key, digest);
  return digest;
}

/**
 * Load one product's library, enforcing owner and brand scope before anything is returned.
 * @param {{ vault?: string, productId: string, owner: string, brand: string }} input
 */
export async function loadProductLibrary({ vault, productId, owner, brand }) {
  if (!ID.test(productId ?? "")) throw new ProductAssetError("INVALID_PRODUCT", "Invalid product ID.");
  const root = vaultRoot(vault);
  let library;
  try { library = await readJson(join(root, "products", productId, "library.json")); }
  catch (error) {
    if (error.code === "ENOENT") throw new ProductAssetError("UNKNOWN_PRODUCT", `No product library for ${productId}.`);
    throw error;
  }
  if (!owner || library.owner !== owner) throw new ProductAssetError("FORBIDDEN_OWNER", "This product library belongs to another owner.");
  if (brandKey(brand) !== brandKey(library.brand)) throw new ProductAssetError("FORBIDDEN_BRAND", "This product belongs to another brand.");
  const approvals = await readJson(join(root, "products", productId, "approvals.json"), {});
  return { root, library, approvals };
}

/**
 * Find the product library a brand owns, if any. Returns null when the brand has none (not an error).
 * @param {{ vault?: string, owner: string, brand: string }} input
 */
export async function findBrandProduct({ vault, owner, brand }) {
  let root;
  try { root = vaultRoot(vault); } catch { return null; }
  const { readdir } = await import("node:fs/promises");
  let products = [];
  try { products = await readdir(join(root, "products")); } catch { return null; }
  for (const productId of products.sort()) {
    try { return await loadProductLibrary({ vault: root, productId, owner, brand }); }
    catch (error) { if (!(error instanceof ProductAssetError)) throw error; }
  }
  return null;
}

/** What uses one record allows right now, with reasons. Pure: no file access. */
export function assetUses(record, approvals = {}, { distribution = false } = {}) {
  const reasons = [];
  if (["withdrawn", "restricted", "revoked", "rejected"].includes(record.status ?? "active")) {
    return { permittedUses: [], approval: record.status, reasons: [`${record.asset_id} is ${record.status}`] };
  }
  if (record.privacy === "personal_data_visible") {
    return { permittedUses: [], approval: "blocked", reasons: [`${record.asset_id} shows personal data; use a reviewed derived crop`] };
  }
  const decision = approvals[record.asset_id];
  const selection = decision && decision.sha256 === record.sha256 ? { approval: decision.approval } : undefined;
  if (decision && decision.sha256 !== record.sha256) reasons.push(`owner decision for ${record.asset_id} was made for different bytes`);
  // The library approval (copied from the capture bundle) is one source; a derived asset also carries its source's.
  const bundle = bundleApprovals({ assets: [{ id: record.asset_id, sha256: record.sha256, approval: record.approval }] });
  const result = ownerAssetUses({ id: record.asset_id, sha256: record.sha256, selection, bundle,
    distribution: distribution && Boolean(decision?.uses?.includes("distribution")) && Boolean(selection) });
  if (record.privacy !== "reviewed" && result.permittedUses.includes("production")) {
    return { permittedUses: ["test"], approval: "review_required", reasons: [...reasons, ...result.reasons.map(r => r.replace(/^selections\.json marks/, "owner decision marks")), `${record.asset_id} privacy is ${record.privacy}`] };
  }
  const named = result.reasons.map(r => r.replace(/^selections\.json marks/, "owner decision marks"));
  return { ...result, reasons: [...reasons, ...named] };
}

/**
 * Resolve one asset for one use. Throws ProductAssetError with a specific code on any failure.
 * @param {{ vault?: string, productId: string, owner: string, brand: string, assetId: string, use: string,
 *   expectSha256?: string, distribution?: boolean }} input
 * @returns {Promise<{ path: string, record: object, sha256: string, uses: object }>}
 */
export async function resolveProductAsset({ vault, productId, owner, brand, assetId, use, expectSha256, distribution = false }) {
  if (!USES.includes(use)) throw new ProductAssetError("INVALID_USE", `Use must be one of ${USES.join(", ")}.`);
  const { root, library, approvals } = await loadProductLibrary({ vault, productId, owner, brand });
  if (!Object.hasOwn(library.assets, assetId ?? "")) {
    throw new ProductAssetError("UNKNOWN_ASSET", `Asset ${assetId} is not in the ${productId} library.`);
  }
  const record = library.assets[assetId];
  if (expectSha256 && expectSha256 !== record.sha256) {
    throw new ProductAssetError("VERSION_MISMATCH", `Asset ${assetId} is now ${record.sha256.slice(0, 12)}, not the requested ${expectSha256.slice(0, 12)}.`);
  }
  const uses = assetUses(record, approvals, { distribution: distribution || use === "distribution" });
  if (!uses.permittedUses.includes(use)) {
    throw new ProductAssetError("NOT_AUTHORIZED", `Asset ${assetId} is unavailable for ${use}: ${uses.reasons.join("; ") || "not approved"}`);
  }
  let path;
  try { path = await contained(root, record.blob); }
  catch (error) {
    if (error instanceof ProductAssetError) throw error;
    throw new ProductAssetError("MISSING_FILE", `Asset ${assetId} has no file in the vault (${record.blob}).`);
  }
  const sha256 = await fileSha256(path);
  if (sha256 !== record.sha256) {
    throw new ProductAssetError("HASH_MISMATCH", `Asset ${assetId} bytes changed (${sha256.slice(0, 12)} != ${record.sha256.slice(0, 12)}); its authorization no longer applies.`);
  }
  return { path, record, sha256, uses };
}

/**
 * Compact product knowledge for the planner: verified features, evidence, limits and candidate assets.
 * @param {{ vault?: string, owner: string, brand: string, query?: string, limit?: number }} input
 */
export async function productKnowledge({ vault, owner, brand, query = "", limit = 8 }) {
  const found = await findBrandProduct({ vault, owner, brand });
  if (!found) return null;
  const { root, library, approvals } = found;
  const profile = await readJson(join(root, "products", library.product_id, "knowledge", "profile.json"), null);
  const interactions = await readJson(join(root, "products", library.product_id, "knowledge", "interactions.json"), { interactions: [], never_claim: [] });
  const words = new Set((String(query).toLowerCase().match(/[a-z0-9]{4,}/g) ?? []).map(stem));
  const score = text => [...new Set((String(text).toLowerCase().match(/[a-z0-9]{4,}/g) ?? []).map(stem))].filter(w => words.has(w)).length;
  const features = Object.values(library.features).map(f => {
    const ix = interactions.interactions.filter(i => i.feature_id === f.feature_id);
    const claims = [...ix.filter(i => i.claim).map(i => ({ text: i.claim, status: i.claim_status, interaction: i.id })),
      ...(profile?.claims ?? []).filter(c => c.feature_id === f.feature_id).map(c => ({ text: c.text, status: c.status, interaction: c.interaction }))];
    return {
      featureId: f.feature_id, name: f.name, status: f.status, marketingApproval: f.marketing_approval ?? "pending",
      claims, evidenceAssetIds: f.evidence.slice(0, 4), interactions: ix.map(i => i.id),
      relevance: score([f.name, ...claims.map(c => c.text), ...ix.map(i => `${i.user_action} ${i.app_response}`)].join(" ")),
    };
  }).sort((a, b) => b.relevance - a.relevance || a.featureId.localeCompare(b.featureId));
  const relevant = new Set(features.filter(f => f.relevance > 0 && f.status === "verified").slice(0, 6).map(f => f.featureId));
  const verified = new Set(features.filter(f => f.status === "verified").map(f => f.featureId));
  const notProof = new Set((profile?.assets_not_for_proof ?? []).map(a => a.asset_id));
  const assets = Object.values(library.assets)
    .filter(a => verified.has(a.feature_id) && !notProof.has(a.asset_id))
    .filter(a => relevant.size === 0 || relevant.has(a.feature_id))
    .filter(a => ["video", "screenshot", "image"].includes(a.kind))
    .map(a => ({ assetId: a.asset_id, featureId: a.feature_id, kind: a.kind, class: a.class, origin: a.origin,
      sha256: a.sha256, syntheticData: a.synthetic_data, permittedUses: assetUses(a, approvals).permittedUses,
      relevance: score(`${a.asset_id} ${a.note ?? ""}`) + (a.kind === "video" ? 1 : 0) }))
    .filter(a => a.permittedUses.length)
    .sort((a, b) => b.relevance - a.relevance || a.assetId.localeCompare(b.assetId))
    .filter((a, _, all) => all.filter(b => b.featureId === a.featureId).indexOf(a) < 2)   // at most 2 per feature
    .slice(0, limit);
  return {
    productId: library.product_id, brand: library.brand,
    appVersions: [...new Set(Object.values(library.captures).map(c => c.app_version))],
    features, assets, neverClaim: interactions.never_claim ?? [], recordedText: recordedText(interactions),
    profile: profile ? {
      purpose: profile.purpose, audience: profile.audience_hypotheses, campaign: profile.campaign,
      feedback: profile.previous_feedback, brandIdentity: profile.brand_identity } : null,
  };
}

// Exact product text the recordings show or speak (quoted in the interaction records). The only text an ad may quote.
export function recordedText(interactions) {
  const quotes = new Set();
  for (const i of interactions?.interactions ?? []) {
    for (const field of [i.app_response, i.initial_state, i.final_state]) {
      for (const m of String(field ?? "").matchAll(/'([^']{6,200})'/g)) quotes.add(m[1].trim());
    }
  }
  return [...quotes];
}

const norm = text => String(text).toLowerCase().normalize("NFKC").replace(/[^a-z0-9]+/g, " ").trim();
/** Quoted passages (6+ chars) in proposal text that the recordings do not contain. */
export function unrecordedQuotes(text, recorded) {
  const known = recorded.map(norm);
  const quoted = [...String(text).matchAll(/["'\u201c\u2018]([^"'\u201d\u2019]{6,200})["'\u201d\u2019]/g)].map(m => m[1]);
  return quoted.filter(q => { const n = norm(q); return n.length >= 6 && !known.some(k => k.includes(n)); });
}

// Light suffix stemming so "drag" matches "drags" and "logged" matches "logging" (no dictionary, no model).
const stem = w => w.length > 5 ? w.replace(/(ing|ed|es|s)$/, "") : w.replace(/s$/, "");

/**
 * Check a model's product references against retrieved knowledge. Returns a list of problems (empty = valid).
 * @param {{ featureIds?: string[], assetIds?: string[] } | undefined} refs
 * @param {{ features: Array<{ featureId: string, status: string }>, assets: Array<{ assetId: string, featureId: string }> } | null} knowledge
 */
export function checkProductReferences(refs, knowledge) {
  const problems = [];
  if (!knowledge) return refs && (refs.featureIds?.length || refs.assetIds?.length) ? ["No product knowledge is available for this brand."] : [];
  const features = new Map(knowledge.features.map(f => [f.featureId, f]));
  const assets = new Map(knowledge.assets.map(a => [a.assetId, a]));
  for (const id of refs?.featureIds ?? []) {
    const f = features.get(id);
    if (!f) problems.push(`Unknown feature ${id}`);
    else if (!["verified"].includes(f.status)) problems.push(`Feature ${id} is ${f.status}, not verified`);
  }
  for (const id of refs?.assetIds ?? []) {
    const a = assets.get(id);
    if (!a) problems.push(`Asset ${id} was not retrieved for this brand`);
    else if (refs.featureIds?.length && !refs.featureIds.includes(a.featureId)) problems.push(`Asset ${id} belongs to ${a.featureId}`);
  }
  return problems;
}

/**
 * The renderer boundary. CLI renderers (faceless, v3, product-panel) call this for every footage or still they read.
 * It resolves the pinned asset version from the private vault (never a USB or inbox path) for one explicit use.
 * Owner scope comes from MEDIA_ENGINE_PRODUCT_OWNER (the operator running the local renderer).
 */
/** @param {{ assetId: string, sha256?: string, use?: string, brand?: string, productId: string, vault?: string, owner?: string }} input */
export async function authorizeRenderAsset({ assetId, sha256, use = "test", brand, productId, vault, owner }) {
  const who = owner ?? process.env.MEDIA_ENGINE_PRODUCT_OWNER;
  if (!who) throw new ProductAssetError("NO_OWNER", "Set MEDIA_ENGINE_PRODUCT_OWNER to the owner whose product vault this render uses.");
  const resolved = await resolveProductAsset({ vault, productId, owner: who, brand: brand ?? productId, assetId, use, expectSha256: sha256 });
  return { path: resolved.path, asset_id: assetId, sha256: resolved.sha256, approval: resolved.record.approval,
    privacy: resolved.record.privacy, use, permittedUses: resolved.uses.permittedUses };
}

/** CLI helper: read --use from argv (default test); refuse anything else silently upgrading. */
export function usageFromArgs(argv, fallback = "test") {
  const i = argv.indexOf("--use");
  const use = i >= 0 ? argv[i + 1] : fallback;
  if (!USES.includes(use)) throw new ProductAssetError("INVALID_USE", `--use must be one of ${USES.join(", ")}`);
  return use;
}
