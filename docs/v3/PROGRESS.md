# Media Engine V3 progress

| Scope | Status | Evidence |
|---|---|---|
| Architecture baseline and inventory | Live verified for hosted counts; source paths audited | [Architecture audit](ARCHITECTURE_AUDIT.md) |
| One Line Left | Tested by frame inspection and full-stream measurements; owner rejected | [Forensic report](ONE_LINE_LEFT_FORENSIC_REPORT.md) |
| Calendar worker event capture and Inspector | Implemented and tested through the local workflow with isolated auth and data fixtures | [Production observability](PRODUCTION_OBSERVABILITY.md) |
| Supabase lifecycle, revisions, creative director gates, brand playbooks, asset readiness, quality benchmark expansion, live account connections and research, budgets, exact-artifact publishing, and professional trials | Pending | Dependency starts with production ownership, revisions and worker state in Supabase |

The hosted audit used read-only access. No hosted schema changes, paid model calls or public publication were performed. The pre-existing password recovery edit is outside these changes.

## V3.1

- **Milestone A — implemented and tested.** Discover and Planner approval now use a canonical content and creative revision transaction. Discover source evidence is ownership-checked and snapshotted. Legacy Calendar notes remain available. Calendar material edits invalidate the approval epoch and reapproval creates a child revision. See [traceability](V3_1_REQUIREMENTS_TRACEABILITY.md).
- **Milestones B–F — pending.** Next is the durable production job contract with leases, fenced state/event transitions, private immutable artifacts and exact-artifact review. Durable graph execution, audio and execution isolation, and the two creative trials follow. The original V3 live accounts, research acquisition, cost controls, publishing and remaining trials are open.

Hosted baseline was inspected read-only. Applying the canonical migration and validating the owner flow against the hosted database remain pending. Public delivery of a canonical draft is held by a database gate until the exact-artifact publishing workflow exists.

## Master implementation continuation

Versioned creative revision preimages, campaign invalidation and protection against approving through Calendar inserts are implemented. The production queue migration introduces a database contract for leases, fencing, cancellation and ordered lifecycle transitions. The dashboard and production worker still need to adopt that contract. The clip compositor now preserves source audio by default when a stream is present and validates decoded sample peaks. See the [master status](MASTER_IMPLEMENTATION_STATUS.md).

The private production artifact contract and exact-checksum creative review passed isolated database tests. Calendar's Inspector reads the durable timeline and can verify and review a private export by ID and digest when a durable export exists. Worker integration, approved specification intake and live Storage verification remain open.


## Recovery checkpoint, 3 December 2026

Located the workstation asset vault, its renderer registry and gallery, prior workspace jobs and renders, and the Anderson Rohr fitness pack through WSL. The main registry contains 21 entries, all tagged for test use. The two gallery inspections cover seven assets and the vault preview directory has 21 files. The source pack's mocap folder has 66 files. These counts establish presence, with licensing and motion approval still governed by the registry and individual reviews. Recovered GymScience and DailyGym draft directions from Git commit `3e6a9cb`. No historical owner approval was inferred.
