# V3 test results

| Check | Result |
|---|---|
| `npm test` | 22 passed, including event paging, filtering, partial-file isolation and digest checks. |
| `npm run test:db` | Nine existing migrations replayed in isolated PGlite. Existing social, permission and Calendar tests passed. |
| `npm run typecheck`, `npm run lint`, `git diff --check` | Passed. |
| Local Calendar browser fixture | Actual Next handlers, Chromium and FFmpeg worker exercised against isolated HTTP auth and data fixtures. Verified duplicate queue acceptance without duplicate work, authorization, three shot events, preview availability, consistent acknowledgment hash, Inspector display, JSONL equality and sanitized asset failure. Initial Chromium invocation failed because its library search path omitted existing workspace dependencies. Rerun with the workspace libraries passed. |
| One Line Left 1× playback | Both original exports reached the end at 1× in Chromium. Inspected presented frames across both transitions. Local playback strips and independent FFmpeg measurements are referenced in the forensic report. |
| Hosted read-only count query | Verified 14 tables and nine migrations. First count query referenced an incorrect connection field, then the corrected query returned all counts in the audit. |
| Hosted owner browser, provider verification, new database advisors, professional trials | Pending. No hosted migration changes. |

Successful local fixture worker wall times were 4.81 and 3.83 seconds. Energy and GPU cost were unmeasured. Paid provider spend for this work was $0.

## V3.1 canonical approval

- `npm run test:db` passed after correcting the second owner's fixture brand. Ten migrations replayed in PGlite. Tests verify exact observation/rationale/feasibility snapshots, repeated approvals, conflicting proposals and edited evidence, cross-owner and wrong-brand rejection, revision write restrictions, schedule-only edits, material invalidation, parent linkage and a slide project’s revision binding.
- `npm test` (22 tests), `npm run typecheck`, and `npm run lint` passed.
- Baseline hosted security advisor reported leaked-password protection disabled and two intentional credential/OAuth tables with RLS and no client policy. Performance advisor reported four pre-existing uncovered foreign keys and unused indexes. This work does not modify authentication settings.

- Two overlapping transactions against isolated UTF-8 PostgreSQL 18 yielded one Calendar post, one content item and one creative revision, with identical IDs in both responses. The first temporary server used SQL_ASCII and was corrected before testing the approval behavior.
- `npm run test:planner` passed with HTTP fixtures. `npm run test:browser` passed in Chromium with isolated owner, model and data fixtures and included Calendar creative detail. Hosted owner authentication and the canonical migration remain unverified.
- Repeated the two-session PostgreSQL check for the same explicit Discover opportunity and source observation using the final migration. Both calls returned the same canonical IDs.
- `npm run build` passed with normal subprocess permissions. Its first sandboxed run compiled the bundle but failed while reading TypeScript's `--showConfig` output.

## Master directive follow-up

- **Unit tests** — 25 passed, including a spawned-process environment sentinel. The executor's sandbox initially suppressed child stdout. The same suite passed with local subprocess execution authorized.
- **Isolated database** — PGlite replays the migration chain. PostgreSQL 18 used a fresh UTF-8 cluster and separate client sessions for claims, lease checks and cancellation; artifact metadata tests covered reservation, finalization fencing, RLS, exact checksum, idempotent completion and stale review. Storage objects in this test are fixture rows. Mocked Storage tests separately covered ambiguous upload and corrupt downloads.
- **Real FFmpeg fixture** — Synthetic 1080 × 1920 source with a deliberately silent segment verified source preservation, trim selection, declared cue mixing, intentional silence, accidental silence rejection and checkpoint reuse.
- **Hosted Supabase** — Inventory and advisors read successfully. Migration application and owner lifecycle remain pending.
- **Live external provider and human creative review** — Pending.
- **Next.js** — TypeScript and production build passed after local subprocess execution was authorized. Browser review against hosted Storage is pending.


## Recovery verification, 3 December 2026

- Isolated PostgreSQL/PGlite replayed all 13 migrations and passed existing approval, revision, ownership and TikTok contract checks.
- Isolated PostgreSQL 18 passed concurrent claims, heartbeat and cancellation fencing, retry exhaustion, ordered events, artifact reservation and verification, and stale review rejection.
- Hosted catalog confirmed RLS, authenticated SELECT and no anonymous SELECT on the revision, event, artifact and review tables. Hosted Storage metadata confirmed a private production bucket. No live artifact upload was performed.
- The JavaScript test suite passed all 25 cases with renderer subprocess access. Its restricted run could not execute the subprocess probe.
- The fixture browser suite passed sign-in, session restoration, brand scoping, navigation during Advanced Analysis, separate planning results, Calendar, social review, editor export and appearance coverage. No live social authorization was exercised.
- The fixture-authenticated Assets screen opened the actual workstation barbell preview. The asset route returned 401 to an unauthenticated request and 404 to a path-shaped preview parameter.
- The configured YouTube key returned three results in a direct search and the Discover screen displayed eight live results in the browser with isolated workspace authentication. [YouTube search reference](https://developers.google.com/youtube/v3/docs/search/list)
- Real application sign-in returned HTTP 200 with no page errors or horizontal overflow at widths 1440, 1024 and 390. Captures are under `dashboard/.next/screenshots/recovery-sign-in-*.png`. No real owner session or authenticated before-and-after captures were available.
