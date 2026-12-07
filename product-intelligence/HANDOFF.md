# Capture-to-production handoff

## Mac: finish the current task first

Do not interrupt a working Appium session or rewrite working automation. Finish the current product discovery/capture prompt and preserve the local logs. Complete the first end-to-end persona capture, then run the remaining applicable flows in batches. Maintain explicit blocked/pending states for features needing a human, external integration, or developer access.

Export only reviewed assets and sanitized product knowledge. Build manifest.json in the documented contract, mapping existing capture IDs rather than renaming originals. Keep private backups, raw account exports, tokens, certificates, provisioning profiles, personal notifications and unreviewed screenshots on the Mac. Do not upload them here. Use local transfer (e.g. external drive or LocalSend).

## PC: integration task for Codex

1. Read the active repository and production asset registry before implementing adapters. See dashboard/production/README.md and dashboard/README.md.
2. Validate the transferred bundle with validate.py. Review the actual visual evidence and approval status.
3. Build an idempotent ingestion adapter mapping capture_id and asset id to existing brand-scoped asset records and private storage. Verify file hashes, owner/brand authorization, scope, deduplication, missing files and rejected records. Start dry-run and use disposable test data. No hosted writes without approval.
4. Map verified claims to planner evidence and approved media to production references. Preserve the real UI in compositing. Generate one product demo and one carousel as local review artifacts; do not publish.
5. Create linked Obsidian notes using existing sync conventions; Supabase owns live records. Keep feature and improvement IDs stable, and separate verified findings from hypotheses.
6. Review product improvement findings with the product owner; hand over a prioritized backlog with evidence and acceptance criteria.
7. Report commit, tests, actual import count, asset paths, rendering results and blockers.

This scaffold deliberately introduces no migrations, new dashboard pages, paid providers, remote device endpoints or deployment changes.
