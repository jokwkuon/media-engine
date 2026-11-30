# Media Engine engineering audit

Baseline `4aa096d5a14d13117e02723b5c7f8898edd75448` on `feature/media-engine-v1`. Stabilization work targets that development branch.

## Findings by severity

| Severity | Finding | Root cause and disposition |
| --- | --- | --- |
| Release blocker | The audited dependency manifests omitted runtime planner packages. | Uncommitted local dependencies masked the omission. A clean baseline npm ci succeeded, then TypeScript failed on the missing modules and an ungenerated LayoutProps type. The root layout now uses a children type that also works before Next type generation. The stabilization lockfile pins the actual Core, LangGraph, Ollama and Zod requirements. |
| High | Approval could match an unrelated draft or fail at 1,000 records. | The key was globally scoped by owner and title. The API scanned a limited page before inserting. A partial unique index now defines a slot by owner, account, date and normalized title. An invoker RPC performs the insert and returns the winning row. Direct table writes share the same uniqueness rule. |
| High | Planner scope depended on the prompt. | The route hardcoded the Ollama URL and let the model select from all authorized workspace accounts. The route now filters by explicit controls or a named platform, uses short account aliases and independently validates every proposal. |
| High | Local sessions ended on reload and sign-out did not revoke the session remotely. | The UI kept only the access token as component state. Supabase Auth now owns the browser session lifecycle and the workspace remounts when the user changes. |
| High | Slide documents could bypass geometry checks and source relationships. | JSONB had only coarse array and byte constraints. Runtime and database validators now guard geometry and layer fields. Composite foreign keys constrain the calendar source to the same owner and brand. |
| Medium | Small-model retries could repeat creative execution or exhaust the budget. | The workflow passed large evidence blocks and exclusions without proposing different execution patterns. It now requests up to two proposals per call and cycles through concrete visual directions. Valid items survive malformed batches and reviewer failure. |
| Medium | Research Library handoff treated research snippets as part of the user's instructions. | The browser embedded titles, hooks and examples in the question. The planner now loads authorized records by ID and labels the content as evidence. Numerical observations retain their metric basis, source and capture date. |
| Medium | Platform analytics lack complete identity and time-series provenance. | Historical exports are point-in-time measurements. Volume lists `@getfitwithjim`; the database account is `@gym3823`. The match remains unresolved. Daily growth, paid attribution and conversions require authorized sources. |
| Medium | Editor previews and media reads could become stale. | Asset caches were keyed only by name and asynchronous callbacks could finish after a project switch. Project-scoped loads, actual rendered thumbnails and save revision checks now support the manual editing workflow. |
| Low | Mobile navigation and slide controls clipped in browser captures. | Horizontal navigation and narrow slide controls competed for space. The small-screen navigation uses a grid and the slide controls wrap. |

## Live database review

Read-only Supabase MCP queries inspected migration history, constraints, indexes, grants and policies. All nine public tables have RLS enabled and deny anonymous SELECT. The asset bucket policies scope reads, uploads and deletes by owner and brand in the object path. The audit observed 2 brands, 5 accounts, 4 snapshots, 13 published posts, 5 calendar drafts, 16 competitor observations, 18 research records, 0 slide projects and 0 content items. The planned calendar uniqueness key had zero conflicting groups.

The security advisor reported leaked-password protection disabled. The organization is on Free. Supabase documents leaked-password protection as Pro and above. After upgrading, enable it in Auth password settings. [Supabase password-security documentation](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection)

The performance advisor marked `social_accounts_owner_brand_idx` and `production_jobs_content_idx` unused in the observed window. They were retained because the workspace is small and the indexes support ownership and reference lookups. [Supabase unused-index finding](https://supabase.com/docs/guides/database/database-linter?lint=0005_unused_index)

The additive migration was replayed with embedded PostgreSQL, native PostgreSQL 17, and the Supabase CLI local stack. No migration or data change was made to the hosted project.

## Verification boundaries

- Ollama 0.40.18 and `qwen3:8b` passed a minimal ChatOllama JSON-schema request. An early three-proposal run accepted two items after repeated titles and took about 51 seconds. After the prompt and retry change, repeated 3/5/3/5 runs all reached the requested counts in roughly 23, 42, 26 and 47 seconds using fixture evidence. These are local wall-clock observations on a small sample. Review still surfaced unsupported claims and creative overlap.
- Deterministic HTTP fixtures exercised the real Next.js route and LangGraph with valid, missing, malformed and out-of-scope output, plus a reviewer failure. Chromium fixtures exercised session restore, brand changes, research save, plan approval, calendar discovery, project creation, private image retrieval, edit, reload and PNG export.
- Embedded PostgreSQL replay covered all migration files, uniqueness, idempotent retries, direct duplicate writes, source linkage and owner isolation. Docker Desktop was started for a second pass. Two independent native PostgreSQL transactions created one row and returned the same ID with distinct `alreadyAdded` flags.
- The complete local Supabase and Ollama integration passed from actual password sign-in through research retrieval, three TikTok proposals (45.7 seconds), concurrent approvals, calendar lookup, and slideshow creation. The first five-proposal run returned a partial plan. With single-proposal recovery for incomplete batches, the five-proposal retest passed in 51.2 seconds and repeated the downstream checks. Auth, PostgREST and Storage ran in isolated Docker containers. An unrelated test user could not read the research, retrieve private media or approve the proposal. Cross-brand source links and stale revision writes were denied. Hosted evidence was audited separately in read-only mode.

## Remaining development

- Confirm the TikTok identity with an authorized platform account ID or verified rename history. Keep the existing record and historical observations until that evidence is available. OAuth connectors, research refresh, website attribution and RevenueCat integration remain pending.
- Schedule hosted migration deployment after reviewing this draft. Establish asset reference protection for deletion and separately verify legacy slide documents before validating the database constraint across all existing rows.
- Editorial review remains advisory. Add approved brand memory over time and evaluate revisions against human judgments. Persistent runs, supervisor checkpoints and preview-only LangChain slide tools remain future work.
- Benchmark production requests with authorized representative data and capture all pages at multiple widths. Fixture wall-clock timings cannot establish real-world latency or throughput. The GitHub Actions workflow passed clean install, lint, typecheck, tests, build, and Chromium on the primary stabilization commit.
