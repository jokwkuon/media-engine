// Two-way sync between Media Engine and an Obsidian vault.
// Pure helpers: parsing Inbox notes and rendering managed notes. File and
// database access live in scripts/obsidian-sync.mts.
import { createHash } from "node:crypto";

export const MANAGED_ROOT = "Media Engine";
export const INBOX_ROOT = "Inbox";
export const BLOCK_START = "<!-- media-engine:start -->";
export const BLOCK_END = "<!-- media-engine:end -->";
const IGNORED_INBOX = new Set(["Inbox/Capture here.md"]);
type Format = "carousel" | "short_video" | "image" | "article";
type Value = string | string[];
export type Frontmatter = Record<string, Value>;

export function sha256(text: string) {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

function unquote(value: string) {
  const v = value.trim();
  if (v.startsWith('"') && v.endsWith('"') && v.length >= 2) {
    try { return JSON.parse(v) as string; } catch { return v.slice(1, -1); }
  }
  if (v.startsWith("'") && v.endsWith("'") && v.length >= 2) return v.slice(1, -1).replaceAll("''", "'");
  return v;
}

/** Splits a note into a small YAML subset (scalars and lists) and its body. */
export function parseNote(raw: string): { frontmatter: Frontmatter; body: string } {
  const text = raw.replace(/^﻿/, "").replaceAll("\r\n", "\n");
  const match = /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(text);
  if (!match) return { frontmatter: {}, body: text };
  const frontmatter: Frontmatter = {};
  let listKey: string | null = null;
  for (const line of match[1].split("\n")) {
    const item = /^\s*-\s+(.*)$/.exec(line);
    if (item && listKey) {
      const current = frontmatter[listKey];
      frontmatter[listKey] = [...(Array.isArray(current) ? current : []), unquote(item[1])];
      continue;
    }
    const pair = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line);
    if (!pair) { listKey = null; continue; }
    const [, key, value] = pair;
    if (value === "") { frontmatter[key] = []; listKey = key; continue; }
    listKey = null;
    frontmatter[key] = value.startsWith("[") && value.endsWith("]") && !value.startsWith("[[")
      ? value.slice(1, -1).split(",").map(unquote).filter(Boolean)
      : unquote(value);
  }
  return { frontmatter, body: text.slice(match[0].length) };
}

export function serializeFrontmatter(frontmatter: Frontmatter) {
  const lines = Object.entries(frontmatter).map(([key, value]) =>
    Array.isArray(value)
      ? value.length ? key + ":\n" + value.map(v => "  - " + JSON.stringify(v)).join("\n") : key + ": []"
      : key + ": " + JSON.stringify(value));
  return "---\n" + lines.join("\n") + "\n---\n";
}

const asText = (value: Value | undefined) => (Array.isArray(value) ? value[0] ?? "" : value ?? "").trim();
const asList = (value: Value | undefined) => (Array.isArray(value) ? value : value ? value.split(/[,\s]+/) : []).map(v => v.trim().replace(/^#/, "")).filter(Boolean);
export const nameKey = (value: string) => value.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
const wikiTarget = (value: string) => value.replace(/^\[\[|\]\]$/g, "").split("|").at(-1)!.split("/").at(-1)!.trim();

export function obsidianLink(vaultName: string, path: string) {
  return "obsidian://open?vault=" + encodeURIComponent(vaultName) + "&file=" + encodeURIComponent(path.replace(/\.md$/, ""));
}

export type Brand = { id: string; name: string };
export type InboxImport = {
  path: string; link: string; kind: "content_idea" | "brand_context"; brandId: string; brandName: string;
  title: string; body: string; sha256: string; format: Format; explicitId: string | null;
};
/**
 * consent says what a skipped note means for anything imported from it earlier:
 * "none"      the note does not opt in (or names an unrecognised mode): withdraw it.
 * "withdrawn" the note explicitly says media_engine: withdrawn: withdraw it.
 * "unknown"   the note still opts in but cannot be imported right now (e.g. unknown brand): leave it as it is.
 */
export type InboxSkip = { path: string; skipped: string; consent: "none" | "withdrawn" | "unknown" };
/** Optional owner-written property that pins a note's identity across renames. Media Engine never writes it. */
export const EXPLICIT_ID_KEY = "media_engine_note_id";

/** Decides whether an Inbox note becomes a content idea or brand context, and for which brand. */
export function classifyInboxNote(input: { path: string; raw: string; brands: Brand[]; defaultBrand?: string; vaultName: string }): InboxImport | InboxSkip {
  const { path, raw, brands } = input;
  if (!path.startsWith(INBOX_ROOT + "/") || !path.endsWith(".md")) return { path, skipped: "Outside Inbox", consent: "none" };
  if (IGNORED_INBOX.has(path)) return { path, skipped: "Inbox instructions", consent: "none" };
  const { frontmatter, body } = parseNote(raw);
  // Explicit opt-in: media_engine: idea | brand-context, or tag media-engine/idea | media-engine/brand-context.
  const control = nameKey(asText(frontmatter.media_engine));
  if (control === "withdrawn" || control === "withdraw" || control === "optout" || control === "off") return { path, skipped: "Withdrawn by the note", consent: "withdrawn" };
  const tags = [...asList(frontmatter.tags), ...asList(frontmatter.tag), ...Array.from(body.matchAll(/(?:^|\s)#([\w/-]+)/g), m => m[1])].map(t => t.toLowerCase());
  const kind = control === "idea" || control === "contentidea" || tags.includes("media-engine/idea") ? "content_idea"
    : control === "brandcontext" || tags.includes("media-engine/brand-context") ? "brand_context" : null;
  if (kind === null) return { path, skipped: control ? "Unrecognized media_engine value" : "Not opted in", consent: "none" };
  const brandText = asText(frontmatter.brand) || input.defaultBrand || "";
  const brand = brandText ? brands.find(b => nameKey(b.name) === nameKey(wikiTarget(brandText))) : undefined;
  if (!brand) return { path, skipped: brandText ? "Unknown brand: " + wikiTarget(brandText) : "No brand: add brand: <name> to the note's properties", consent: "unknown" };
  const heading = /^#\s+(.+)$/m.exec(body);
  const fileTitle = path.split("/").at(-1)!.replace(/\.md$/, "");
  const title = (asText(frontmatter.title) || heading?.[1] || fileTitle).trim().slice(0, 200);
  let text = body.trim();
  if (heading && text.startsWith(heading[0]) && heading[1].trim() === title) text = text.slice(heading[0].length).trim();
  if (!title) return { path, skipped: "Empty title", consent: "unknown" };
  const explicit = asText(frontmatter[EXPLICIT_ID_KEY]);
  if (explicit && (explicit.length > 200 || /[\u0000-\u001f]/.test(explicit))) return { path, skipped: "Invalid " + EXPLICIT_ID_KEY, consent: "unknown" };
  const requested = nameKey(asText(frontmatter.format));
  const format: Format = ({ carousel: "carousel", shortvideo: "short_video", video: "short_video", reel: "short_video", short: "short_video", image: "image", article: "article" } as Record<string, Format>)[requested] ?? "carousel";
  return { path, link: obsidianLink(input.vaultName, path), kind, brandId: brand.id, brandName: brand.name, title, body: text.slice(0, 19000), sha256: sha256(raw), format, explicitId: explicit || null };
}

/** Windows-safe file name for a note title. */
export function safeFileName(title: string) {
  const cleaned = title.normalize("NFKC").replace(/[\\/:*?"<>|#^[\]\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().replace(/[. ]+$/, "");
  if (/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(cleaned)) return cleaned + " note";
  if (cleaned.length <= 80) return cleaned || "Untitled";
  const cut = cleaned.slice(0, 80), space = cut.lastIndexOf(" ");
  return (space > 40 ? cut.slice(0, space) : cut).replace(/[. ]+$/, "");
}

export type ManagedNote = { key: string; folder: string; title: string; frontmatter: Frontmatter; block: string; starter?: string };

const MANAGED_PREFIX = "media_engine_";
const HASH_KEY = MANAGED_PREFIX + "block_sha256";

/** Splits raw frontmatter into top-level property blocks, keeping each block's text exactly. */
function propertyBlocks(raw: string) {
  const blocks: { key: string | null; text: string }[] = [];
  for (const lineText of raw.split("\n")) {
    const top = /^([^\s#:-][^:]*):(?:\s|$)/.exec(lineText);
    if (top || !blocks.length) blocks.push({ key: top ? top[1].trim() : null, text: lineText });
    else blocks[blocks.length - 1].text += "\n" + lineText;
  }
  return blocks;
}

export type MergeResult = { text: string; conflict: boolean };

/**
 * Rewrites only Media Engine's own properties (prefixed media_engine_) and the
 * block between the markers. Other properties are kept byte for byte, as is
 * anything written outside the block. If the block was edited by hand since the
 * last sync, the note is left unchanged and reported as a conflict.
 */
export function mergeManagedNote(existing: string | null, note: ManagedNote, options: { overwriteConflicts?: boolean } = {}): MergeResult {
  const inner = note.block.trim();
  const managed: Frontmatter = { [MANAGED_PREFIX + "id"]: note.key };
  for (const [key, value] of Object.entries(note.frontmatter)) managed[key.startsWith(MANAGED_PREFIX) ? key : MANAGED_PREFIX + key] = value;
  managed[HASH_KEY] = sha256(inner);
  const block = BLOCK_START + "\n" + inner + "\n" + BLOCK_END;
  const managedText = serializeFrontmatter(managed).slice(4, -5);
  if (existing === null) {
    return { conflict: false, text: "---\n" + managedText + "\n---\n\n" + block + "\n" + (note.starter ? "\n" + note.starter.trim() + "\n" : "") };
  }
  const text = existing.replace(/^\uFEFF/, "").replaceAll("\r\n", "\n");
  const match = /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(text);
  const rawProps = match ? match[1] : "";
  const body = match ? text.slice(match[0].length) : text;
  const start = body.indexOf(BLOCK_START), end = body.indexOf(BLOCK_END);
  if (start >= 0 && end > start && !options.overwriteConflicts) {
    const current = body.slice(start + BLOCK_START.length, end).trim();
    const recorded = parseNote(text).frontmatter[HASH_KEY];
    if (typeof recorded === "string" && recorded !== sha256(current) && current !== inner) return { conflict: true, text: existing };
  }
  const kept = propertyBlocks(rawProps).filter(b => !(b.key && b.key.startsWith(MANAGED_PREFIX))).map(b => b.text).join("\n").replace(/^\n+|\n+$/g, "");
  const nextBody = start >= 0 && end > start
    ? body.slice(0, start) + block + body.slice(end + BLOCK_END.length)
    : "\n" + block + "\n" + (body.trim() ? "\n" + body.replace(/^\n+/, "") : "");
  const merged = "---\n" + managedText + (kept ? "\n" + kept : "") + "\n---\n" + nextBody;
  return { conflict: false, text: merged === text ? existing : merged };
}

// ---------- Rendering ----------

const known = (value: number | null | undefined) => (value === null || value === undefined ? "unknown" : value.toLocaleString("en-US"));
const day = (value: string | null | undefined) => (value ? value.slice(0, 10) : "unknown");
const line = (label: string, value: string | null | undefined) => "- **" + label + ":** " + (value && value.trim() ? value.trim() : "unknown");
const brandLink = (name: string) => "[[" + name + "]]";
const fence = (text: string) => text.replace(/<!-- media-engine:(start|end) -->/g, "");

export type ResearchRow = {
  id: string; brand_id: string; kind: string; title: string; platform: string | null; creator: string | null; niche: string;
  source: string; source_url: string | null; reach_label: string | null; likes_label: string | null; relative_label: string | null;
  metric_basis: string | null; description: string; hook: string; beats: unknown; saved: boolean; observed_at: string;
};
export function researchNote(row: ResearchRow, brand: string): ManagedNote {
  const beats = Array.isArray(row.beats) ? row.beats.filter((b): b is string => typeof b === "string") : [];
  return {
    key: "research:" + row.id, folder: MANAGED_ROOT + "/Research", title: row.title,
    frontmatter: { media_engine_type: "research", brand: brandLink(brand), platform: row.platform ?? "unknown", observed: day(row.observed_at), saved: row.saved ? "yes" : "no", source_url: row.source_url ?? "" },
    block: [
      "# " + fence(row.title), "",
      "Stored observation from " + fence(row.source) + ", captured " + day(row.observed_at) + ". Public counts are engagement evidence, not proof of which edit caused it.", "",
      line("Brand", brandLink(brand)), line("Platform", row.platform), line("Creator", row.creator), line("Kind", row.kind),
      line("Original post", row.source_url), line("Reach (as displayed)", row.reach_label), line("Likes (as displayed)", row.likes_label),
      line("Relative performance", row.relative_label), line("Metric basis", row.metric_basis), "",
      "## Hook", fence(row.hook) || "unknown", "",
      "## What happens", fence(row.description) || "unknown",
      ...(beats.length ? ["", "## Beats", ...beats.map(b => "- " + fence(b))] : []),
    ].join("\n"),
    starter: "## My notes\n\n- One thing to test in our own footage:\n",
  };
}

export type CompetitorRow = {
  id: string; competitor: string; platform: string; post_url: string; caption: string; views: number | null; likes: number | null;
  saves: number | null; outlier_multiple: number | null; outlier_metric: string | null; observed_at: string; source: string;
};
export function competitorNote(brand: Brand, rows: CompetitorRow[]): ManagedNote {
  const cell = (text: string) => text.replace(/\|/g, "\\|").replace(/\s+/g, " ").slice(0, 140);
  const sorted = [...rows].sort((a, b) => b.observed_at.localeCompare(a.observed_at) || a.id.localeCompare(b.id));
  return {
    key: "competitors:" + brand.id, folder: MANAGED_ROOT + "/Research", title: "Competitor observations - " + brand.name,
    frontmatter: { media_engine_type: "competitor-observations", brand: brandLink(brand.name), records: String(rows.length) },
    block: [
      "# Competitor observations - " + fence(brand.name), "",
      "Stored point-in-time observations for " + brandLink(brand.name) + ". Missing counts are unknown.", "",
      "| Observed | Competitor | Platform | Views | Likes | Saves | Outlier | Post |", "|---|---|---|---|---|---|---|---|",
      ...sorted.map(r => "| " + [day(r.observed_at), cell(r.competitor), r.platform, known(r.views), known(r.likes), known(r.saves),
        r.outlier_multiple === null ? "unknown" : r.outlier_multiple + "x " + (r.outlier_metric ?? ""), "[link](" + r.post_url.replace(/[()\s]/g, encodeURIComponent) + ")"].join(" | ") + " |"),
    ].join("\n"),
  };
}

export type DecisionRow = {
  id: string; brand_id: string; content_id: string; parent_revision_id: string | null; calendar_post_id: string | null;
  initial_planned_date: string; brief: Record<string, unknown>; evidence: Record<string, unknown> | null; created_at: string;
};
export type CalendarRow = { id: string; title: string; status: string; planned_date: string | null; published_at: string | null; post_url: string | null; views: number | null; likes: number | null; metrics_observed_at: string | null; metrics_source: string | null };
export function decisionNote(row: DecisionRow, brand: string, account: string, post: CalendarRow | undefined): ManagedNote {
  const b = row.brief, text = (key: string) => (typeof b[key] === "string" ? fence(b[key] as string) : "");
  const title = text("title") || "Creative approval " + row.id.slice(0, 8);
  const ev = row.evidence;
  return {
    key: "decision:" + row.id, folder: MANAGED_ROOT + "/Decisions", title: day(row.created_at) + " " + title,
    frontmatter: { media_engine_type: "decision", decision: "concept approved", brand: brandLink(brand), account, decided: day(row.created_at), planned: post?.planned_date ?? row.initial_planned_date, calendar_status: post?.status ?? "removed from calendar" },
    block: [
      "# Approved: " + title, "",
      "Concept approved in the Media Engine planner on " + day(row.created_at) + (row.parent_revision_id ? ", revising an earlier approval." : "."), "",
      line("Brand", brandLink(brand)), line("Account", account), line("Format", text("format")), line("Campaign", text("campaign")),
      line("Planned date", post?.planned_date ?? row.initial_planned_date), line("Calendar status", post?.status ?? "removed from calendar"), "",
      "## Brief", line("Hook", text("hook")), line("Outline", text("outline")), line("CTA", text("cta")), line("Measure", text("metric")),
      ...(text("rationale") ? [line("Rationale (proposed)", text("rationale")), line("Feasibility (proposed)", text("feasibility"))] : []),
      ...(ev ? ["", "## Evidence used", line("Source", typeof ev.url === "string" ? ev.url : null), line("Creator", typeof ev.creator === "string" ? ev.creator : null),
        line("Observed", typeof ev.observedAt === "string" ? day(ev.observedAt) : null), line("Views at observation", known(typeof ev.views === "number" ? ev.views : null)), line("Likes at observation", known(typeof ev.likes === "number" ? ev.likes : null))] : []),
      ...(post?.status === "published" ? ["", "## Result (measured)", line("Published", day(post.published_at)), line("Post", post.post_url),
        line("Views", known(post.views)), line("Likes", known(post.likes)), line("Measured on", day(post.metrics_observed_at)), line("Metric source", post.metrics_source)] : []),
    ].join("\n"),
    starter: "## Why we decided this\n\n",
  };
}

export type ReviewRow = { id: string; job_id: string; artifact_id: string; artifact_sha256: string; decision: string; notes: string; created_at: string };
export type ReviewContext = { brand: string; title: string; jobKind: string | null; decisionLink: string | null };
export function reviewNote(row: ReviewRow, context: ReviewContext): ManagedNote {
  const verdict = { approve: "Approved", reject: "Rejected", revise: "Revision requested" }[row.decision] ?? row.decision;
  return {
    key: "review:" + row.id, folder: MANAGED_ROOT + "/Production reviews", title: day(row.created_at) + " " + context.title + " - " + verdict,
    frontmatter: { media_engine_type: "production-review", decision: row.decision, brand: brandLink(context.brand), reviewed: day(row.created_at), artifact_sha256: row.artifact_sha256 },
    block: [
      "# " + verdict + ": " + fence(context.title), "",
      "Human review recorded in Media Engine on " + day(row.created_at) + " for one exact export (SHA-256 `" + row.artifact_sha256.slice(0, 12) + "…`).", "",
      line("Brand", brandLink(context.brand)), line("Job kind", context.jobKind), line("Job", row.job_id), line("Artifact", row.artifact_id),
      ...(context.decisionLink ? [line("Approved concept", context.decisionLink)] : []), "",
      "## Reviewer notes", fence(row.notes) || "No notes recorded.",
    ].join("\n"),
    starter: "## What to change next\n\n",
  };
}

export type BrandRow = Brand & { niche: string; audience: string; status: string };
export function brandNote(brand: BrandRow, context: Record<string, unknown>, imported: { path: string; title: string }[]): ManagedNote {
  const list = (key: string) => (Array.isArray(context[key]) ? (context[key] as unknown[]).filter((v): v is string => typeof v === "string") : []);
  const section = (title: string, items: string[]) => (items.length ? ["", "## " + title, ...items.map(i => "- " + fence(i))] : []);
  return {
    key: "brand:" + brand.id, folder: MANAGED_ROOT + "/Brands", title: brand.name,
    frontmatter: { media_engine_type: "brand", status: brand.status },
    block: [
      "# " + fence(brand.name), "", line("Context source", typeof context.directionStatus === "string" ? context.directionStatus + (typeof context.directionVersion === "string" ? " (" + context.directionVersion + ")" : "") : null), line("Niche", brand.niche), line("Audience", brand.audience), line("Tone", typeof context.tone === "string" ? context.tone : null),
      ...section("Product facts", list("productFacts")), ...section("Campaign goals", list("campaignGoals")), ...section("Content pillars", list("contentPillars")),
      ...section("Claims to avoid", list("prohibitedClaims")), ...section("Creative decisions", list("creativeDecisions")),
      ...section("Brand context from the vault", imported.map(n => "[[" + n.path.replace(/\.md$/, "") + "|" + n.title + "]]")),
    ].join("\n"),
  };
}

export type InboxState = {
  path: string; title: string; brandName: string; kind: "content_idea" | "brand_context";
  state: "active" | "kept" | "failed" | "blocked"; detail?: string;
};
/**
 * The report lists opted-in notes only. Notes that never opted in, and notes whose
 * consent was withdrawn, are counted but not named, so personal Inbox file names
 * do not leave the Inbox through this report.
 */
export function importReport(input: { notes: InboxState[]; notOptedIn: number; withdrawn: number; available: boolean }): ManagedNote {
  const rows = [...input.notes].sort((a, b) => a.path.localeCompare(b.path)).map(r => {
    const note = "[[" + r.path.replace(/\.md$/, "") + "]]";
    const what = (r.kind === "brand_context" ? "Brand context for [[" : "Content idea for [[") + r.brandName + "]]";
    const state = { active: "imported", kept: "imported, draft kept", failed: "failed", blocked: "not imported" }[r.state];
    const detail = r.state === "kept" ? " (draft has moved past idea, left unchanged)" : r.detail ? ": " + r.detail.replace(/\|/g, "/").slice(0, 160) : "";
    return "| " + note + " | " + state + " | " + what + detail + " |";
  });
  return {
    key: "inbox-imports", folder: MANAGED_ROOT, title: "Inbox imports",
    frontmatter: { media_engine_type: "import-report" },
    block: [
      "# Inbox imports", "",
      "Only Inbox notes that opt in are imported: set `media_engine: idea` (draft content idea) or `media_engine: brand-context` in the note's properties, or tag it `#media-engine/idea` or `#media-engine/brand-context`. Set `brand:` too. To stop using a note, set `media_engine: withdrawn`, remove the opt-in or delete the note: its imported text is deleted from Media Engine and it no longer informs planning. Media Engine never edits Inbox.", "",
      ...(input.available ? [] : ["**Import is unavailable:** the vault tables are not deployed in this Media Engine database.", ""]),
      "| Note | Status | Result |", "|---|---|---|", ...(rows.length ? rows : ["| None | | |"]), "",
      line("Inbox notes not opted in (not read further, not listed)", String(input.notOptedIn)),
      line("Imported notes withdrawn", String(input.withdrawn)),
    ].join("\n"),
  };
}

const STARTERS = ["## My notes\n\n- One thing to test in our own footage:", "## Why we decided this", "## What to change next"];
/**
 * True when a managed note holds anything the owner added: a property outside
 * media_engine_*, text outside the managed block (other than the untouched
 * starter heading) or a hand edit inside the block. Such notes are never removed.
 */
export function hasPersonalContent(raw: string) {
  const text = raw.replace(/^\uFEFF/, "").replaceAll("\r\n", "\n");
  const match = /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(text);
  if (match && propertyBlocks(match[1]).some(b => b.key !== null && !b.key.startsWith(MANAGED_PREFIX))) return true;
  if (match && propertyBlocks(match[1]).some(b => b.key === null && b.text.trim() !== "")) return true;
  const body = match ? text.slice(match[0].length) : text;
  const start = body.indexOf(BLOCK_START), end = body.indexOf(BLOCK_END);
  if (start < 0 || end < start) return true;
  const inner = body.slice(start + BLOCK_START.length, end).trim();
  const recorded = parseNote(text).frontmatter[HASH_KEY];
  if (typeof recorded !== "string" || recorded !== sha256(inner)) return true;
  const outside = (body.slice(0, start) + body.slice(end + BLOCK_END.length)).trim();
  return outside !== "" && !STARTERS.some(starter => outside === starter.trim());
}
