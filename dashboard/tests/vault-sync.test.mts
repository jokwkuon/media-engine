import assert from "node:assert/strict";
import { cp, mkdtemp, mkdir, readFile, readdir, rename, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { SupabaseRequestError } from "../src/lib/supabase-errors.ts";
import { managedPath, rollbackVaultSync, runVaultSync, type ImportArgs, type SyncSource, type VaultRecord } from "../src/lib/vault-sync.ts";

const brand = { id: "b1", name: "FitWithJim", niche: "fitness app", audience: "lifters", status: "active", identity: {} };
const baseTables = (): Record<string, unknown[]> => ({
  brands: [brand],
  research_library: [{ id: "r1", brand_id: "b1", kind: "post", title: "Squat: 3 cues?", platform: "tiktok", creator: "coach", niche: "", source: "Volume snapshot", source_url: "https://example.test/p", reach_label: "1M", likes_label: null, relative_label: null, metric_basis: null, description: "Fast cuts", hook: "Stop", beats: [], saved: true, observed_at: "2026-12-01T00:00:00Z" }],
  competitor_observations: [{ id: "c1", brand_id: "b1", competitor: "Rival", platform: "instagram", post_url: "https://example.test/c", caption: "", views: 10, likes: null, saves: null, outlier_multiple: null, outlier_metric: null, observed_at: "2026-12-02T00:00:00Z", source: "Manual" }],
  creative_revisions: [{ id: "d1", brand_id: "b1", content_id: "x", parent_revision_id: null, calendar_post_id: "p1", initial_planned_date: "2026-12-10", brief: { title: "Rack pull", hook: "H", outline: "O", cta: "C", metric: "Saves" }, evidence: null, created_at: "2026-12-03T00:00:00Z", target_account_id: "a1" }],
  marketing_posts: [{ id: "p1", title: "Rack pull", status: "draft", planned_date: "2026-12-10", published_at: null, post_url: null, views: null, likes: null, metrics_observed_at: null, metrics_source: null }],
  social_accounts: [{ id: "a1", platform: "tiktok", handle: "gym3823" }],
  production_reviews: [{ id: "v1", job_id: "j1", artifact_id: "f1", artifact_sha256: "a".repeat(64), decision: "revise", notes: "Opening is unclear at 0:02.", created_at: "2026-12-04T00:00:00Z" }],
  production_jobs: [{ id: "j1", brand_id: "b1", kind: "video", revision_id: "d1" }],
});

/** In-memory stand-in for the vault RPCs with the same semantics as the SQL functions, counting every write. */
function fakeDb(options: { failOn?: string; missing?: string[]; failTable?: { table: string; error: SupabaseRequestError } } = {}) {
  const tables = baseTables();
  const records = new Map<string, VaultRecord & { body: string }>();
  const items = new Map<string, string>();
  const calls = { imports: [] as ImportArgs[], withdrawals: [] as string[], writes: 0 };
  let n = 0;
  const db: SyncSource = {
    async rows<T>(table: string) {
      if (options.failTable?.table === table) throw options.failTable.error;
      if (options.missing?.includes(table)) throw new SupabaseRequestError("missing_relation", table, "PGRST205");
      if (table === "vault_notes") return [...records.values()].map(r => { const copy: Partial<typeof r> = { ...r }; delete copy.body; return copy; }) as T[];
      return (tables[table] ?? []) as T[];
    },
    async importNote(args) {
      calls.imports.push(args);
      if (args.note_path === options.failOn) throw new Error("network down");
      const prior = records.get(args.note_key);
      const same = prior && !prior.withdrawn_at && prior.content_sha256 === args.note_sha256 && prior.vault_path === args.note_path && prior.note_link === args.note_link && prior.brand_id === args.target_brand && prior.kind === args.note_kind && prior.explicit_id === args.explicit_id;
      if (same) return { status: "unchanged", contentItemId: prior.content_item_id };
      for (const r of records.values()) if (!r.withdrawn_at && r.vault_path === args.note_path && r.note_key !== args.note_key) throw new Error("Another active note already uses this path");
      const status = !prior ? "created" : prior.withdrawn_at ? "reactivated" : prior.vault_path !== args.note_path && prior.content_sha256 === args.note_sha256 ? "renamed" : "updated";
      let item = prior?.content_item_id ?? null;
      if (args.note_kind === "content_idea") {
        if (!item) item = "item-" + ++n;
        if (!items.has(item) || items.get(item) === "archived") items.set(item, "idea");
      }
      records.set(args.note_key, { note_key: args.note_key, explicit_id: args.explicit_id, brand_id: args.target_brand, vault_path: args.note_path, note_link: args.note_link, kind: args.note_kind as VaultRecord["kind"], title: args.note_title, content_sha256: args.note_sha256, content_item_id: item, withdrawn_at: null, body: args.note_body });
      calls.writes++;
      return { status, contentItemId: item };
    },
    async withdrawNote({ note_key }) {
      calls.withdrawals.push(note_key);
      const r = records.get(note_key);
      if (!r) throw new Error("Vault note not found");
      if (r.withdrawn_at) return { status: "unchanged" };
      r.withdrawn_at = new Date().toISOString(); r.body = "";
      const archived = !!r.content_item_id && items.get(r.content_item_id) === "idea";
      if (archived) items.set(r.content_item_id!, "archived");
      calls.writes++;
      return { status: "withdrawn", archivedDraft: archived };
    },
  };
  return { db, records, items, calls, tables };
}

async function files(dir: string, base = dir): Promise<string[]> {
  const out: string[] = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, e.name);
    if (e.name === ".obsidian") continue;
    if (e.isDirectory()) out.push(...await files(full, base)); else out.push(full.slice(base.length + 1).split("\\").join("/"));
  }
  return out.sort();
}
async function snapshot(dir: string) {
  const out: Record<string, string> = {};
  for (const f of await files(dir)) out[f] = (await stat(join(dir, f))).mtimeMs + ":" + await readFile(join(dir, f), "utf8");
  return out;
}

const inbox = {
  "Inbox/Capture here.md": "# Capture here\n",
  "Inbox/Bench idea.md": "---\nmedia_engine: idea\nbrand: FitWithJim\n---\n# Bench idea\nOpen on the bar.",
  "Inbox/Voice.md": "---\nmedia_engine: brand-context\nbrand: FitWithJim\n---\nNo hype.",
  "Inbox/Private diary.md": "---\nbrand: FitWithJim\n---\nA capture that did not opt in.",
};
async function freshVault(extra: Record<string, string> = {}) {
  const vault = await mkdtemp(join(tmpdir(), "vault-"));
  await mkdir(join(vault, ".obsidian"), { recursive: true });
  await mkdir(join(vault, "Inbox"), { recursive: true });
  for (const [p, raw] of Object.entries({ ...inbox, ...extra })) { await mkdir(join(vault, p, ".."), { recursive: true }); await writeFile(join(vault, p), raw); }
  return vault;
}
let keyN = 0;
const opts = (vault: string, extra = {}) => ({ vaultDir: vault, vaultName: "Test", log: () => {}, newKey: () => "note:00000000-0000-4000-8000-" + String(++keyN).padStart(12, "0"), ...extra });

test("syncs both ways without touching Inbox, and an unchanged rerun makes zero database writes and zero file changes", async () => {
  const vault = await freshVault();
  try {
    const { db, calls, records } = fakeDb();
    const first = await runVaultSync(db, opts(vault));
    assert.equal(first.failed, false);
    assert.deepEqual([...records.values()].map(r => r.vault_path).sort(), ["Inbox/Bench idea.md", "Inbox/Voice.md"]);
    assert.deepEqual(await files(vault), [
      "Inbox/Bench idea.md", "Inbox/Capture here.md", "Inbox/Private diary.md", "Inbox/Voice.md",
      "Media Engine/Brands/FitWithJim.md",
      "Media Engine/Decisions/2026-12-03 Rack pull.md",
      "Media Engine/Inbox imports.md",
      "Media Engine/Production reviews/2026-12-04 Rack pull - Revision requested.md",
      "Media Engine/Research/Competitor observations - FitWithJim.md",
      "Media Engine/Research/Squat 3 cues.md",
    ]);
    for (const [p, raw] of Object.entries(inbox)) assert.equal(await readFile(join(vault, p), "utf8"), raw);
    const report = await readFile(join(vault, "Media Engine/Inbox imports.md"), "utf8");
    assert.doesNotMatch(report, /Private diary/, "personal Inbox file names are not exported");
    assert.match(report, /not opted in \(not read further, not listed\):\*\* 2/);
    assert.match(await readFile(join(vault, "Media Engine/Brands/FitWithJim.md"), "utf8"), /\[\[Inbox\/Voice\|Voice\]\]/);

    const researchPath = join(vault, "Media Engine/Research/Squat 3 cues.md");
    await writeFile(researchPath, (await readFile(researchPath, "utf8")).replace("\n---\n", "\naliases:\n  - Squat cues\nnested:\n  rating: 4\n---\n") + "\nTry this on Thursday.\n");
    const before = await snapshot(vault), writes = calls.writes, importsBefore = calls.imports.length;
    const again = await runVaultSync(db, opts(vault));
    assert.equal(again.written, 0);
    assert.equal(again.planned.length, 0);
    assert.equal(calls.writes, writes, "no database writes");
    assert.equal(calls.imports.length, importsBefore, "unchanged notes are not even sent");
    assert.deepEqual(await snapshot(vault), before, "no file changes, not even mtimes");
  } finally { await rm(vault, { recursive: true, force: true }); }
});

test("dry run plans without importing, withdrawing, writing files or creating a lock", async () => {
  const vault = await freshVault();
  try {
    const { db, calls } = fakeDb();
    const lines: string[] = [];
    const dry = await runVaultSync(db, { ...opts(vault), dryRun: true, log: (l: string) => lines.push(l) });
    assert.equal(dry.dryRun, true);
    assert.equal(dry.completed.length, 0);
    assert.equal(calls.imports.length + calls.withdrawals.length + calls.writes, 0);
    assert.deepEqual(await files(vault), Object.keys(inbox).sort());
    assert.ok(dry.planned.some(a => a.area === "import" && a.action === "create"));
    assert.ok(dry.planned.some(a => a.area === "vault"));
    assert.ok(lines.filter(l => /create|update|withdraw/.test(l)).every(l => l.startsWith("[dry run] would ") || l.startsWith("Dry run:")));
    assert.match(lines.at(-1)!, /Nothing was imported, withdrawn or written/);
    await runVaultSync(db, opts(vault));
    await rm(join(vault, "Inbox/Voice.md"));
    const snap = await snapshot(vault), w = calls.writes;
    const planned = await runVaultSync(db, { ...opts(vault), dryRun: true });
    assert.deepEqual(planned.planned.filter(a => a.area === "withdraw").map(a => a.target), ["Inbox/Voice.md"]);
    assert.equal(calls.writes, w);
    assert.deepEqual(await snapshot(vault), snap);
  } finally { await rm(vault, { recursive: true, force: true }); }
});

test("renaming an Inbox note keeps its identity and draft instead of creating a duplicate", async () => {
  const vault = await freshVault();
  try {
    const { db, records, items } = fakeDb();
    await runVaultSync(db, opts(vault));
    const original = [...records.values()].find(r => r.vault_path === "Inbox/Bench idea.md")!;
    await mkdir(join(vault, "Inbox/Ideas"));
    await rename(join(vault, "Inbox/Bench idea.md"), join(vault, "Inbox/Ideas/Bench press idea.md"));
    const result = await runVaultSync(db, opts(vault));
    assert.equal(result.failed, false);
    assert.deepEqual(result.completed.filter(a => a.area !== "vault").map(a => a.action), ["renamed"]);
    assert.equal(records.size, 2);
    assert.equal(items.size, 1, "still one draft");
    const moved = records.get(original.note_key)!;
    assert.equal(moved.vault_path, "Inbox/Ideas/Bench press idea.md");
    assert.equal(moved.content_item_id, original.content_item_id);
    // Rename plus edit in one step: an explicit id keeps identity.
    await writeFile(join(vault, "Inbox/Pinned.md"), "---\nmedia_engine: idea\nbrand: FitWithJim\nmedia_engine_note_id: fwj-7\n---\nFirst");
    await runVaultSync(db, opts(vault));
    const pinned = [...records.values()].find(r => r.explicit_id === "fwj-7")!;
    await rm(join(vault, "Inbox/Pinned.md"));
    await writeFile(join(vault, "Inbox/Pinned renamed.md"), "---\nmedia_engine: idea\nbrand: FitWithJim\nmedia_engine_note_id: fwj-7\n---\nSecond");
    await runVaultSync(db, opts(vault));
    assert.equal(records.get(pinned.note_key)!.vault_path, "Inbox/Pinned renamed.md");
    assert.equal([...records.values()].filter(r => !r.withdrawn_at).length, 3);
  } finally { await rm(vault, { recursive: true, force: true }); }
});

test("ambiguous renames and duplicate explicit ids are blocked, not guessed", async () => {
  const vault = await freshVault({ "Inbox/Twin A.md": "---\nmedia_engine: brand-context\nbrand: FitWithJim\n---\nSame words", "Inbox/Twin B.md": "---\nmedia_engine: brand-context\nbrand: FitWithJim\n---\nSame words" });
  try {
    const { db, records } = fakeDb();
    await runVaultSync(db, opts(vault));
    // Both identical notes disappear and one identical note appears elsewhere: which one was renamed is unknowable.
    await rm(join(vault, "Inbox/Twin A.md")); await rm(join(vault, "Inbox/Twin B.md"));
    await writeFile(join(vault, "Inbox/Twin moved.md"), "---\nmedia_engine: brand-context\nbrand: FitWithJim\n---\nSame words");
    const ambiguous = await runVaultSync(db, opts(vault));
    assert.ok(ambiguous.failures.some(f => f.target === "Inbox/Twin moved.md" && /cannot tell which/.test(f.detail ?? "")));
    assert.equal(ambiguous.completed.filter(a => a.area === "withdraw").length, 0, "candidates are not withdrawn while ambiguous");
    await writeFile(join(vault, "Inbox/A.md"), "---\nmedia_engine: idea\nbrand: FitWithJim\nmedia_engine_note_id: same\n---\nA");
    await writeFile(join(vault, "Inbox/B.md"), "---\nmedia_engine: idea\nbrand: FitWithJim\nmedia_engine_note_id: same\n---\nB");
    const dup = await runVaultSync(db, opts(vault));
    assert.deepEqual(dup.failures.filter(f => /Duplicate media_engine_note_id/.test(f.detail ?? "")).map(f => f.target).sort(), ["Inbox/A.md", "Inbox/B.md"]);
    assert.ok(![...records.values()].some(r => r.explicit_id === "same"));
  } finally { await rm(vault, { recursive: true, force: true }); }
});

test("withdrawing consent removes context from future planning but keeps progressed work", async () => {
  const vault = await freshVault({ "Inbox/Old idea.md": "---\nmedia_engine: idea\nbrand: FitWithJim\n---\nOld" });
  try {
    const { db, records, items } = fakeDb();
    await runVaultSync(db, opts(vault));
    const voice = [...records.values()].find(r => r.vault_path === "Inbox/Voice.md")!;
    const bench = [...records.values()].find(r => r.vault_path === "Inbox/Bench idea.md")!;
    items.set(bench.content_item_id!, "script"); // progressed beyond idea
    await writeFile(join(vault, "Inbox/Voice.md"), "---\nmedia_engine: withdrawn\nbrand: FitWithJim\n---\nNo hype.");
    await writeFile(join(vault, "Inbox/Bench idea.md"), "---\nbrand: FitWithJim\n---\n# Bench idea\nOpen on the bar.");
    await rm(join(vault, "Inbox/Old idea.md"));
    const result = await runVaultSync(db, { ...opts(vault), confirmWithdrawals: true });
    assert.deepEqual(result.completed.filter(a => a.area === "withdraw").map(a => a.detail?.split(",")[0]).sort(), ["deleted", "explicit", "opt_out"]);
    assert.equal(records.get(voice.note_key)!.body, "");
    assert.equal([...records.values()].filter(r => !r.withdrawn_at && r.kind === "brand_context").length, 0);
    assert.equal(items.get(bench.content_item_id!), "script", "progressed draft kept");
    assert.ok([...items.values()].includes("archived"), "untouched idea archived, not deleted");
    assert.doesNotMatch(await readFile(join(vault, "Media Engine/Brands/FitWithJim.md"), "utf8"), /Inbox\/Voice/);
    await writeFile(join(vault, "Inbox/Voice.md"), "---\nmedia_engine: brand-context\nbrand: FitWithJim\n---\nNo hype.");
    const back = await runVaultSync(db, opts(vault));
    assert.deepEqual(back.completed.filter(a => a.area === "import").map(a => a.action), ["reactivated"]);
    assert.equal(records.get(voice.note_key)!.withdrawn_at, null);
  } finally { await rm(vault, { recursive: true, force: true }); }
});

test("an unknown brand does not withdraw consent, and a wrong or emptied vault cannot mass-withdraw", async () => {
  const vault = await freshVault({ "Inbox/C.md": "---\nmedia_engine: brand-context\nbrand: FitWithJim\n---\nC", "Inbox/D.md": "---\nmedia_engine: brand-context\nbrand: FitWithJim\n---\nD" });
  try {
    const { db, records } = fakeDb();
    await runVaultSync(db, opts(vault));
    await writeFile(join(vault, "Inbox/Voice.md"), "---\nmedia_engine: brand-context\nbrand: Typo Brand\n---\nNo hype.");
    const kept = await runVaultSync(db, opts(vault));
    assert.equal(kept.completed.filter(a => a.area === "withdraw").length, 0);
    assert.ok(kept.failures.some(f => /Unknown brand/.test(f.detail ?? "")));
    for (const f of ["Inbox/Bench idea.md", "Inbox/C.md", "Inbox/D.md", "Inbox/Voice.md"]) await rm(join(vault, f));
    const held = await runVaultSync(db, opts(vault));
    assert.equal(held.failed, true);
    assert.ok(held.failures.some(f => f.action === "hold"));
    assert.equal([...records.values()].filter(r => !r.withdrawn_at).length, 4);
    await rm(join(vault, "Inbox"), { recursive: true });
    await runVaultSync(db, { ...opts(vault), confirmWithdrawals: true });
    assert.equal([...records.values()].filter(r => !r.withdrawn_at).length, 4, "no Inbox folder: nothing withdrawn");
  } finally { await rm(vault, { recursive: true, force: true }); }
});

test("symbolic links are never followed for reading or writing", async () => {
  const vault = await freshVault();
  const outside = await mkdtemp(join(tmpdir(), "outside-"));
  const extra: string[] = [];
  try {
    await writeFile(join(outside, "secret.md"), "---\nmedia_engine: brand-context\nbrand: FitWithJim\n---\nSECRET TOKEN");
    await symlink(join(outside, "secret.md"), join(vault, "Inbox/Linked.md"));
    await symlink(outside, join(vault, "Inbox/Linked folder"));
    const { db, calls } = fakeDb();
    const lines: string[] = [];
    await runVaultSync(db, { ...opts(vault), log: (l: string) => lines.push(l) });
    assert.ok(!calls.imports.some(a => a.note_body.includes("SECRET")));
    assert.ok(lines.some(l => l.includes("skipped symbolic link Inbox/Linked.md")));
    const vault2 = await freshVault(); extra.push(vault2);
    await symlink(outside, join(vault2, "Media Engine"));
    await assert.rejects(runVaultSync(fakeDb().db, opts(vault2)), /symbolic link/);
    assert.deepEqual(await readdir(outside), ["secret.md"]);
    const vault3 = await freshVault(); extra.push(vault3);
    await mkdir(join(vault3, "Media Engine"));
    await symlink(outside, join(vault3, "Media Engine/Research"));
    await assert.rejects(runVaultSync(fakeDb().db, opts(vault3)), /symbolic link/);
    assert.deepEqual(await readdir(outside), ["secret.md"]);
  } finally {
    for (const d of [vault, outside, ...extra]) await rm(d, { recursive: true, force: true });
  }
});

test("traversal, wrong vault paths and concurrent runs are refused", async () => {
  assert.throws(() => managedPath("Media Engine/../Inbox/x.md"), /outside/);
  assert.throws(() => managedPath("Media Engine/./x.md"), /outside/);
  assert.throws(() => managedPath("/etc/passwd.md"), /Unsafe/);
  assert.throws(() => managedPath("Media Engine\\..\\x.md"), /Unsafe/);
  assert.equal(managedPath("Media Engine/Research/a.md"), "Media Engine/Research/a.md");
  const notVault = await mkdtemp(join(tmpdir(), "not-vault-"));
  await assert.rejects(runVaultSync(fakeDb().db, { vaultDir: notVault, vaultName: "T", log: () => {} }), /does not look like an Obsidian vault/);
  await assert.rejects(runVaultSync(fakeDb().db, { vaultDir: join(notVault, "missing"), vaultName: "T", log: () => {} }), /does not exist/);
  await rm(notVault, { recursive: true });
  const vault = await freshVault();
  try {
    await mkdir(join(vault, "Media Engine"));
    await writeFile(join(vault, "Media Engine/.media-engine-sync.lock"), "{}");
    await assert.rejects(runVaultSync(fakeDb().db, opts(vault)), /Another sync is running/);
  } finally { await rm(vault, { recursive: true, force: true }); }
});

test("an existing personal file is never overwritten by a new managed note", async () => {
  const vault = await freshVault();
  try {
    await mkdir(join(vault, "Media Engine/Research"), { recursive: true });
    await writeFile(join(vault, "Media Engine/Research/Squat 3 cues.md"), "My own note with the same name.");
    await writeFile(join(vault, "Media Engine/Research/Squat 3 cues (r1).md"), "And another.");
    await runVaultSync(fakeDb().db, opts(vault));
    assert.equal(await readFile(join(vault, "Media Engine/Research/Squat 3 cues.md"), "utf8"), "My own note with the same name.");
    assert.equal(await readFile(join(vault, "Media Engine/Research/Squat 3 cues (r1).md"), "utf8"), "And another.");
    assert.ok((await files(vault)).includes("Media Engine/Research/Squat 3 cues (r1-2).md"));
  } finally { await rm(vault, { recursive: true, force: true }); }
});

test("renamed and moved managed notes keep their identity and copies are not duplicated", async () => {
  const vault = await freshVault();
  try {
    const { db, tables } = fakeDb();
    await runVaultSync(db, opts(vault));
    await mkdir(join(vault, "Media Engine/Archive"), { recursive: true });
    await rename(join(vault, "Media Engine/Research/Squat 3 cues.md"), join(vault, "Media Engine/Archive/My squat note.md"));
    await cp(join(vault, "Media Engine/Brands/FitWithJim.md"), join(vault, "Media Engine/Brands/FitWithJim copy.md"));
    tables.research_library = [{ ...(tables.research_library[0] as object), hook: "Updated hook" }];
    const result = await runVaultSync(db, opts(vault));
    assert.equal(result.written, 1);
    assert.deepEqual(result.duplicates, ["Media Engine/Brands/FitWithJim copy.md", "Media Engine/Brands/FitWithJim.md"]);
    assert.match(await readFile(join(vault, "Media Engine/Archive/My squat note.md"), "utf8"), /Updated hook/);
    assert.ok(!(await files(vault)).includes("Media Engine/Research/Squat 3 cues.md"));
  } finally { await rm(vault, { recursive: true, force: true }); }
});

test("a hand edit inside the managed block is kept and reported", async () => {
  const vault = await freshVault();
  try {
    const { db, tables } = fakeDb();
    await runVaultSync(db, opts(vault));
    const path = join(vault, "Media Engine/Research/Squat 3 cues.md");
    const edited = (await readFile(path, "utf8")).replace("Fast cuts", "Fast cuts (I counted 14)");
    await writeFile(path, edited);
    tables.research_library = [{ ...(tables.research_library[0] as object), hook: "Updated hook" }];
    const result = await runVaultSync(db, opts(vault));
    assert.deepEqual(result.conflicts, ["Media Engine/Research/Squat 3 cues.md"]);
    assert.equal(await readFile(path, "utf8"), edited);
    await runVaultSync(db, { ...opts(vault), overwriteConflicts: true });
    assert.match(await readFile(path, "utf8"), /Updated hook/);
  } finally { await rm(vault, { recursive: true, force: true }); }
});

test("a failed import or interrupted run recovers on the next sync", async () => {
  const vault = await freshVault();
  try {
    const failing = fakeDb({ failOn: "Inbox/Voice.md" });
    const first = await runVaultSync(failing.db, opts(vault));
    assert.equal(first.failed, true);
    assert.match(await readFile(join(vault, "Media Engine/Inbox imports.md"), "utf8"), /Voice\]\] \| failed \| .*network down/);
    await writeFile(join(vault, "Media Engine/Research/.media-engine-tmp-999-x.md"), "partial");
    await rm(join(vault, "Media Engine/Decisions/2026-12-03 Rack pull.md"));
    const healthy = fakeDb();
    const second = await runVaultSync(healthy.db, opts(vault));
    assert.equal(second.failed, false);
    assert.match(await readFile(join(vault, "Media Engine/Inbox imports.md"), "utf8"), /Voice\]\] \| imported/);
    assert.ok((await files(vault)).includes("Media Engine/Decisions/2026-12-03 Rack pull.md"));
    const settled = await runVaultSync(healthy.db, opts(vault));
    assert.equal(settled.written, 0);
  } finally { await rm(vault, { recursive: true, force: true }); }
});

test("only a missing optional table is tolerated; auth, network and schema failures stop the sync", async () => {
  const vault = await freshVault();
  try {
    const missing = await runVaultSync(fakeDb({ missing: ["vault_notes", "production_reviews", "production_jobs", "creative_revisions"] }).db, opts(vault));
    assert.equal(missing.completed.filter(a => a.area === "import").length, 0);
    assert.match(await readFile(join(vault, "Media Engine/Inbox imports.md"), "utf8"), /Import is unavailable/);
    for (const failure of ["auth", "network", "schema", "permission"] as const) {
      const db = fakeDb({ failTable: { table: "production_reviews", error: new SupabaseRequestError(failure, "production_reviews", "boom") } }).db;
      await assert.rejects(runVaultSync(db, opts(vault)), (e: unknown) => e instanceof SupabaseRequestError && e.failure === failure);
    }
  } finally { await rm(vault, { recursive: true, force: true }); }
});

test("rollback withdraws imports and removes only unannotated generated notes", async () => {
  const vault = await freshVault();
  try {
    const { db, records } = fakeDb();
    await runVaultSync(db, opts(vault));
    const annotated = join(vault, "Media Engine/Research/Squat 3 cues.md");
    await writeFile(annotated, (await readFile(annotated, "utf8")) + "\nMy own observation.\n");
    const plan = await rollbackVaultSync(db, { vaultDir: vault, log: () => {} });
    assert.equal(plan.applied, false);
    assert.equal([...records.values()].filter(r => !r.withdrawn_at).length, 2, "plan changes nothing");
    assert.ok(plan.keep.includes("Media Engine/Research/Squat 3 cues.md"));
    await rollbackVaultSync(db, { vaultDir: vault, apply: true, log: () => {} });
    assert.equal([...records.values()].filter(r => !r.withdrawn_at).length, 0);
    const left = await files(vault);
    assert.ok(left.includes("Media Engine/Research/Squat 3 cues.md"), "annotated note kept");
    assert.ok(!left.includes("Media Engine/Brands/FitWithJim.md"), "unannotated generated note removed");
    for (const [p, raw] of Object.entries(inbox)) assert.equal(await readFile(join(vault, p), "utf8"), raw);
  } finally { await rm(vault, { recursive: true, force: true }); }
});
