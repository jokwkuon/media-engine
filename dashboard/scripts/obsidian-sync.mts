// Two-way sync with the Obsidian vault.
//   Inbox/**.md  -> draft content ideas or brand context (import_vault_note RPC)
//   Supabase     -> "Media Engine/" notes: research, decisions, production reviews, brands
// Runs as a signed-in Media Engine user, so row level security applies.
//
//   node --experimental-strip-types scripts/obsidian-sync.mts --vault <dir> [--dry-run] [--default-brand <name>] [--import-only|--export-only] [--overwrite-conflicts]
import { createClient } from "@supabase/supabase-js";
import { parseArgs } from "node:util";
import { runVaultSync } from "../src/lib/vault-sync.ts";

const { values: args } = parseArgs({ options: {
  vault: { type: "string" }, "vault-name": { type: "string" }, "default-brand": { type: "string" },
  "dry-run": { type: "boolean", default: false }, "export-only": { type: "boolean", default: false }, "import-only": { type: "boolean", default: false },
  "overwrite-conflicts": { type: "boolean", default: false },
} });
const env = process.env;
const vaultDir = args.vault ?? env.OBSIDIAN_VAULT_DIR;
const vaultName = args["vault-name"] ?? env.OBSIDIAN_VAULT_NAME ?? "Media Engine Brain";
const defaultBrand = args["default-brand"] ?? env.OBSIDIAN_DEFAULT_BRAND ?? undefined;
const dryRun = args["dry-run"];
const url = env.NEXT_PUBLIC_SUPABASE_URL, key = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const email = env.MEDIA_ENGINE_EMAIL, password = env.MEDIA_ENGINE_PASSWORD;
const missing = Object.entries({ "--vault or OBSIDIAN_VAULT_DIR": vaultDir, NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: key, MEDIA_ENGINE_EMAIL: email, MEDIA_ENGINE_PASSWORD: password }).filter(([, v]) => !v).map(([k]) => k);
if (missing.length) { console.error("Missing " + missing.join(", ")); process.exit(2); }

const supabase = createClient(url!, key!, { auth: { persistSession: false, autoRefreshToken: false } });
const signIn = await supabase.auth.signInWithPassword({ email: email!, password: password! });
if (signIn.error) { console.error("Sign-in failed: " + signIn.error.message); process.exit(1); }

const sync = await runVaultSync({
  async rows<T>(table: string, columns: string, optional = false) {
    const out: T[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase.from(table).select(columns).order("id").range(from, from + 999);
      if (error) {
        if (optional) { console.warn("Skipping " + table + ": " + error.message); return out; }
        throw new Error(table + ": " + error.message);
      }
      out.push(...(data as T[]));
      if (!data || data.length < 1000) return out;
    }
  },
  async importNote(note) {
    const { data, error } = await supabase.rpc("import_vault_note", note);
    if (error) throw new Error(error.message);
    return data;
  },
}, { vaultDir: vaultDir!, vaultName, defaultBrand, dryRun, importOnly: args["import-only"], exportOnly: args["export-only"], overwriteConflicts: args["overwrite-conflicts"] });
await supabase.auth.signOut();
if (sync.failed) process.exitCode = 1;
