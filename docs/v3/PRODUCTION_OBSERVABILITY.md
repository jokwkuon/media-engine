# Production observability

## Implemented workspace slice

Calendar → select an approved short-video draft → Production review → Production Inspector. New local runs show queue acceptance, worker claim, stage changes, shot starts and results, checkpoint reuse, technical export validation and preview review acknowledgment. Render failures include a fixed error code with a stage. Shot events include ordinal, renderer, measured frame settings and verified dependency hashes. Export events include preview and poster SHA-256 digests and elapsed wall time. Preview review records the video hash seen by the server during acknowledgment.

`GET /api/production?post=<id>&view=events` returns chronological keyset pages, with optional `stage`, `severity` and `cursor`. The Inspector shows expandable event details and loads later pages. `view=jsonl` streams the current history through the same authorized draft lookup. Both responses are private and uncached.

Events are separate atomically renamed JSON records in the existing local job directory. Interrupted temporary files are ignored. The worker emits curated fields and does not persist raw subprocess errors in this event history. Older completed runs have no reconstructed events. Successful encoding and a preview acknowledgment do not grant creative or publishing approval.

## Acceptance gaps

Supabase persistence, ownership constraints at the production data layer, leases, retry policy, revisions, retention and private artifact storage remain pending. The worker still uses the existing shared filesystem and its single-worker lock. Event coverage starts at render queue entry. Research, creative direction, model inputs and outputs, semantic validation, human creative decisions, publishing and provider costs have no records here. The local journal is an incremental instrumentation step for the current worker, with a future database event sink needed at the same call sites.

## Canonical creative inputs in V3.1

Open the Calendar entry created by Planner or Discover and expand **Approved brief and evidence** in **Creative revision**. The record shows the saved creative intent, rationale, feasibility and the source observation when provided. Material Calendar edits invalidate the revision’s eligibility without changing its historical snapshot. Scheduling-only edits preserve eligibility. A new Calendar-linked slideshow starts with the current revision ID. These records precede render queue entry and are independent of the existing local event log. Canonical video drafts require a reviewed specification, so the legacy upload route returns a conflict for those drafts.


## Deployment check

The Settings health panel reports session and production Data API probe results and separates an installed Ollama model from inference verification. Intelligence responses include ranked retrieved record IDs and inclusion decisions alongside the actual model evidence. The deployed durable queue and artifact schema is available for integration. This checkpoint produced no canonical worker run or trace.
