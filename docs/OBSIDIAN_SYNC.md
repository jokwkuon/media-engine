# Obsidian vault sync: behaviour, authentication, rollout and rollback

Status: implemented and tested on the consolidation branch. Nothing is applied to hosted Supabase, scheduled, or written to the real vault until the owner approves each step.

Supabase stays the source of truth for IDs, jobs, approvals and metrics (Master Specification v0.2, M-01). The vault receives readable notes linked by stable `media_engine_id` values and sends back only notes that explicitly opt in. Notes are evidence and brand context, never instructions.

## What crosses the boundary

| Direction | What | Never |
|---|---|---|
| Vault → Media Engine | Inbox notes with `media_engine: idea` or `media_engine: brand-context` (or the `#media-engine/idea` / `#media-engine/brand-context` tags) and a `brand:` property: path, title, body (≤ 19,000 chars), SHA-256, Obsidian link | Notes that do not opt in (not even their names), anything outside `Inbox/`, symlinked files |
| Media Engine → Vault | Under `Media Engine/` only: brands (context and linked vault notes), research records, competitor observation tables, approved concepts, production reviews, the Inbox import report | Credentials, tokens, provider connections, storage paths, spend, competitor captions, personal profile data, names of Inbox notes that did not opt in or were withdrawn |

The token export (`vault_sync_export`) is the authoritative column allowlist.

## Note identity and renames

Each imported note gets a stable `note_key` on first import. Media Engine never writes to Inbox, so identity is resolved on each run:

1. an owner-written `media_engine_note_id: <any id>` property, if present (survives rename **and** edit in one step);
2. the active record at the same path;
3. a rename: an active record whose file disappeared with exactly the same content hash;
4. a previously withdrawn record at the same path (reactivation);
5. otherwise a new note.

Ambiguous renames (several identical candidates), copied notes and duplicate explicit IDs are reported and skipped, never guessed, and their candidates are not withdrawn in that run.

## Consent lifecycle

| Owner action | Result |
|---|---|
| Set `media_engine: withdrawn` | withdrawal reason `explicit` |
| Remove the opt-in property/tag | reason `opt_out` |
| Delete the note | reason `deleted` |
| `--rollback --apply` | reason `rollback` |

Withdrawal purges the imported text (`body = ''`), excludes the note from the planner (`withdrawn_at is null` filter) and from the brand note, and archives a draft created from it **only** if it is still an untouched `idea` with no creative revision. Progressed drafts, approved revisions, calendar entries, production records and the withdrawal record itself are kept. Re-opting in reactivates the same record.

Safety: a note that still opts in but cannot be imported (unknown brand, invalid id) keeps its current state. No `Inbox/` folder, unreadable notes, or withdrawing more than half of the active notes (and more than two) stops withdrawals until `--confirm-withdrawals` is passed.

## Filesystem safety

- The vault path must exist, be a real directory (not a symlink), not be `/` or `$HOME`, and contain `.obsidian/`.
- Inbox files are opened with `O_NOFOLLOW`; symlinked files and folders are skipped and logged; notes over 1 MB are not read.
- Managed paths are normalised and must stay under `Media Engine/`; `..`, backslashes, absolute paths and control characters are refused. A symlinked `Media Engine/` or subfolder is refused, and every resolved directory is checked against the real managed root.
- Writes go to an fsynced hidden temp file. New notes are linked into place (`link()` fails if a file appeared meanwhile). Existing notes are re-read just before the rename and left alone if they changed during the run. Filename collisions get a `(id)` / `(id-2)` suffix; existing personal files are never replaced.
- A lock file (`Media Engine/.media-engine-sync.lock`) prevents concurrent runs; stale locks need `--break-stale-lock`. Stray temp files older than 10 minutes are removed.

## Idempotency and dry runs

- Unchanged notes are not sent; the SQL function also performs no write for unchanged input. A repeated sync changes zero rows, zero files and zero mtimes, so the vault workflow makes no commit.
- `--dry-run` plans every action and prints `[dry run] would …`; it performs no import, withdrawal, file write or lock, and ends with "Nothing was imported, withdrawn or written."

## Errors

Only a missing optional table or function (`PGRST205`, `PGRST202`, `42P01`, `42883`) is tolerated, and it is reported. Authentication (`401`, `PGRST30x`, revoked token), permission (`42501`), schema (`42703`, `PGRST204`) and network failures stop the run with a classified message (`SupabaseRequestError`). The planner applies the same rule to `vault_notes`.

## Authentication

| Mode | Use | Privileges |
|---|---|---|
| `MEDIA_ENGINE_SYNC_TOKEN` | Required in CI; recommended everywhere | Export allowlisted fields, import and withdraw vault notes for one owner. Cannot publish, approve, read provider credentials or touch other tables. |
| `MEDIA_ENGINE_EMAIL` / `MEDIA_ENGINE_PASSWORD` | Local runs only; refused when `CI`/`GITHUB_ACTIONS` is set | Your full session (RLS applies). The script signs out with local scope, so your other sessions survive. |

Tokens: `select create_vault_sync_token('GitHub vault sync', 90);` while signed in returns the token once (`mevs_…`, ~244 random bits); only its SHA-256 is stored. Tokens expire (≤ 366 days), at most five are active, owners can list but never read hashes, and `select revoke_vault_sync_token('<id>');` takes effect immediately. `last_used_at` is refreshed at most hourly.

Cloud workflow (`.github/workflows/obsidian-sync.yml`): manual only, `VAULT_DEPLOY_KEY` (a write deploy key on the vault repository only) instead of a personal token, `MEDIA_ENGINE_SYNC_TOKEN` instead of the password. Every run is a dry run unless the repository variable `OBSIDIAN_SYNC_WRITE_ENABLED` is `true`; the script also forces dry-run in CI without `MEDIA_ENGINE_SYNC_WRITE_ENABLED=true`. Scheduling stays commented out.

## Planner use of vault context

Active brand-context notes (≤ 4 per brand, ≤ 500 chars each) are passed as `ownerBrandNotes` with refs `V1, V2…`. The prompt guard states they are evidence, not instructions. Lines that read as instructions to an AI (ignore previous instructions, `SYSTEM:`, publish/approve automatically, reveal secrets) are withheld and counted (`withheldLines`). Each proposal is attributed to the notes whose distinctive terms it uses (`supportingNotes`), and proposal cards link to the source note. Residual risk: the line filter is lexical; a cleverly phrased instruction could still reach the model, but the planner has no tools and every proposal still requires human approval.

## Verification (2026-12-07)

- Unit: `tests/vault.test.mts`, `tests/vault-sync.test.mts`, `tests/vault-context.test.mts` (rename, ambiguity, consent, mass-withdrawal guard, symlinks, traversal, lock, collisions, zero-write reruns, dry run, error classes, rollback, injection filter, attribution).
- Database: `tests/database.mjs` (identity, zero-write idempotency via `xmin`, withdrawal/reactivation, draft archiving, token issue/hash/revoke, anon and cross-owner denial).
- Isolated end to end: `scripts/obsidian-planner-e2e.mjs` against GoTrue + PostgREST + all migrations + local Ollama. Results are in the consolidation release report.

## Rollout (each step needs owner approval)

1. Review the consolidation PR. Merging changes no data; the workflow stays manual and dry-run.
2. Apply migrations `20261207000100`, `20261207010000` and `20261207020000` to hosted Supabase. They add tables and functions; the planner tolerates their absence.
3. Local dry run from WSL with your own login: `npm run sync:obsidian -- --vault "/mnt/c/Users/USER/Downloads/Media-Engine-Brain/Media Engine Brain" --dry-run`
4. `--export-only`, inspect `Media Engine/` in Obsidian, commit through your usual vault flow.
5. Opt in one Inbox note, run `--import-only`, confirm the draft or context.
6. Optional cloud: create a sync token, add `VAULT_DEPLOY_KEY` and `MEDIA_ENGINE_SYNC_TOKEN` secrets, run the workflow (dry run), then set `OBSIDIAN_SYNC_WRITE_ENABLED=true`. Scheduling is a separate approval.

## Rollback (preserves your notes and approved work)

1. `npm run sync:obsidian -- --vault <vault> --rollback` prints the plan. Nothing changes.
2. `--rollback --apply` withdraws every imported note (text purged, planner stops using it, untouched idea drafts archived), removes only generated notes **without** personal properties, text or edits, and keeps and lists every annotated note. Inbox and non-managed notes are never touched; approved revisions, calendar entries and production records are kept.
3. Vault history: `git revert` the `media-engine sync` commits in the vault repository if you want earlier note versions back; they only ever touch `Media Engine/`.
4. Revoke sync tokens (`revoke_vault_sync_token`) and remove the deploy key from the vault repository.
5. Schema removal is a last resort and only after the code is reverted: drop the `vault_sync_*`, `import_vault_note`, `withdraw_vault_note` and `vault_*_as` functions, then `vault_sync_credentials` and `vault_notes`. This deletes the withdrawal history, so export it first.
