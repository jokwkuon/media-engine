# Media Engine dashboard

[Local editorial production and finished media](production/editorial/README.md)

Media Engine is a private, multi-brand workspace for research, analytics, content planning, calendar drafts and slideshow production. LangGraph runs the intelligence workflow and ChatOllama provides local inference.

## Local setup

1. Use Node.js 22 or later. This branch was verified with Node.js 24.
2. From the repository root, run `cd dashboard && npm ci`.
3. Copy `.env.example` to `.env.local`. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` for an authorized workspace. These variables reach the browser. Service-role keys and database passwords belong outside the dashboard environment.
4. Start Ollama and install the model with `ollama pull qwen3:8b`. Confirm the model with `ollama list`. Set `OLLAMA_BASE_URL` if Ollama runs outside the Next.js host or WSL distro. Change `OLLAMA_MODEL` to select another installed chat model with structured output support.
5. Replay the full migration sequence in an isolated Supabase project to enable approval and the calendar-to-slideshow handoff. Same-brand cross-platform approval requires `20261207000100_discover_cross_platform_evidence.sql`.
6. Run `npm run dev` and open [localhost:3000](http://localhost:3000). Sign in with an existing Supabase Auth user.

Docker Desktop with WSL integration is required for a full local Supabase stack. The embedded PostgreSQL regression suite does not require Docker. Local editorial rendering requires FFmpeg. The Canvas PNG editor renders in the browser.

## Verification

| Command | Coverage |
| --- | --- |
| `npm run lint` | ESLint and React rules |
| `npm run typecheck` | TypeScript |
| `npm test` | Proposal and slide document contracts |
| `npm run test:db` | Migration replay, database uniqueness, foreign keys and RLS with local Auth and Storage stubs, including Obsidian Inbox imports |
| `npm run test:planner` | Next.js, LangGraph, structured model requests, invalid response recovery and partial plans with fixtures |
| `npx playwright install --with-deps chromium` followed by `npm run test:browser` | Workspace workflow with isolated fixtures, with screenshots in `.next/screenshots` |
| `npm run test:ollama` | Opt-in repeated three- and five-item plans using local inference and fixture evidence |
| `npm run test:supabase-ollama` | Opt-in workflow against disposable Supabase Auth, PostgREST and Storage with real Ollama |
| `npm run build` | Production build |

For the full integration test, initialize a disposable Supabase CLI project in a separate directory, copy the repository migration files to its `supabase/migrations` directory, and run `supabase start` there. From the dashboard, set `MEDIA_ENGINE_SUPABASE_WORKDIR` to that directory and run `npm run test:supabase-ollama -- --count=3` or `--count=5`. The script accepts a loopback Supabase URL and creates isolated users and test records. Use a disposable stack because its test records remain available for inspection.

The optional Ollama tests can take several minutes. The test servers use ports 3317 and 3318 by default. Set `PLANNER_TEST_PORT` if needed.

## Workspace behavior

- Sign-in sessions are restored and refreshed by Supabase Auth. Sign-out terminates the current session.
- Planner controls scope accounts, count, dates, campaign and objective. When no account is selected, a named platform narrows the database query. Evidence is retrieved under the signed-in user's RLS policies. The Research Library passes record IDs, which the route resolves in the selected brand.
- The planner retains valid proposals through malformed batches and advisory review failures. The workflow details disclose rejections and source coverage. Calendar approval requires a human action.
- One active normalized title per account and planned date identifies a calendar slot. Repeated approval returns the existing row. A different account, a different day, or a cancelled slot permits a new draft.
- The editor uses revision-checked saves. A project created from a calendar draft keeps the source relationship. Individual PNGs export at 1080 × 1920 or 1080 × 1350. Contact sheets arrange reduced previews on one PNG.
- Analytics show saved snapshots and observed post metrics. Missing measurements stay unknown. TikTok sandbox delivery is available after the [integration setup](../docs/TIKTOK.md).

## Network workspace and carousel export

Choose **FitWithJim** or **Media Network** under **Workspace area**, then choose a working brand. FitWithJim is matched by name ignoring case, spaces, and punctuation. Other brands appear under Media Network. All brands remains available for cross-brand work.

Open a slideshow and choose **Ready to post ZIP**. The archive contains full-resolution PNGs in slide order, the current editor caption in `caption.txt`, and the platform, handle and planned date in `post.txt`. Calendar-linked projects use the source account and current calendar date. For a standalone project, select a posting account and optionally a date before exporting.

## Check a hosted dashboard

In GitHub, configure the **hosted-dashboard** environment with the variable `DASHBOARD_URL` set to the final HTTPS sign-in page. Run **Hosted dashboard check** from Actions on the main branch. With only the URL configured it verifies that the public sign-in page loads with Supabase configured.

For the signed-in check, set secrets `SMOKE_EMAIL` and `SMOKE_PASSWORD` for a dedicated test user. Set variables `SMOKE_BRAND_ID` and `SMOKE_DRAFT_ID` to a brand and a draft or scheduled post visible to that user. The check signs in, reloads the session, selects the draft in the slideshow editor, verifies the title and brand, and signs out. It leaves the calendar and slideshow records untouched. CI separately exercises saving and exporting using disposable fixtures.

## Obsidian vault sync

Media Engine and the Obsidian vault exchange notes in both directions. Supabase stays the source of truth for jobs, approvals and metrics. The vault holds readable copies linked by stable IDs.

- **Vault to Media Engine.** Each note in `Inbox/` (subfolders included) becomes a draft content idea with status `idea`, or brand context for the planner when it has `type: brand-context` or the tag `#brand-context`. Set `brand: FitWithJim` (or `brand: "[[FitWithJim]]"`) in the note's properties, or set `OBSIDIAN_DEFAULT_BRAND`. Add `media_engine: ignore` to skip a note. The draft's script ends with an `obsidian://` link to the original note. A note is keyed by its vault path: syncing again updates the same draft while it is still an idea and has no approved creative revision. After that the draft is left alone. Inbox files are never edited.
- **Media Engine to vault.** Notes are written under `Media Engine/`: `Brands/`, `Research/` (each research library record and one competitor table per brand), `Decisions/` (approved creative concepts) and `Production reviews/` (export reviews). `Media Engine/Inbox imports.md` lists every Inbox note and what it became. Each note carries `media_engine_id` in its properties. The sync rewrites only Media Engine's own properties and the block between `<!-- media-engine:start -->` and `<!-- media-engine:end -->`. Text you add elsewhere in the note stays, and you can rename or move a note within `Media Engine/`.

Apply migration `20261207010000_obsidian_vault_notes.sql` first. Run locally from WSL with `npm run sync:obsidian -- --vault "/mnt/c/Users/USER/Downloads/Media-Engine-Brain/Media Engine Brain"` after setting the Obsidian entries in `.env.local`. Add `--dry-run` to list changes without importing or writing.

The **Obsidian vault sync** workflow runs the same sync in GitHub Actions every three hours and on demand. It checks out the vault repository, syncs, and commits only `Media Engine/` changes. Configure the **obsidian-sync** environment with secrets `VAULT_REPO_TOKEN` (a fine-grained token with Contents read and write on the vault repository), `MEDIA_ENGINE_EMAIL` and `MEDIA_ENGINE_PASSWORD`, and variables `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and optionally `OBSIDIAN_DEFAULT_BRAND`. Scheduled runs use the default branch. Pull the vault before editing so local work includes the sync commits.

## Account reconciliation

The dashboard record for FitWithJim TikTok is `@gym3823`. Volume lists `@getfitwithjim` as connected. Preserve both identifiers in review until an authorized provider response supplies a stable account ID or account history that proves a rename. Handle text, display names and profile appearance cannot establish identity.

If the provider ID matches, update the handle and profile URL on the existing dashboard account and keep the old handle as import provenance. If the provider verifies a distinct ID, create a separate account and import its observations under that record. Match historical posts by account and source URL, and keep observation timestamps and metric definitions. Leave saves, follows, spend and conversions unknown where the source omits them.

The connected Volume MCP session supports workspace account and public research reads. A dashboard connector requires its own supported authentication and permissions. Use authorized platform credentials for TikTok, Instagram, Facebook, X and YouTube. Website conversion tracking and RevenueCat require their own authenticated sources and attribution rules.
