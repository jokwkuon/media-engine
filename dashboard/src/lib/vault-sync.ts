// Sync engine shared by scripts/obsidian-sync.mts and tests. Node only.
import { mkdir, readFile, readdir, rename, writeFile } from "node:fs/promises";
import { basename, dirname, join, relative, sep } from "node:path";
import { resolveBrandContext } from "./brand-context.ts";
import {
  MANAGED_ROOT, INBOX_ROOT, brandNote, classifyInboxNote, competitorNote, decisionNote, importReport, mergeManagedNote,
  parseNote, researchNote, reviewNote, safeFileName,
  type BrandRow, type CalendarRow, type CompetitorRow, type DecisionRow, type ImportResult, type ManagedNote, type ResearchRow, type ReviewRow,
} from "./vault.ts";

export type SyncSource = {
  /** All rows of a table visible to the signed-in user. Optional tables return [] when unavailable. */
  rows<T>(table: string, columns: string, optional?: boolean): Promise<T[]>;
  importNote(args: Record<string, string>): Promise<{ status: string; contentItemId: string | null }>;
};
export type SyncOptions = { vaultDir: string; vaultName: string; defaultBrand?: string; dryRun?: boolean; importOnly?: boolean; exportOnly?: boolean; overwriteConflicts?: boolean; log?: (line: string) => void };

export async function runVaultSync(db: SyncSource, options: SyncOptions) {
  const { vaultDir, vaultName, defaultBrand, dryRun = false } = options;
  const log = options.log ?? console.log;
  async function walk(dir: string): Promise<string[]> {
    const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
    const nested = await Promise.all(entries.map(e => {
      const full = join(dir, e.name);
      if (e.name.startsWith(".")) return [];
      return e.isDirectory() ? walk(full) : e.name.endsWith(".md") ? [full] : [];
    }));
    return nested.flat();
  }
  const vaultPath = (full: string) => relative(vaultDir, full).split(sep).join("/");

  const brands = await db.rows<BrandRow & { identity: unknown }>("brands", "id,name,niche,audience,status,identity");
  const brandName = (id: string) => brands.find(b => b.id === id)?.name ?? "Unknown brand";

  // ---------- Import: Inbox -> Media Engine ----------
  const results: ImportResult[] = [];
  if (!options.exportOnly) {
    for (const file of (await walk(join(vaultDir, INBOX_ROOT))).sort()) {
      const path = vaultPath(file);
      const note = classifyInboxNote({ path, raw: await readFile(file, "utf8"), brands, defaultBrand, vaultName });
      if ("skipped" in note || dryRun) { results.push("skipped" in note ? note : { ...note, status: "dry run", contentItemId: null }); continue; }
      try {
        const data = await db.importNote({
          note_path: note.path, note_link: note.link, note_kind: note.kind, target_brand: note.brandId,
          note_title: note.title, note_body: note.body, note_sha256: note.sha256, note_format: note.format,
        });
        results.push({ ...note, status: data.status, contentItemId: data.contentItemId ?? null });
      } catch (error) {
        results.push({ ...note, error: error instanceof Error ? error.message : String(error) });
      }
    }
    for (const r of results) log("import " + r.path + ": " + ("skipped" in r ? "skipped (" + r.skipped + ")" : "error" in r ? "FAILED " + r.error : r.status));
  }

  // ---------- Export: Media Engine -> vault ----------
  if (!options.importOnly) {
    const research = await db.rows<ResearchRow>("research_library", "id,brand_id,kind,title,platform,creator,niche,source,source_url,reach_label,likes_label,relative_label,metric_basis,description,hook,beats,saved,observed_at");
    const competitors = await db.rows<CompetitorRow & { brand_id: string }>("competitor_observations", "id,brand_id,competitor,platform,post_url,caption,views,likes,saves,outlier_multiple,outlier_metric,observed_at,source");
    const decisions = await db.rows<DecisionRow & { target_account_id: string }>("creative_revisions", "id,brand_id,content_id,parent_revision_id,calendar_post_id,initial_planned_date,brief,evidence,created_at,target_account_id", true);
    const posts = await db.rows<CalendarRow>("marketing_posts", "id,title,status,planned_date,published_at,post_url,views,likes,metrics_observed_at,metrics_source");
    const accounts = await db.rows<{ id: string; platform: string; handle: string }>("social_accounts", "id,platform,handle");
    const reviews = await db.rows<ReviewRow>("production_reviews", "id,job_id,artifact_id,artifact_sha256,decision,notes,created_at", true);
    const jobs = await db.rows<{ id: string; brand_id: string; kind: string; revision_id: string | null }>("production_jobs", "id,brand_id,kind,revision_id", true);
    const vaultContext = await db.rows<{ brand_id: string; vault_path: string; title: string; kind: string }>("vault_notes", "brand_id,vault_path,title,kind", true);

    // Existing managed notes, found by id so renamed or moved notes keep their place.
    // A copied note shares an id. Neither copy is updated until one is removed, so nothing is overwritten by guesswork.
    const existing = new Map<string, { path: string; raw: string }>();
    const ambiguous = new Map<string, string[]>();
    const taken = new Set<string>();
    for (const file of (await walk(join(vaultDir, MANAGED_ROOT))).sort()) {
      const raw = await readFile(file, "utf8"), id = parseNote(raw).frontmatter.media_engine_id;
      taken.add(vaultPath(file).toLowerCase());
      if (typeof id !== "string" || !id) continue;
      if (existing.has(id)) ambiguous.set(id, [...(ambiguous.get(id) ?? [existing.get(id)!.path]), vaultPath(file)]);
      else existing.set(id, { path: vaultPath(file), raw });
    }
    const duplicates = [...ambiguous.values()].flat();
    for (const paths of ambiguous.values()) log("duplicate media_engine_id in " + paths.join(", ") + "; left unchanged until one copy is removed");
    const paths = new Map<string, string>();
    const place = (note: ManagedNote) => {
      const found = existing.get(note.key)?.path;
      if (found) { paths.set(note.key, found); return found; }
      let candidate = note.folder + "/" + safeFileName(note.title) + ".md";
      if (taken.has(candidate.toLowerCase())) candidate = note.folder + "/" + safeFileName(note.title) + " (" + note.key.split(":").at(-1)!.slice(0, 8) + ").md";
      taken.add(candidate.toLowerCase());
      paths.set(note.key, candidate);
      return candidate;
    };
    const link = (key: string, label: string) => (paths.has(key) ? "[[" + paths.get(key)!.replace(/\.md$/, "") + "|" + label + "]]" : null);
    const account = (id: string) => { const a = accounts.find(x => x.id === id); return a ? a.platform + " @" + a.handle : "unknown"; };

    const notes: ManagedNote[] = [
      ...brands.map(b => brandNote(b, resolveBrandContext(b.name, b.identity), vaultContext.filter(n => n.brand_id === b.id && n.kind === "brand_context").map(n => ({ path: n.vault_path, title: n.title })))),
      ...research.map(r => researchNote(r, brandName(r.brand_id))),
      ...brands.filter(b => competitors.some(c => c.brand_id === b.id)).map(b => competitorNote(b, competitors.filter(c => c.brand_id === b.id))),
      ...decisions.map(d => decisionNote(d, brandName(d.brand_id), account(d.target_account_id), posts.find(p => p.id === d.calendar_post_id))),
    ];
    notes.forEach(place);
    for (const review of reviews) {
      const job = jobs.find(j => j.id === review.job_id);
      const decision = decisions.find(d => d.id === job?.revision_id);
      const title = typeof decision?.brief?.title === "string" ? decision.brief.title : "Production export";
      const note = reviewNote(review, { brand: job ? brandName(job.brand_id) : "Unknown brand", title, jobKind: job?.kind ?? null, decisionLink: decision ? link("decision:" + decision.id, title) : null });
      place(note); notes.push(note);
    }
    if (results.length) { const report = importReport(results); place(report); notes.push(report); }

    let written = 0;
    const conflicts: string[] = [];
    for (const note of notes) {
      const path = paths.get(note.key)!;
      if (!path.startsWith(MANAGED_ROOT + "/")) throw new Error("Refusing to write outside " + MANAGED_ROOT + ": " + path);
      if (ambiguous.has(note.key)) continue;
      const before = existing.get(note.key)?.raw ?? null;
      const merged = mergeManagedNote(before, note, { overwriteConflicts: options.overwriteConflicts });
      if (merged.conflict) { conflicts.push(path); log("conflict " + path + ": the Media Engine block was edited by hand; left unchanged"); continue; }
      if (merged.text === before) continue;
      written++;
      log((before === null ? "create " : "update ") + path);
      if (!dryRun) {
        // Write a hidden temporary file, then rename, so an interrupted run never leaves a half-written note.
        const full = join(vaultDir, ...path.split("/"));
        const temp = join(dirname(full), ".media-engine-" + process.pid + "-" + basename(full));
        await mkdir(dirname(full), { recursive: true });
        await writeFile(temp, merged.text, "utf8");
        await rename(temp, full);
      }
    }
    log((dryRun ? "Dry run: " : "") + written + " of " + notes.length + " managed notes changed" + (conflicts.length ? ", " + conflicts.length + " conflicts" : "") + (duplicates.length ? ", " + duplicates.length + " duplicates ignored" : "") + ".");
    return { results, conflicts, duplicates, written, failed: results.some(r => "error" in r) };
  }
  return { results, conflicts: [] as string[], duplicates: [] as string[], written: 0, failed: results.some(r => "error" in r) };
}
