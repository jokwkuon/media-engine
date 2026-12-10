import assert from "node:assert/strict";
import test from "node:test";
import { BLOCK_END, BLOCK_START, classifyInboxNote, decisionNote, hasPersonalContent, importReport, mergeManagedNote, obsidianLink, parseNote, researchNote, safeFileName } from "../src/lib/vault.ts";

const brands = [{ id: "b1", name: "FitWithJim" }, { id: "b2", name: "DailyGym" }];
const classify = (path: string, raw: string, defaultBrand?: string) => classifyInboxNote({ path, raw, brands, defaultBrand, vaultName: "Media Engine Brain" });

test("parses frontmatter scalars and lists", () => {
  const { frontmatter, body } = parseNote("---\nbrand: \"[[FitWithJim]]\"\ntags:\n  - brand-context\n  - gym\nformat: [a, b]\n---\n# Hi\ntext");
  assert.equal(frontmatter.brand, "[[FitWithJim]]");
  assert.deepEqual(frontmatter.tags, ["brand-context", "gym"]);
  assert.deepEqual(frontmatter.format, ["a", "b"]);
  assert.equal(body, "# Hi\ntext");
});

test("imports only notes that opt in", () => {
  const idea = classify("Inbox/Bench idea.md", "---\nmedia_engine: idea\nbrand: fit with jim\nformat: short video\n---\n# Bench in 3 cues\nOpen on the bar.");
  assert.ok(!("skipped" in idea));
  assert.equal(idea.kind, "content_idea");
  assert.equal(idea.brandId, "b1");
  assert.equal(idea.title, "Bench in 3 cues");
  assert.equal(idea.body, "Open on the bar.");
  assert.equal(idea.format, "short_video");
  assert.equal(idea.link, "obsidian://open?vault=Media%20Engine%20Brain&file=Inbox%2FBench%20idea");
  const context = classify("Inbox/Voice.md", "---\nbrand: \"[[DailyGym]]\"\n---\nNo hype words. #media-engine/brand-context");
  assert.ok(!("skipped" in context) && context.kind === "brand_context" && context.brandId === "b2" && context.title === "Voice");
  const typed = classify("Inbox/sub/Tone.md", "---\nmedia_engine: brand-context\n---\nCalm.", "DailyGym");
  assert.ok(!("skipped" in typed) && typed.kind === "brand_context" && typed.brandId === "b2");
  const tagged = classify("Inbox/t.md", "---\ntags: [media-engine/idea]\nbrand: DailyGym\n---\nx");
  assert.ok(!("skipped" in tagged) && tagged.kind === "content_idea");
});

test("skips notes that did not opt in", () => {
  assert.equal((classify("Inbox/Research.md", "---\nbrand: DailyGym\n---\nA research capture.") as { skipped: string }).skipped, "Not opted in");
  assert.equal((classify("Inbox/r.md", "---\nbrand: DailyGym\ntype: brand-context\n---\n#brand-context") as { skipped: string }).skipped, "Not opted in");
  assert.equal((classify("Inbox/x.md", "---\nmedia_engine: ignore\nbrand: DailyGym\n---\nx") as { skipped: string }).skipped, "Unrecognized media_engine value");
  assert.ok("skipped" in classify("Inbox/Capture here.md", "---\nmedia_engine: idea\n---\n# Capture here", "FitWithJim"));
  assert.match((classify("Inbox/x.md", "---\nmedia_engine: idea\n---\nno brand") as { skipped: string }).skipped, /No brand/);
  assert.match((classify("Inbox/x.md", "---\nmedia_engine: idea\nbrand: Nope\n---\nx") as { skipped: string }).skipped, /Unknown brand: Nope/);
  assert.ok("skipped" in classify("Research/x.md", "---\nmedia_engine: idea\nbrand: DailyGym\n---\nx"));
});

test("hash changes with the note and stays stable otherwise", () => {
  const a = classify("Inbox/a.md", "---\nmedia_engine: idea\nbrand: DailyGym\n---\none") as { sha256: string };
  assert.equal(a.sha256, (classify("Inbox/a.md", "---\nmedia_engine: idea\nbrand: DailyGym\n---\none") as { sha256: string }).sha256);
  assert.notEqual(a.sha256, (classify("Inbox/a.md", "---\nmedia_engine: idea\nbrand: DailyGym\n---\ntwo") as { sha256: string }).sha256);
});

const research = { id: "r1", brand_id: "b1", kind: "post", title: "Squat | tips", platform: "tiktok", creator: null, niche: "", source: "Volume snapshot", source_url: "https://example.test/p", reach_label: null, likes_label: "12K", relative_label: null, metric_basis: null, description: "Fast cuts", hook: "Stop doing this", beats: ["One", 2], saved: false, observed_at: "2026-12-01T10:00:00Z" };

test("managed notes keep personal edits and are idempotent", () => {
  const note = researchNote(research, "FitWithJim");
  const created = mergeManagedNote(null, note).text;
  assert.match(created, /media_engine_id: "research:r1"/);
  assert.match(created, /media_engine_brand: "\[\[FitWithJim\]\]"/);
  assert.match(created, /\*\*Creator:\*\* unknown/);
  assert.match(created, /## My notes/);
  assert.equal(mergeManagedNote(created, note).text, created);
  const edited = created + "\nMy own thought.\n";
  const refreshed = mergeManagedNote(edited, researchNote({ ...research, hook: "New hook" }, "FitWithJim"));
  assert.equal(refreshed.conflict, false);
  assert.match(refreshed.text, /My own thought\./);
  assert.match(refreshed.text, /New hook/);
  assert.doesNotMatch(refreshed.text, /Stop doing this/);
  assert.equal(refreshed.text.split(BLOCK_START).length, 2);
  const noMarkers = mergeManagedNote("---\nmedia_engine_id: \"research:r1\"\n---\nJust mine.", note).text;
  assert.match(noMarkers, /Just mine\./);
  assert.ok(noMarkers.includes(BLOCK_END));
});

test("complex personal properties survive byte for byte", () => {
  const note = researchNote(research, "FitWithJim");
  const created = mergeManagedNote(null, note).text;
  const personal = [
    "aliases:", "  - Squat cues", "  - \"Squat: 3 cues\"",
    "status: reviewing",
    "related: [\"[[Production memory]]\", \"[[Reference capture]]\"]",
    "rating: 4.5", "done: false", "created: 2026-12-06T18:58:00",
    "summary: >-", "  Folded text that spans", "  two lines: with a colon.",
    "nested:", "  owner: goat", "  scores:", "    hook: 3",
    "# a YAML comment",
  ].join("\n");
  const withPersonal = created.replace(/\n---\n/, "\n" + personal + "\n---\n");
  const refreshed = mergeManagedNote(withPersonal, researchNote({ ...research, hook: "New hook" }, "FitWithJim")).text;
  assert.ok(refreshed.includes(personal), refreshed);
  assert.match(refreshed, /New hook/);
  assert.equal(mergeManagedNote(refreshed, researchNote({ ...research, hook: "New hook" }, "FitWithJim")).text, refreshed);
  const crlf = withPersonal.replaceAll("\n", "\r\n");
  assert.equal(mergeManagedNote(crlf, note).text, crlf);
});

test("hand edits inside the managed block are reported, not overwritten", () => {
  const note = researchNote(research, "FitWithJim");
  const created = mergeManagedNote(null, note).text;
  const handEdited = created.replace("Fast cuts", "Fast cuts, and I disagree");
  const result = mergeManagedNote(handEdited, researchNote({ ...research, hook: "New hook" }, "FitWithJim"));
  assert.equal(result.conflict, true);
  assert.equal(result.text, handEdited);
  const forced = mergeManagedNote(handEdited, researchNote({ ...research, hook: "New hook" }, "FitWithJim"), { overwriteConflicts: true });
  assert.equal(forced.conflict, false);
  assert.match(forced.text, /New hook/);
  assert.doesNotMatch(forced.text, /I disagree/);
});

test("synced text cannot close the managed block early", () => {
  const merged = mergeManagedNote(null, researchNote({ ...research, description: "x " + BLOCK_END + " y" }, "FitWithJim")).text;
  assert.equal(merged.split(BLOCK_END).length, 2);
});

test("decision notes separate measurements from proposals", () => {
  const note = decisionNote({ id: "d1", brand_id: "b1", content_id: "c1", parent_revision_id: null, calendar_post_id: "p1", initial_planned_date: "2026-12-10", brief: { title: "Rack pull", hook: "H", outline: "O", cta: "C", metric: "Saves", rationale: "R", feasibility: "F" }, evidence: { url: "https://example.test/e", views: null }, created_at: "2026-12-03T00:00:00Z" },
    "FitWithJim", "tiktok @gym3823", { id: "p1", title: "Rack pull", status: "published", planned_date: "2026-12-10", published_at: "2026-12-10T12:00:00Z", post_url: null, views: 1200, likes: null, metrics_observed_at: "2026-12-11T00:00:00Z", metrics_source: "Manual" });
  assert.match(note.block, /Rationale \(proposed\)/);
  assert.match(note.block, /Views at observation:\*\* unknown/);
  assert.match(note.block, /Result \(measured\)/);
  assert.match(note.block, /\*\*Likes:\*\* unknown/);
  assert.match(note.block, /\*\*Views:\*\* 1,200/);
});

test("import report is stable across repeated syncs and never names notes that did not opt in", () => {
  const base = classify("Inbox/a.md", "---\nmedia_engine: idea\nbrand: DailyGym\n---\none");
  assert.ok(!("skipped" in base));
  const state = { path: base.path, title: base.title, brandName: base.brandName, kind: base.kind, state: "active" as const };
  const first = importReport({ notes: [state], notOptedIn: 3, withdrawn: 1, available: true });
  const second = importReport({ notes: [{ ...state }], notOptedIn: 3, withdrawn: 1, available: true });
  assert.equal(first.block, second.block);
  assert.match(first.block, /not opted in \(not read further, not listed\):\*\* 3/);
  assert.match(first.block, /Imported notes withdrawn:\*\* 1/);
  assert.match(importReport({ notes: [], notOptedIn: 0, withdrawn: 0, available: false }).block, /Import is unavailable/);
});

test("consent states: withdrawn, not opted in and unknown brand are distinguished", () => {
  assert.equal((classify("Inbox/w.md", "---\nmedia_engine: withdrawn\nbrand: DailyGym\n---\nx") as { consent: string }).consent, "withdrawn");
  assert.equal((classify("Inbox/n.md", "---\nbrand: DailyGym\n---\nx") as { consent: string }).consent, "none");
  assert.equal((classify("Inbox/u.md", "---\nmedia_engine: idea\nbrand: Nobody\n---\nx") as { consent: string }).consent, "unknown");
  const pinned = classify("Inbox/p.md", "---\nmedia_engine: idea\nbrand: DailyGym\nmedia_engine_note_id: dg-42\n---\nx");
  assert.ok(!("skipped" in pinned) && pinned.explicitId === "dg-42");
});

test("personal content in managed notes is detected for safe rollback", () => {
  const fresh = mergeManagedNote(null, researchNote(research, "FitWithJim")).text;
  assert.equal(hasPersonalContent(fresh), false);
  assert.equal(hasPersonalContent(fresh.replace("- One thing to test in our own footage:", "- One thing to test in our own footage: slow the cut")), true);
  assert.equal(hasPersonalContent(fresh.replace("\n---\n", "\nrating: 5\n---\n")), true);
  assert.equal(hasPersonalContent(fresh.replace("Fast cuts", "Fast cuts!")), true);
});

test("file names are safe on Windows", () => {
  assert.equal(safeFileName('Why? "Bench" vs: squat | #1.'), "Why Bench vs squat 1");
  assert.equal(safeFileName("..."), "Untitled");
  assert.equal(safeFileName("CON"), "CON note");
  assert.ok(safeFileName("word ".repeat(40)).length <= 80);
  assert.equal(obsidianLink("V", "Inbox/a b.md"), "obsidian://open?vault=V&file=Inbox%2Fa%20b");
});
