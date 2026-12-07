# Obsidian vault sync: rollout, authentication and rollback

Status: proposed. Nothing is applied, scheduled or written to the real vault until the owner approves each step.

Supabase stays the source of truth for IDs, jobs, approvals and metrics (Master Specification v0.2, M-01). The vault receives readable notes linked by stable `media_engine_id` values and sends back only notes that explicitly opt in.

## What the sync touches

| Side | Reads | Writes |
|---|---|---|
| Vault | `Inbox/**.md`, `Media Engine/**.md` | Only `Media Engine/**.md`. Never `Inbox/` or any other folder. |
| Supabase | brands, research_library, competitor_observations, creative_revisions, marketing_posts, social_accounts, production_reviews, production_jobs, vault_notes | `vault_notes`, and `content_items` rows with status `idea` created from opted-in notes, through `import_vault_note()` only |

Not exported: credentials, tokens, provider connections, storage objects, competitor captions, spend and private user data.

### Inbox opt-in

A note is imported only when its properties contain `media_engine: idea` or `media_engine: brand-context`, or it carries the tag `#media-engine/idea` or `#media-engine/brand-context`. It also needs `brand: <name>`. All other Inbox notes are listed as "not opted in" in `Media Engine/Inbox imports.md` and are never sent.

### Safety behaviour (covered by tests)

| Case | Behaviour | Test |
|---|---|---|
| Personal properties (lists, nested maps, folded text, comments, CRLF) | Kept byte for byte. Media Engine owns only `media_engine_*` properties. | `vault.test.mts` "complex personal properties" |
| Personal text outside the managed block | Kept | both suites |
| Note renamed or moved inside `Media Engine/` | Found by `media_engine_id` and updated in place. No new copy is created. | "renamed and moved notes" |
| Note copied (two files share an id) | Neither is updated, and both paths are reported until one is removed | same test |
| Hand edit inside the managed block | Note left unchanged and reported as a conflict. `--overwrite-conflicts` replaces it deliberately. | "hand edit inside the managed block" |
| Inbox note edited | Same draft updated while it is still `idea` without an approved revision. Otherwise kept. | `database.mjs` |
| Same note synced twice | No database change and no file change, so the vault repo gets no churn commits | both suites |
| Import fails for one note | Other notes continue. The report shows "failed", the exit code is 1, and the next run retries. | "failed import or interrupted run" |
| Run interrupted mid-write | Each note is written to a hidden temporary file and renamed, so a note is never half-written. The next run recreates anything missing. | same test |

### Dry run on a temporary copy of the vault (2026-12-07)

- **Inputs:** a copy of `jokwkuon/media-engine-brain` at `c711a70`, and a read-only snapshot of live Supabase rows: 3 brands, 54 research records, 54 competitor observations and 6 accounts. There are no creative revisions or production reviews yet. One opted-in sample note was added to the copy's Inbox, and the import call was stubbed.
- **`--dry-run`:** 59 notes would be created (3 brands, 54 research, 1 competitor table, 1 import report), 1 import was planned, and no files were written.
- **Write run on the copy:** 59 notes were created under `Media Engine/`. Inbox and every existing note were unchanged. A second run changed 0 files.
- **Not yet run:** the sync with real credentials against the real vault.

## Authentication

### Current PR (acceptable for local runs only)

The script signs in as a Media Engine user with email and password, so RLS limits it to that user's rows. That is a full account session. A local run from WSL using your own `.env.local` is fine. Storing that password in GitHub is broader than the job needs.

### Proposed minimum privilege for the cloud job

1. **Vault repository:** a deploy key, write enabled, on `media-engine-brain` only (secret `VAULT_DEPLOY_KEY`), instead of a personal access token. It cannot reach any other repository and can be revoked in the vault repo settings. The workflow also refuses to commit anything outside `Media Engine/`.
2. **Supabase:** a sync token instead of the account password.
   - Table `vault_sync_credentials`: owner_id, token_sha256, created_at, last_used_at, revoked_at. The owner creates a token in the dashboard. It is shown once and only its hash is stored.
   - Edge Function `vault-sync` checks the token hash and then does only two things, both scoped to that owner: read the listed export columns, and run the Inbox import. It cannot publish, approve, read provider credentials or change anything else.
   - The GitHub secret holds only that token. Revoking it takes effect immediately.
3. Keep the workflow manual (`workflow_dispatch`, dry run on by default) until both are in place. Scheduled runs need a separate approval.

This is a separate change (one table, one function) and has not been built.

## Rollout (each step needs owner approval)

1. Review and merge PR 17 into `integration/media-engine-production-ready`. Merging changes no data. The workflow is manual only.
2. Apply migration `20261207010000_obsidian_vault_notes.sql`. It adds a table and a function and alters nothing existing. The planner works with or without it.
3. Local dry run from WSL with your own login: `npm run sync:obsidian -- --vault "/mnt/c/Users/USER/Downloads/Media-Engine-Brain/Media Engine Brain" --dry-run`
4. Export only: `--export-only`. Check `Media Engine/` in Obsidian, then push with `obsidian-wiki sync`.
5. Opt in one Inbox note and run `--import-only`. Confirm the draft in Content Factory and its link back to the note.
6. Optional: enable the cloud job after the authentication changes above.

## Rollback

- **Vault:** delete the `Media Engine/` folder, or `git revert` the sync commits in `media-engine-brain`. Inbox and all other notes were never modified.
- **Imported drafts:** list them first:
  `select c.id, c.title, c.status from content_items c join vault_notes v on v.content_item_id = c.id;`
  Delete only drafts still at `idea`:
  `delete from content_items c using vault_notes v where v.content_item_id = c.id and c.status = 'idea' and not exists (select 1 from creative_revisions r where r.content_id = c.id);`
- **Schema:**
  `drop function public.import_vault_note(text,text,text,uuid,text,text,text,text); drop table public.vault_notes;`
  Then remove the `20261207010000` row from `supabase_migrations.schema_migrations`. Remove the schema only after the code is reverted or while the planner tolerates its absence, which it does.
- **Code:** revert the PR merge commit.
