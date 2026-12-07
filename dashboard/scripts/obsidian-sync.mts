// Two-way sync with the Obsidian vault.
//   Inbox/**.md  -> draft content ideas or brand context (opt-in only)
//   Supabase     -> "Media Engine/" notes: research, decisions, production reviews, brands
//
// Authentication, least privilege first:
//   MEDIA_ENGINE_SYNC_TOKEN       revocable, owner-scoped token (create with create_vault_sync_token). Required in CI.
//   MEDIA_ENGINE_EMAIL/PASSWORD   your own session, local runs only.
//
//   node --experimental-strip-types scripts/obsidian-sync.mts --vault <dir> [--dry-run] [--default-brand <name>]
//        [--import-only|--export-only] [--overwrite-conflicts] [--confirm-withdrawals] [--break-stale-lock]
//        [--rollback [--apply]]
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { parseArgs } from "node:util";
import { classifySupabaseError, SupabaseRequestError } from "../src/lib/supabase-errors.ts";
import { rollbackVaultSync, runVaultSync, type SyncSource } from "../src/lib/vault-sync.ts";

const { values: args } = parseArgs({ options: {
  vault: { type: "string" }, "vault-name": { type: "string" }, "default-brand": { type: "string" },
  "dry-run": { type: "boolean", default: false }, "export-only": { type: "boolean", default: false }, "import-only": { type: "boolean", default: false },
  "overwrite-conflicts": { type: "boolean", default: false }, "confirm-withdrawals": { type: "boolean", default: false },
  "break-stale-lock": { type: "boolean", default: false }, rollback: { type: "boolean", default: false }, apply: { type: "boolean", default: false },
} });
const env = process.env;
const vaultDir = args.vault ?? env.OBSIDIAN_VAULT_DIR;
const vaultName = args["vault-name"] ?? env.OBSIDIAN_VAULT_NAME ?? "Media Engine Brain";
const defaultBrand = args["default-brand"] ?? env.OBSIDIAN_DEFAULT_BRAND ?? undefined;
const url = env.NEXT_PUBLIC_SUPABASE_URL, key = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const token = env.MEDIA_ENGINE_SYNC_TOKEN, email = env.MEDIA_ENGINE_EMAIL, password = env.MEDIA_ENGINE_PASSWORD;
const inCloud = env.GITHUB_ACTIONS === "true" || env.CI === "true";

// Cloud runs stay dry runs until scoped authentication is verified and writes are explicitly enabled.
let dryRun = args["dry-run"];
if (inCloud && env.MEDIA_ENGINE_SYNC_WRITE_ENABLED !== "true" && !dryRun) {
  console.log("Cloud write mode is not enabled (MEDIA_ENGINE_SYNC_WRITE_ENABLED is not 'true'): running as a dry run.");
  dryRun = true;
}
if (inCloud && (email || password)) { console.error("Refusing account-password authentication in CI. Use MEDIA_ENGINE_SYNC_TOKEN."); process.exit(2); }
if (inCloud && !token) { console.error("MEDIA_ENGINE_SYNC_TOKEN is required in CI."); process.exit(2); }
const missing = Object.entries({
  "--vault or OBSIDIAN_VAULT_DIR": vaultDir, NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: key,
  "MEDIA_ENGINE_SYNC_TOKEN or MEDIA_ENGINE_EMAIL and MEDIA_ENGINE_PASSWORD": token || (email && password),
}).filter(([, v]) => !v).map(([k]) => k);
if (missing.length) { console.error("Missing " + missing.join(", ")); process.exit(2); }

const supabase = createClient(url!, key!, { auth: { persistSession: false, autoRefreshToken: false } });
function fail(target: string, error: { code?: string; message?: string; details?: string } | null, status?: number): never {
  throw new SupabaseRequestError(classifySupabaseError(error, status), target, error?.message ?? "");
}

function sessionSource(client: SupabaseClient): SyncSource {
  return {
    async rows<T>(table: string, columns: string) {
      const out: T[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error, status } = await client.from(table).select(columns).order(columns.split(",")[0]).range(from, from + 999);
        if (error) fail(table, error, status);
        out.push(...(data as T[]));
        if (!data || data.length < 1000) return out;
      }
    },
    async importNote(note) {
      const { data, error, status } = await client.rpc("import_vault_note", note);
      if (error) fail("import_vault_note", error, status);
      return data;
    },
    async withdrawNote(note) {
      const { data, error, status } = await client.rpc("withdraw_vault_note", note);
      if (error) fail("withdraw_vault_note", error, status);
      return data;
    },
  };
}

function tokenSource(client: SupabaseClient, syncToken: string): SyncSource {
  let cache: Promise<Record<string, unknown[]>> | null = null;
  const load = () => (cache ??= (async () => {
    const { data, error, status } = await client.rpc("vault_sync_export", { sync_token: syncToken });
    if (error) fail("vault_sync_export", error, status);
    return data as Record<string, unknown[]>;
  })());
  return {
    async rows<T>(table: string) {
      const data = await load();
      if (!(table in data)) throw new SupabaseRequestError("missing_relation", table, "not part of the sync export");
      return data[table] as T[];
    },
    async importNote(note) {
      const { data, error, status } = await client.rpc("vault_sync_import", { sync_token: syncToken, ...note });
      if (error) fail("vault_sync_import", error, status);
      return data;
    },
    async withdrawNote(note) {
      const { data, error, status } = await client.rpc("vault_sync_withdraw", { sync_token: syncToken, ...note });
      if (error) fail("vault_sync_withdraw", error, status);
      return data;
    },
    refresh() { cache = null; },
  };
}

let source: SyncSource;
if (token) {
  source = tokenSource(supabase, token);
  console.log("Authenticated with a scoped sync token (export, import and withdraw only).");
} else {
  const signIn = await supabase.auth.signInWithPassword({ email: email!, password: password! });
  if (signIn.error) { console.error("Sign-in failed: " + signIn.error.message); process.exit(1); }
  source = sessionSource(supabase);
  console.log("Authenticated with your own session (local run).");
}

try {
  if (args.rollback) {
    const plan = await rollbackVaultSync(source, { vaultDir: vaultDir!, apply: args.apply && !dryRun });
    console.log((plan.applied ? "Rolled back: " : "Rollback plan only (rerun with --rollback --apply to perform it): ")
      + plan.withdraw.length + " imported notes to withdraw, " + plan.remove.length + " unannotated generated notes to remove, " + plan.keep.length + " annotated notes kept.");
  } else {
    const sync = await runVaultSync(source, {
      vaultDir: vaultDir!, vaultName, defaultBrand, dryRun, importOnly: args["import-only"], exportOnly: args["export-only"],
      overwriteConflicts: args["overwrite-conflicts"], confirmWithdrawals: args["confirm-withdrawals"], breakStaleLock: args["break-stale-lock"],
    });
    for (const f of sync.failures) console.error("problem: " + f.action + " " + f.target + (f.detail ? " — " + f.detail : ""));
    if (sync.failed) process.exitCode = 1;
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
} finally {
  // Local scope: ending this script must not revoke the owner's other sessions (browser, other devices).
  if (!token) await supabase.auth.signOut({ scope: "local" });
}
