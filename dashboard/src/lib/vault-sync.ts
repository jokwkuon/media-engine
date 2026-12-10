// Sync engine shared by scripts/obsidian-sync.mts and tests. Node only.
//
// Every run first PLANS (reads the vault and Media Engine, decides each action),
// then, unless it is a dry run, EXECUTES. Dry runs report planned actions only:
// no import, no withdrawal, no file, no lock file.
import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { link, lstat, mkdir, open, readdir, realpath, rename, stat, unlink } from "node:fs/promises";
import { homedir } from "node:os";
import { join, posix, resolve, sep } from "node:path";
import { resolveBrandContext } from "./brand-context.ts";
import { SupabaseRequestError } from "./supabase-errors.ts";
import {
  MANAGED_ROOT, INBOX_ROOT, brandNote, classifyInboxNote, competitorNote, decisionNote, hasPersonalContent, importReport, mergeManagedNote,
  parseNote, researchNote, reviewNote, safeFileName,
  type BrandRow, type CalendarRow, type CompetitorRow, type DecisionRow, type InboxImport, type InboxSkip, type InboxState, type ManagedNote, type ResearchRow, type ReviewRow,
} from "./vault.ts";

export type VaultRecord = {
  note_key: string; explicit_id: string | null; brand_id: string; vault_path: string; note_link: string;
  kind: "content_idea" | "brand_context"; title: string; content_sha256: string; content_item_id: string | null; withdrawn_at: string | null;
};
export type ImportArgs = {
  note_key: string; explicit_id: string | null; note_path: string; note_link: string; note_kind: string; target_brand: string;
  note_title: string; note_body: string; note_sha256: string; note_format: string;
};
export type WithdrawReason = "deleted" | "opt_out" | "explicit" | "rollback";
export type SyncSource = {
  /** All rows visible to this caller. Throw SupabaseRequestError("missing_relation") when a table is not deployed. */
  rows<T>(table: string, columns: string): Promise<T[]>;
  importNote(args: ImportArgs): Promise<{ status: string; contentItemId: string | null }>;
  withdrawNote(args: { note_key: string; reason: WithdrawReason }): Promise<{ status: string; archivedDraft?: boolean }>;
  /** Called after imports or withdrawals so later reads see the new state. */
  refresh?(): void;
};
export type SyncOptions = {
  vaultDir: string; vaultName: string; defaultBrand?: string; dryRun?: boolean; importOnly?: boolean; exportOnly?: boolean;
  overwriteConflicts?: boolean; confirmWithdrawals?: boolean; breakStaleLock?: boolean;
  /** Tests only: accept a directory without .obsidian. */
  allowNonObsidian?: boolean;
  log?: (line: string) => void; newKey?: () => string;
};
export type Action = { area: "import" | "withdraw" | "vault"; action: string; target: string; detail?: string };
export type SyncResult = {
  dryRun: boolean; planned: Action[]; completed: Action[]; failures: Action[];
  conflicts: string[]; duplicates: string[]; written: number; failed: boolean; inbox: InboxState[];
};

export const MAX_NOTE_BYTES = 1_000_000;
const LOCK_NAME = ".media-engine-sync.lock";
const TEMP_PREFIX = ".media-engine-tmp-";
const STALE_LOCK_MS = 15 * 60_000;
const VAULT_COLUMNS = "note_key,explicit_id,brand_id,vault_path,note_link,kind,title,content_sha256,content_item_id,withdrawn_at";

// ---------- Filesystem safety ----------

/** Refuses paths that are not an Obsidian vault, or that are obviously wrong (root, home). */
export async function assertVaultDirectory(vaultDir: string, allowNonObsidian = false) {
  const info = await lstat(vaultDir).catch(() => null);
  if (!info) throw new Error("Vault path does not exist: " + vaultDir);
  if (info.isSymbolicLink()) throw new Error("Vault path is a symbolic link; pass the real directory: " + vaultDir);
  if (!info.isDirectory()) throw new Error("Vault path is not a directory: " + vaultDir);
  const real = await realpath(vaultDir);
  if (real === resolve("/") || real === (await realpath(homedir()).catch(() => homedir()))) throw new Error("Refusing to treat " + real + " as a vault");
  if (!allowNonObsidian && !(await lstat(join(real, ".obsidian")).catch(() => null))?.isDirectory()) {
    throw new Error("No .obsidian folder in " + real + ": this does not look like an Obsidian vault");
  }
  return real;
}

/** Normalises a vault-relative managed path and rejects traversal or anything outside Media Engine/. */
export function managedPath(path: string) {
  if (path.includes("\\") || /[\u0000-\u001f]/.test(path) || posix.isAbsolute(path)) throw new Error("Unsafe managed path: " + JSON.stringify(path));
  const normal = posix.normalize(path);
  if (normal !== path || normal.split("/").includes("..") || !normal.startsWith(MANAGED_ROOT + "/") || !normal.endsWith(".md")) {
    throw new Error("Refusing to write outside " + MANAGED_ROOT + "/: " + JSON.stringify(path));
  }
  return normal;
}

/** Every existing ancestor of target (inside the vault) must be a real directory, never a symlink. */
async function assertNoSymlinkAncestors(vault: string, relativePath: string) {
  const parts = relativePath.split("/");
  let current = vault;
  for (const part of parts.slice(0, -1)) {
    current = join(current, part);
    const info = await lstat(current).catch(() => null);
    if (!info) return;
    if (info.isSymbolicLink() || !info.isDirectory()) throw new Error("Refusing to write through a symbolic link or file: " + current);
  }
  const leaf = await lstat(join(vault, ...parts)).catch(() => null);
  if (leaf && (leaf.isSymbolicLink() || !leaf.isFile())) throw new Error("Refusing to replace a symbolic link or non-file: " + relativePath);
}

async function readNoFollow(full: string): Promise<string> {
  const handle = await open(full, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const info = await handle.stat();
    if (!info.isFile()) throw new Error("Not a regular file");
    if (info.size > MAX_NOTE_BYTES) throw new Error("Note larger than " + MAX_NOTE_BYTES + " bytes");
    return await handle.readFile("utf8");
  } finally { await handle.close(); }
}

/** Markdown files under dir. Symbolic links and hidden entries are never followed. */
async function walk(dir: string, skipped: string[]): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true }).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  const out: string[] = [];
  for (const e of entries) {
    if (e.name.startsWith(".")) continue;
    const full = join(dir, e.name);
    if (e.isSymbolicLink()) { skipped.push(full); continue; }
    if (e.isDirectory()) out.push(...await walk(full, skipped));
    else if (e.isFile() && e.name.endsWith(".md")) out.push(full);
  }
  return out.sort();
}

async function writeTemp(dir: string, text: string) {
  const temp = join(dir, TEMP_PREFIX + process.pid + "-" + randomUUID() + ".md");
  const handle = await open(temp, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o644);
  try { await handle.writeFile(text, "utf8"); await handle.sync(); } finally { await handle.close(); }
  return temp;
}

async function acquireLock(managedDir: string, breakStale: boolean) {
  const lockPath = join(managedDir, LOCK_NAME);
  const body = JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() });
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const handle = await open(lockPath, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o644);
      await handle.writeFile(body); await handle.close();
      return async () => { await unlink(lockPath).catch(() => {}); };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      const age = Date.now() - (await stat(lockPath)).mtimeMs;
      if (age > STALE_LOCK_MS && breakStale) { await unlink(lockPath); continue; }
      throw new Error(age > STALE_LOCK_MS
        ? "A stale sync lock exists (" + Math.round(age / 60000) + " min old). If no sync is running, rerun with --break-stale-lock."
        : "Another sync is running on this vault (lock " + lockPath + "). Try again when it finishes.");
    }
  }
  throw new Error("Could not acquire the sync lock");
}

async function removeStaleTemps(dir: string) {
  for (const e of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
    const full = join(dir, e.name);
    if (e.isDirectory() && !e.name.startsWith(".")) await removeStaleTemps(full);
    else if (e.isFile() && e.name.startsWith(TEMP_PREFIX) && Date.now() - (await stat(full)).mtimeMs > 10 * 60_000) await unlink(full);
  }
}

async function optionalRows<T>(db: SyncSource, table: string, columns: string, log: (l: string) => void): Promise<T[] | null> {
  try { return await db.rows<T>(table, columns); } catch (error) {
    if (error instanceof SupabaseRequestError && error.failure === "missing_relation") { log("note: " + table + " is not deployed; skipped"); return null; }
    throw error;
  }
}

// ---------- Import planning ----------

type PlannedImport = { note: InboxImport; key: string; action: "create" | "update" | "rename" | "reactivate" | "unchanged"; record?: VaultRecord };
type PlannedWithdraw = { record: VaultRecord; reason: WithdrawReason };

export function planImports(input: {
  notes: (InboxImport | InboxSkip)[]; records: VaultRecord[]; presentPaths: Set<string>; newKey: () => string;
}) {
  const { records, presentPaths } = input;
  const imports: PlannedImport[] = [], blocked: { note: InboxImport; reason: string }[] = [];
  const optedIn = input.notes.filter((n): n is InboxImport => !("skipped" in n));
  const byPath = new Map(input.notes.map(n => [n.path, n]));
  const active = records.filter(r => !r.withdrawn_at);
  const protectedKeys = new Set<string>();
  const explicitCounts = new Map<string, number>();
  for (const n of optedIn) if (n.explicitId) explicitCounts.set(n.explicitId, (explicitCounts.get(n.explicitId) ?? 0) + 1);
  // Active records whose file is gone, or no longer opted in at that path, may have been renamed.
  const orphans = active.filter(r => !presentPaths.has(r.vault_path) || !optedIn.some(n => n.path === r.vault_path));
  const claimed = new Map<string, InboxImport[]>();
  const matches = new Map<InboxImport, VaultRecord | null>();
  for (const note of optedIn) {
    if (note.explicitId && (explicitCounts.get(note.explicitId) ?? 0) > 1) {
      blocked.push({ note, reason: "Duplicate media_engine_note_id; remove or change one copy" });
      for (const r of records) if (r.explicit_id === note.explicitId) protectedKeys.add(r.note_key);
      continue;
    }
    let record: VaultRecord | undefined =
      (note.explicitId ? records.find(r => r.explicit_id === note.explicitId) : undefined)
      ?? active.find(r => r.vault_path === note.path)
      ?? records.find(r => r.withdrawn_at && r.vault_path === note.path);
    if (!record) {
      const candidates = orphans.filter(r => r.content_sha256 === note.sha256 && !(r.explicit_id && note.explicitId !== r.explicit_id));
      if (candidates.length > 1) {
        blocked.push({ note, reason: "Looks like a rename of " + candidates.length + " earlier notes; cannot tell which. Add media_engine_note_id to the note to resolve" });
        for (const c of candidates) protectedKeys.add(c.note_key);
        continue;
      }
      record = candidates[0];
    }
    matches.set(note, record ?? null);
    if (record) claimed.set(record.note_key, [...(claimed.get(record.note_key) ?? []), note]);
  }
  for (const [note, record] of matches) {
    if (record && (claimed.get(record.note_key)?.length ?? 0) > 1) {
      blocked.push({ note, reason: "Several notes match the same imported note (copied?); keep one" });
      protectedKeys.add(record.note_key);
      continue;
    }
    if (!record) { imports.push({ note, key: input.newKey(), action: "create" }); continue; }
    const same = !record.withdrawn_at && record.content_sha256 === note.sha256 && record.vault_path === note.path && record.brand_id === note.brandId
      && record.kind === note.kind && record.note_link === note.link && (record.explicit_id ?? null) === note.explicitId
      && (note.kind === "brand_context" || record.content_item_id !== null);
    imports.push({
      note, key: record.note_key, record,
      action: same ? "unchanged" : record.withdrawn_at ? "reactivate" : record.vault_path !== note.path ? "rename" : "update",
    });
  }
  const matchedKeys = new Set(imports.map(i => i.key));
  const withdrawals: PlannedWithdraw[] = [];
  const keptForUnknown: VaultRecord[] = [];
  for (const record of active) {
    if (matchedKeys.has(record.note_key) || protectedKeys.has(record.note_key)) continue;
    const current = byPath.get(record.vault_path);
    if (!presentPaths.has(record.vault_path)) withdrawals.push({ record, reason: "deleted" });
    else if (current && "skipped" in current && current.consent === "withdrawn") withdrawals.push({ record, reason: "explicit" });
    else if (current && "skipped" in current && current.consent === "none") withdrawals.push({ record, reason: "opt_out" });
    else keptForUnknown.push(record);
  }
  return { imports, blocked, withdrawals, keptForUnknown };
}

// ---------- Run ----------

export async function runVaultSync(db: SyncSource, options: SyncOptions): Promise<SyncResult> {
  const { vaultName, defaultBrand, dryRun = false } = options;
  const log = options.log ?? console.log;
  const newKey = options.newKey ?? (() => "note:" + randomUUID());
  const vaultDir = await assertVaultDirectory(options.vaultDir, options.allowNonObsidian);
  const vaultPath = (full: string) => full.slice(vaultDir.length + 1).split(sep).join("/");
  const planned: Action[] = [], completed: Action[] = [], failures: Action[] = [];
  const describe = (a: Action) => a.action + " " + a.target + (a.detail ? " (" + a.detail + ")" : "");
  const plannedLog = (a: Action) => log("[dry run] would " + describe(a));
  const doneLog = (a: Action) => log(describe(a));
  const symlinks: string[] = [];

  const brands = await db.rows<BrandRow & { identity: unknown }>("brands", "id,name,niche,audience,status,identity");
  const brandName = (id: string) => brands.find(b => b.id === id)?.name ?? "Unknown brand";
  let records = await optionalRows<VaultRecord>(db, "vault_notes", VAULT_COLUMNS, log);
  const importAvailable = records !== null;

  // ---------- Import: Inbox -> Media Engine ----------
  const inbox: InboxState[] = [];
  let notOptedIn = 0;
  if (!options.exportOnly) {
    const inboxDir = join(vaultDir, INBOX_ROOT);
    const inboxInfo = await lstat(inboxDir).catch(() => null);
    if (!inboxInfo) {
      log("warning: no " + INBOX_ROOT + "/ folder in the vault; import and withdrawals skipped so nothing is withdrawn by mistake");
    } else if (inboxInfo.isSymbolicLink() || !inboxInfo.isDirectory()) {
      throw new Error(INBOX_ROOT + "/ is a symbolic link or not a directory; refusing to read it");
    } else {
      const notes: (InboxImport | InboxSkip)[] = [];
      const presentPaths = new Set<string>();
      let unreadable = 0;
      for (const file of await walk(inboxDir, symlinks)) {
        const path = vaultPath(file);
        presentPaths.add(path);
        try {
          notes.push(classifyInboxNote({ path, raw: await readNoFollow(file), brands, defaultBrand, vaultName }));
        } catch (error) {
          unreadable++;
          notes.push({ path, skipped: "Unreadable: " + (error instanceof Error ? error.message : String(error)), consent: "unknown" });
        }
      }
      for (const linkPath of symlinks) log("skipped symbolic link " + vaultPath(linkPath));
      notOptedIn = notes.filter(n => "skipped" in n && n.consent !== "unknown").length;
      for (const n of notes) if ("skipped" in n && n.consent === "unknown") {
        failures.push({ area: "import", action: "skip", target: n.path, detail: n.skipped });
        inbox.push({ path: n.path, title: n.path.split("/").at(-1)!.replace(/\.md$/, ""), brandName: "unknown", kind: "brand_context", state: "blocked", detail: n.skipped });
      }
      if (!importAvailable) {
        for (const n of notes) if (!("skipped" in n)) {
          failures.push({ area: "import", action: "skip", target: n.path, detail: "vault_notes not deployed" });
          inbox.push({ path: n.path, title: n.title, brandName: n.brandName, kind: n.kind, state: "blocked", detail: "vault tables not deployed" });
        }
      } else {
        const plan = planImports({ notes, records: records!, presentPaths, newKey });
        for (const b of plan.blocked) {
          failures.push({ area: "import", action: "skip", target: b.note.path, detail: b.reason });
          inbox.push({ path: b.note.path, title: b.note.title, brandName: b.note.brandName, kind: b.note.kind, state: "blocked", detail: b.reason });
        }
        // Mass-withdrawal guard: a wrong vault path or a half-finished checkout must not erase consent wholesale.
        const activeCount = records!.filter(r => !r.withdrawn_at).length;
        let withdrawals = plan.withdrawals;
        if (unreadable && withdrawals.some(w => w.reason === "deleted")) {
          log("warning: " + unreadable + " Inbox notes could not be read; deletions are not withdrawn this run");
          withdrawals = withdrawals.filter(w => w.reason !== "deleted");
        }
        if (withdrawals.length > 2 && withdrawals.length > activeCount / 2 && !options.confirmWithdrawals) {
          failures.push({ area: "withdraw", action: "hold", target: withdrawals.length + " notes", detail: "more than half of the imported notes would be withdrawn; check the vault path, then rerun with --confirm-withdrawals" });
          log("refusing to withdraw " + withdrawals.length + " of " + activeCount + " imported notes without --confirm-withdrawals");
          withdrawals = [];
        }
        for (const p of plan.imports) {
          const state: InboxState = { path: p.note.path, title: p.note.title, brandName: p.note.brandName, kind: p.note.kind, state: "active" };
          if (p.action === "unchanged") { inbox.push(state); continue; }
          const action: Action = { area: "import", action: p.action, target: p.note.path, detail: (p.note.kind === "brand_context" ? "brand context" : "content idea") + " for " + p.note.brandName + (p.action === "rename" ? ", was " + p.record!.vault_path : "") };
          planned.push(action);
          if (dryRun) { plannedLog(action); inbox.push(state); continue; }
          try {
            const data = await db.importNote({
              note_key: p.key, explicit_id: p.note.explicitId, note_path: p.note.path, note_link: p.note.link, note_kind: p.note.kind,
              target_brand: p.note.brandId, note_title: p.note.title, note_body: p.note.body, note_sha256: p.note.sha256, note_format: p.note.format,
            });
            const done = { ...action, action: data.status };
            completed.push(done); doneLog(done);
            inbox.push({ ...state, state: data.status === "kept" ? "kept" : "active" });
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            failures.push({ ...action, action: "failed " + p.action, detail: message });
            log("FAILED " + p.action + " " + p.note.path + ": " + message);
            inbox.push({ ...state, state: "failed", detail: message });
          }
        }
        for (const w of withdrawals) {
          const action: Action = { area: "withdraw", action: "withdraw", target: w.record.vault_path, detail: w.reason + ", " + brandName(w.record.brand_id) };
          planned.push(action);
          if (dryRun) { plannedLog(action); continue; }
          try {
            const data = await db.withdrawNote({ note_key: w.record.note_key, reason: w.reason });
            const done = { ...action, action: data.status === "withdrawn" ? "withdrew" : data.status, detail: w.reason + (data.archivedDraft ? ", untouched idea draft archived" : "") };
            completed.push(done); doneLog(done);
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            failures.push({ ...action, action: "failed withdraw", detail: message });
            log("FAILED withdraw " + w.record.vault_path + ": " + message);
          }
        }
        if (!dryRun && completed.length) {
          db.refresh?.();
          records = await optionalRows<VaultRecord>(db, "vault_notes", VAULT_COLUMNS, log) ?? [];
        }
      }
    }
  }

  // ---------- Export: Media Engine -> vault ----------
  const conflicts: string[] = [], duplicates: string[] = [];
  let written = 0;
  if (!options.importOnly) {
    const managedDir = join(vaultDir, MANAGED_ROOT);
    const managedInfo = await lstat(managedDir).catch(() => null);
    if (managedInfo && (managedInfo.isSymbolicLink() || !managedInfo.isDirectory())) throw new Error(MANAGED_ROOT + "/ is a symbolic link or not a directory; refusing to write");
    const research = await db.rows<ResearchRow>("research_library", "id,brand_id,kind,title,platform,creator,niche,source,source_url,reach_label,likes_label,relative_label,metric_basis,description,hook,beats,saved,observed_at");
    const competitors = await db.rows<CompetitorRow & { brand_id: string }>("competitor_observations", "id,brand_id,competitor,platform,post_url,caption,views,likes,saves,outlier_multiple,outlier_metric,observed_at,source");
    const decisions = await optionalRows<DecisionRow & { target_account_id: string }>(db, "creative_revisions", "id,brand_id,content_id,parent_revision_id,calendar_post_id,initial_planned_date,brief,evidence,created_at,target_account_id", log) ?? [];
    const posts = await db.rows<CalendarRow>("marketing_posts", "id,title,status,planned_date,published_at,post_url,views,likes,metrics_observed_at,metrics_source");
    const accounts = await db.rows<{ id: string; platform: string; handle: string }>("social_accounts", "id,platform,handle");
    const reviews = await optionalRows<ReviewRow>(db, "production_reviews", "id,job_id,artifact_id,artifact_sha256,decision,notes,created_at", log) ?? [];
    const jobs = await optionalRows<{ id: string; brand_id: string; kind: string; revision_id: string | null }>(db, "production_jobs", "id,brand_id,kind,revision_id", log) ?? [];
    const activeContext = (records ?? []).filter(r => !r.withdrawn_at && r.kind === "brand_context");

    const existing = new Map<string, { path: string; raw: string }>();
    const ambiguous = new Map<string, string[]>();
    const taken = new Set<string>();
    for (const file of await walk(managedDir, symlinks)) {
      const raw = await readNoFollow(file).catch(() => null);
      taken.add(vaultPath(file).toLowerCase());
      if (raw === null) continue;
      const id = parseNote(raw).frontmatter.media_engine_id;
      if (typeof id !== "string" || !id) continue;
      if (existing.has(id)) ambiguous.set(id, [...(ambiguous.get(id) ?? [existing.get(id)!.path]), vaultPath(file)]);
      else existing.set(id, { path: vaultPath(file), raw });
    }
    duplicates.push(...[...ambiguous.values()].flat());
    for (const paths of ambiguous.values()) log("duplicate media_engine_id in " + paths.join(", ") + "; left unchanged until one copy is removed");
    const paths = new Map<string, string>();
    const place = (note: ManagedNote) => {
      const found = existing.get(note.key)?.path;
      if (found) { paths.set(note.key, found); return found; }
      const base = note.folder + "/" + safeFileName(note.title);
      const suffix = note.key.split(":").at(-1)!.slice(0, 8);
      let candidate = base + ".md";
      for (let n = 1; taken.has(candidate.toLowerCase()); n++) candidate = base + " (" + suffix + (n > 1 ? "-" + n : "") + ").md";
      taken.add(candidate.toLowerCase());
      paths.set(note.key, candidate);
      return candidate;
    };
    const wikiLink = (key: string, label: string) => (paths.has(key) ? "[[" + paths.get(key)!.replace(/\.md$/, "") + "|" + label + "]]" : null);
    const account = (id: string) => { const a = accounts.find(x => x.id === id); return a ? a.platform + " @" + a.handle : "unknown"; };

    const notes: ManagedNote[] = [
      ...brands.map(b => brandNote(b, resolveBrandContext(b.name, b.identity), activeContext.filter(n => n.brand_id === b.id).map(n => ({ path: n.vault_path, title: n.title })))),
      ...research.map(r => researchNote(r, brandName(r.brand_id))),
      ...brands.filter(b => competitors.some(c => c.brand_id === b.id)).map(b => competitorNote(b, competitors.filter(c => c.brand_id === b.id))),
      ...decisions.map(d => decisionNote(d, brandName(d.brand_id), account(d.target_account_id), posts.find(p => p.id === d.calendar_post_id))),
    ];
    notes.forEach(place);
    for (const review of reviews) {
      const job = jobs.find(j => j.id === review.job_id);
      const decision = decisions.find(d => d.id === job?.revision_id);
      const title = typeof decision?.brief?.title === "string" ? decision.brief.title : "Production export";
      const note = reviewNote(review, { brand: job ? brandName(job.brand_id) : "Unknown brand", title, jobKind: job?.kind ?? null, decisionLink: decision ? wikiLink("decision:" + decision.id, title) : null });
      place(note); notes.push(note);
    }
    if (!options.exportOnly) {
      const withdrawnCount = (records ?? []).filter(r => r.withdrawn_at).length + (dryRun ? planned.filter(a => a.area === "withdraw").length : 0);
      const report = importReport({ notes: inbox, notOptedIn, withdrawn: withdrawnCount, available: importAvailable });
      place(report); notes.push(report);
    }

    let release: (() => Promise<void>) | null = null;
    try {
      for (const note of notes) {
        const path = managedPath(paths.get(note.key)!);
        if (ambiguous.has(note.key)) continue;
        const before = existing.get(note.key)?.raw ?? null;
        const merged = mergeManagedNote(before, note, { overwriteConflicts: options.overwriteConflicts });
        if (merged.conflict) { conflicts.push(path); log("conflict " + path + ": the Media Engine block was edited by hand; left unchanged"); continue; }
        if (merged.text === before) continue;
        const action: Action = { area: "vault", action: before === null ? "create" : "update", target: path };
        planned.push(action);
        if (dryRun) { plannedLog(action); continue; }
        if (!release) {
          await mkdir(managedDir, { recursive: true });
          release = await acquireLock(managedDir, Boolean(options.breakStaleLock));
          await removeStaleTemps(managedDir);
        }
        const full = join(vaultDir, ...path.split("/"));
        const dir = full.slice(0, full.lastIndexOf(sep));
        await assertNoSymlinkAncestors(vaultDir, path);
        await mkdir(dir, { recursive: true });
        const realDir = await realpath(dir), realManaged = await realpath(managedDir);
        if (realDir !== realManaged && !realDir.startsWith(realManaged + sep)) throw new Error("Resolved directory escapes " + MANAGED_ROOT + ": " + realDir);
        const temp = await writeTemp(dir, merged.text);
        try {
          if (before === null) {
            // link() fails if the file appeared since the scan, so a new note never replaces someone else's file.
            try { await link(temp, full); } catch (error) {
              if ((error as NodeJS.ErrnoException).code === "EEXIST") { conflicts.push(path); log("conflict " + path + ": a file appeared during the sync; left unchanged"); continue; }
              throw error;
            }
          } else {
            const current = await readNoFollow(full).catch(() => null);
            if (current !== before) { conflicts.push(path); log("conflict " + path + ": edited during the sync; left unchanged"); continue; }
            await rename(temp, full);
          }
        } finally { await unlink(temp).catch(() => {}); }
        written++;
        completed.push(action); doneLog(action);
      }
    } finally { await release?.(); }
  }
  log(dryRun
    ? "Dry run: " + planned.length + " planned changes (" + planned.filter(a => a.area === "import").length + " imports, " + planned.filter(a => a.area === "withdraw").length + " withdrawals, " + planned.filter(a => a.area === "vault").length + " notes). Nothing was imported, withdrawn or written."
    : completed.length + " changes completed (" + written + " notes written)" + (conflicts.length ? ", " + conflicts.length + " conflicts" : "") + (duplicates.length ? ", " + duplicates.length + " duplicates ignored" : "") + (failures.length ? ", " + failures.length + " problems" : "") + ".");
  return { dryRun, planned, completed, failures, conflicts, duplicates, written, inbox, failed: failures.some(f => f.action.startsWith("failed") || f.action === "hold") };
}

// ---------- Rollback ----------

/**
 * Plans (and with apply, performs) a rollback that keeps the owner's work:
 * imported notes are withdrawn (text purged, planner stops using them, untouched
 * idea drafts archived); generated notes nobody annotated are removed; notes with
 * personal properties, text or edits are kept and listed. Approved creative work,
 * Inbox and every non-managed note are never touched.
 */
export async function rollbackVaultSync(db: SyncSource, options: { vaultDir: string; apply?: boolean; allowNonObsidian?: boolean; log?: (l: string) => void }) {
  const log = options.log ?? console.log;
  const vaultDir = await assertVaultDirectory(options.vaultDir, options.allowNonObsidian);
  const records = (await optionalRows<VaultRecord>(db, "vault_notes", VAULT_COLUMNS, log)) ?? [];
  const withdraw = records.filter(r => !r.withdrawn_at);
  const symlinks: string[] = [];
  const remove: string[] = [], keep: string[] = [];
  for (const file of await walk(join(vaultDir, MANAGED_ROOT), symlinks)) {
    const raw = await readNoFollow(file).catch(() => null);
    const path = file.slice(vaultDir.length + 1).split(sep).join("/");
    if (raw === null || typeof parseNote(raw).frontmatter.media_engine_id !== "string") continue;
    (hasPersonalContent(raw) ? keep : remove).push(path);
  }
  for (const r of withdraw) log((options.apply ? "withdraw " : "[plan] withdraw ") + r.vault_path);
  for (const p of remove) log((options.apply ? "remove " : "[plan] remove unannotated ") + p);
  for (const p of keep) log("keep (has your notes) " + p);
  if (options.apply) {
    for (const r of withdraw) await db.withdrawNote({ note_key: r.note_key, reason: "rollback" });
    for (const p of remove) {
      const full = join(vaultDir, ...managedPath(p).split("/"));
      await assertNoSymlinkAncestors(vaultDir, p);
      const raw = await readNoFollow(full).catch(() => null);
      if (raw !== null && !hasPersonalContent(raw)) await unlink(full);
    }
  }
  return { withdraw: withdraw.map(r => r.vault_path), remove, keep, applied: Boolean(options.apply) };
}
