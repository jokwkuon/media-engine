# V3.1 implementation traceability

Baseline `76c5a10155e1d07d1a6eb2055b4d09ed68b5e2a5`. The integration branch had no incoming commits at inspection. The unrelated password recovery edit remains outside this work.

| Finding | Status and evidence |
|---|---|
| ME-001 Discover provenance | Implemented and tested. Discover returns an opportunity ID; approval forwards the shown source, rationale and feasibility. The approval RPC validates owner, brand and observation fields against the current record, then snapshots the observation's own platform. Evidence from another platform of the same brand is allowed. Another brand or owner is rejected. Changes since discovery return a conflict. Tests in `dashboard/tests/database.mjs` and `dashboard/scripts/planner-integration.mjs`. |
| ME-002 Calendar notes | Implemented and tested. `20261203045921_canonical_creative_approval.sql` stores structured creative inputs in read-only revisions. The revision stores an input hash. Calendar still displays notes and now reads the revision and evidence. The current record represents concept approval. |
| ME-003 Disconnected systems | Partial. Approval links a Calendar post to canonical content and an immutable revision. New Calendar-sourced slide projects bind to the active approved revision through a trigger. Legacy projects and the local worker retain their existing models. Slide artifact and production job binding remain pending. |
| ME-004 Manifest binding | Partial. `api/production/route.ts` refuses legacy manual uploads for canonical drafts. The HTTP fixture verifies the conflict. A compiler from reviewed storyboard to approved specification remains pending. Legacy local drafts retain their existing upload behavior. |
| ME-005 Graph bypass | Pending. No changes to the standalone creative graph or Calendar worker execution. |
| ME-006 Static catalog evidence | Partial. Discover snapshots owner-scoped evidence. Render execution still uses the historical catalog. |
| ME-007 Unreliable creative review | Pending. No critic or benchmark changes. |
| ME-008 Audio | Pending. Existing renderer still requires declared cues. |
| ME-009 Fixed overlays | Pending. Existing compositor untouched. |
| ME-010 Preview | Pending. Existing adapters untouched. |
| ME-011 Late event coverage | Partial. Initial concept and evidence persist in a revision record, without pre-render timeline events or model tracing. |
| ME-012 Local persistence | Partial. Canonical creative approval is persisted in PostgreSQL. Production jobs, events, artifacts and restart recovery still require the durable worker milestone. |
| ME-013 Stale approval | Partial and tested. Calendar material edits increment a protected epoch and clear approval on direct updates. Scheduling changes preserve the epoch. Direct changes to canonical Content Factory script/title/format are rejected. Reapproval can create a child revision under the same content. Storyboard and artifact invalidation await those data models. |
| ME-014 Environment inheritance | Pending. Existing subprocess environment behavior unchanged. |
| ME-015 Creative memory | Pending. Existing standalone creative memory unchanged. |
| ME-016 Brand drift | Partial. Canonical revisions scope targets and evidence by stable database brand IDs. Playbook versioning and account reconciliation await later work. |

Regression coverage includes T01, two overlapping PostgreSQL sessions for T02, database evidence and account isolation for T03, Calendar material-edit and script protection for T04, and a database assertion that a new slide project binds to the latest approved revision. This is not the T13 generated-slide and artifact revision workflow. T05 requires compiled specification binding; T06–T12 and T13–T17 still require full coverage.

## Master directive follow-up

| Requirements | Evidence | Remaining |
| --- | --- | --- |
| A1–A3, V1 | Revision serialization v2 and approval insert/campaign tests in `dashboard/tests/database.mjs` | Planner provenance, in-place editing and downstream gates |
| B2–B4, C1, V2 | Queue migration and `dashboard/tests/production-queue-postgres.sh` | Operational worker, artifact finalization, durable stage events and forced termination |
| E1, E5, V5 | `dashboard/tests/creative-audio.mjs` and `dashboard/tests/subprocess.test.mts` | Full A/V timing suite and OS-level sandbox controls |
| B5, I5, V3 | Private artifacts migration, PostgreSQL fixture, mocked Storage transport tests and private preview API | Live Storage lifecycle, resumable worker uploads and client review test with a real owner session |
| D1, D7–D9 | Calendar Inspector integration with revision-linked runs, timeline pagination, active polling and exact export review history | Failure attribution, stage/severity filters, export and evidence-linked comparisons |


## Product defect checkpoint

| Defect | Evidence or implementation |
|---|---|
| ME-P01 | Four migrations deployed and version IDs reconciled. Isolated database and PostgreSQL queue test passed. Hosted grant and private bucket checks passed. |
| ME-P02 | Live YouTube public metadata search in Discover. Persistent runs and the stored library refresh workflow remain open. |
| ME-P03 | YouTube thumbnails use validated provider URLs. Historical Volume references retain their existing source restriction. |
| ME-P04 | Public discovery works without a target account. Canonical idea approval still requires same-brand, same-platform observations. |
| ME-P05 | Discover carries saves, recorded outlier multiple and metric into model evidence and displays available values. Revision evidence remains on the existing approval snapshot contract. |
| ME-P06 | Explicit ranking and candidate decisions in the intelligence response. Durable storage and feasibility-aware ranking remain open. |
| ME-P07–P08 | Five working directions added to dashboard model context. Versioned kits and shared renderer integration remain open. |
| ME-P09–P10 | Analysis and planning have separate brand-scoped state and request cancellation. Isolated browser verified navigation during analysis. Reload and server-side continuation remain open. |
| ME-P11 | Studio groups projects, planning and slideshows. Canonical project lifecycle remains open. |
| ME-P12–P13 | Assets can inspect configured local registry metadata and permitted private previews. Project binding, approval and worker capability remain open. |
| ME-P14–P17 | Open. Hosted schema deployment supports the contracts while actual worker execution, intake and provenance remain open. |
| ME-P18 | Calendar review siblings use component-specific keys. Existing Calendar fixture passed. Real provider-to-provider switching remains open. |
| ME-P19–P20 | Server settings diagnose missing credentials and malformed callbacks. Live provider verification and account management remain open. |
| ME-P21–P23 | Open. |
