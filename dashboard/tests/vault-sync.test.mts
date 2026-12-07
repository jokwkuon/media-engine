import assert from "node:assert/strict";
import { cp, mkdtemp, mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { runVaultSync, type SyncSource } from "../src/lib/vault-sync.ts";

const brand = { id: "b1", name: "FitWithJim", niche: "fitness app", audience: "lifters", status: "active", identity: {} };
const tables: Record<string, unknown[]> = {
  brands: [brand],
  research_library: [{ id: "r1", brand_id: "b1", kind: "post", title: "Squat: 3 cues?", platform: "tiktok", creator: "coach", niche: "", source: "Volume snapshot", source_url: "https://example.test/p", reach_label: "1M", likes_label: null, relative_label: null, metric_basis: null, description: "Fast cuts", hook: "Stop", beats: [], saved: true, observed_at: "2026-12-01T00:00:00Z" }],
  competitor_observations: [{ id: "c1", brand_id: "b1", competitor: "Rival", platform: "instagram", post_url: "https://example.test/c", caption: "", views: 10, likes: null, saves: null, outlier_multiple: null, outlier_metric: null, observed_at: "2026-12-02T00:00:00Z", source: "Manual" }],
  creative_revisions: [{ id: "d1", brand_id: "b1", content_id: "x", parent_revision_id: null, calendar_post_id: "p1", initial_planned_date: "2026-12-10", brief: { title: "Rack pull", hook: "H", outline: "O", cta: "C", metric: "Saves" }, evidence: null, created_at: "2026-12-03T00:00:00Z", target_account_id: "a1" }],
  marketing_posts: [{ id: "p1", title: "Rack pull", status: "draft", planned_date: "2026-12-10", published_at: null, post_url: null, views: null, likes: null, metrics_observed_at: null, metrics_source: null }],
  social_accounts: [{ id: "a1", platform: "tiktok", handle: "gym3823" }],
  production_reviews: [{ id: "v1", job_id: "j1", artifact_id: "f1", artifact_sha256: "a".repeat(64), decision: "revise", notes: "Opening is unclear at 0:02.", created_at: "2026-12-04T00:00:00Z" }],
  production_jobs: [{ id: "j1", brand_id: "b1", kind: "video", revision_id: "d1" }],
};

function source(failOn?: string) {
  const imported = new Map<string, { sha: string; status: string }>();
  const db: SyncSource = {
    async rows<T>(table: string) { return (tables[table] ?? []) as T[]; },
    async importNote(args) {
      if (args.note_path === failOn) throw new Error("network down");
      const prior = imported.get(args.note_path);
      const status = !prior ? "created" : prior.sha === args.note_sha256 ? "unchanged" : "updated";
      imported.set(args.note_path, { sha: args.note_sha256, status });
      return { status, contentItemId: args.note_kind === "content_idea" ? "item-" + args.note_path : null };
    },
  };
  return { db, imported };
}

async function files(dir: string, base = dir): Promise<string[]> {
  const out: string[] = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, e.name);
    if (e.isDirectory()) out.push(...await files(full, base)); else out.push(full.slice(base.length + 1).split("\\").join("/"));
  }
  return out.sort();
}

const inbox = {
  "Inbox/Capture here.md": "# Capture here\n",
  "Inbox/Bench idea.md": "---\nmedia_engine: idea\nbrand: FitWithJim\n---\n# Bench idea\nOpen on the bar.",
  "Inbox/Voice.md": "---\nmedia_engine: brand-context\nbrand: FitWithJim\n---\nNo hype.",
  "Inbox/Raw research.md": "---\nbrand: FitWithJim\n---\nA capture that did not opt in.",
};
async function freshVault() {
  const vault = await mkdtemp(join(tmpdir(), "vault-"));
  await mkdir(join(vault, "Inbox"), { recursive: true });
  for (const [p, raw] of Object.entries(inbox)) await writeFile(join(vault, p), raw);
  return vault;
}
const quiet = { vaultName: "Test", log: () => {} };

test("syncs both ways without touching Inbox and settles on a second run", async () => {
  const vault = await freshVault();
  try {
    const { db, imported } = source();
    const first = await runVaultSync(db, { vaultDir: vault, ...quiet });
    assert.equal(first.failed, false);
    assert.deepEqual([...imported.keys()].sort(), ["Inbox/Bench idea.md", "Inbox/Voice.md"]);
    assert.deepEqual(await files(vault), [
      "Inbox/Bench idea.md", "Inbox/Capture here.md", "Inbox/Raw research.md", "Inbox/Voice.md",
      "Media Engine/Brands/FitWithJim.md",
      "Media Engine/Decisions/2026-12-03 Rack pull.md",
      "Media Engine/Inbox imports.md",
      "Media Engine/Production reviews/2026-12-04 Rack pull - Revision requested.md",
      "Media Engine/Research/Competitor observations - FitWithJim.md",
      "Media Engine/Research/Squat 3 cues.md",
    ]);
    for (const [p, raw] of Object.entries(inbox)) assert.equal(await readFile(join(vault, p), "utf8"), raw);
    const report = await readFile(join(vault, "Media Engine/Inbox imports.md"), "utf8");
    assert.match(report, /\[\[Inbox\/Raw research\]\] \| skipped \| Not opted in/);
    const review = await readFile(join(vault, "Media Engine/Production reviews/2026-12-04 Rack pull - Revision requested.md"), "utf8");
    assert.match(review, /\[\[Media Engine\/Decisions\/2026-12-03 Rack pull\|Rack pull\]\]/);

    const researchPath = join(vault, "Media Engine/Research/Squat 3 cues.md");
    await writeFile(researchPath, (await readFile(researchPath, "utf8")).replace("\n---\n", "\naliases:\n  - Squat cues\nnested:\n  rating: 4\n---\n") + "\nTry this on Thursday.\n");
    const personal = await readFile(researchPath, "utf8");
    const again = await runVaultSync(db, { vaultDir: vault, ...quiet });
    assert.equal(again.written, 0);
    assert.equal(imported.get("Inbox/Bench idea.md")?.status, "unchanged");
    assert.equal(await readFile(researchPath, "utf8"), personal);

    await writeFile(join(vault, "Inbox/Bench idea.md"), inbox["Inbox/Bench idea.md"] + "\nNew angle.");
    await runVaultSync(db, { vaultDir: vault, ...quiet });
    assert.equal(imported.get("Inbox/Bench idea.md")?.status, "updated");
  } finally {
    await rm(vault, { recursive: true, force: true });
  }
});

test("renamed and moved notes keep their identity and copies are not duplicated", async () => {
  const vault = await freshVault();
  try {
    const { db } = source();
    await runVaultSync(db, { vaultDir: vault, ...quiet });
    await mkdir(join(vault, "Media Engine/Archive"), { recursive: true });
    await rename(join(vault, "Media Engine/Research/Squat 3 cues.md"), join(vault, "Media Engine/Archive/My squat note.md"));
    await cp(join(vault, "Media Engine/Brands/FitWithJim.md"), join(vault, "Media Engine/Brands/FitWithJim copy.md"));
    tables.research_library = [{ ...(tables.research_library[0] as object), hook: "Updated hook" }];
    const result = await runVaultSync(db, { vaultDir: vault, ...quiet });
    tables.research_library = [{ ...(tables.research_library[0] as object), hook: "Stop" }];
    assert.equal(result.written, 1);
    assert.deepEqual(result.duplicates, ["Media Engine/Brands/FitWithJim copy.md", "Media Engine/Brands/FitWithJim.md"]);
    assert.match(await readFile(join(vault, "Media Engine/Archive/My squat note.md"), "utf8"), /Updated hook/);
    const all = await files(vault);
    assert.ok(!all.includes("Media Engine/Research/Squat 3 cues.md"));
    assert.equal(all.filter(f => f.startsWith("Media Engine/Brands/")).length, 2);
  } finally {
    await rm(vault, { recursive: true, force: true });
  }
});

test("a hand edit inside the managed block is kept and reported", async () => {
  const vault = await freshVault();
  try {
    const { db } = source();
    await runVaultSync(db, { vaultDir: vault, ...quiet });
    const path = join(vault, "Media Engine/Research/Squat 3 cues.md");
    const edited = (await readFile(path, "utf8")).replace("Fast cuts", "Fast cuts (I counted 14)");
    await writeFile(path, edited);
    tables.research_library = [{ ...(tables.research_library[0] as object), hook: "Updated hook" }];
    const result = await runVaultSync(db, { vaultDir: vault, ...quiet });
    assert.deepEqual(result.conflicts, ["Media Engine/Research/Squat 3 cues.md"]);
    assert.equal(await readFile(path, "utf8"), edited);
    await runVaultSync(db, { vaultDir: vault, ...quiet, overwriteConflicts: true });
    tables.research_library = [{ ...(tables.research_library[0] as object), hook: "Stop" }];
    assert.match(await readFile(path, "utf8"), /Updated hook/);
  } finally {
    await rm(vault, { recursive: true, force: true });
  }
});

test("a failed import or interrupted run recovers on the next sync", async () => {
  const vault = await freshVault();
  try {
    const failing = source("Inbox/Voice.md");
    const first = await runVaultSync(failing.db, { vaultDir: vault, ...quiet });
    assert.equal(first.failed, true);
    assert.match(await readFile(join(vault, "Media Engine/Inbox imports.md"), "utf8"), /Voice\]\] \| failed \| network down/);
    // Simulate a crash mid-write: a stray temporary file and a note that was never written.
    await writeFile(join(vault, "Media Engine/Research/.media-engine-999-Squat 3 cues.md"), "partial");
    await rm(join(vault, "Media Engine/Decisions/2026-12-03 Rack pull.md"));
    const second = await runVaultSync(source().db, { vaultDir: vault, ...quiet });
    assert.equal(second.failed, false);
    assert.match(await readFile(join(vault, "Media Engine/Inbox imports.md"), "utf8"), /Voice\]\] \| imported/);
    assert.ok((await files(vault)).includes("Media Engine/Decisions/2026-12-03 Rack pull.md"));
    const settled = await runVaultSync(source().db, { vaultDir: vault, ...quiet });
    assert.equal(settled.written, 0);
  } finally {
    await rm(vault, { recursive: true, force: true });
  }
});
