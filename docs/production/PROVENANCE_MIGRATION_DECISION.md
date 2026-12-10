# Production provenance migration: not carried over

`20261129023816_production_provenance.sql` from `feature/media-engine-v2.4-asset-production` (PR #7) is deliberately not part of the consolidated line.

It creates `brand_playbooks`, `production_assets`, `production_revisions`, `production_revision_assets`, `production_evidence` and `production_scene_attempts`. The consolidated line already records the same lifecycle with `creative_revisions`, `production_jobs`, `production_job_events`, `production_artifacts` and `production_reviews`. Those tables are covered by the queue, fencing and RLS tests and are applied to hosted Supabase. Adding the V2.4 tables would create a second schema for the same concepts. None of them exist in hosted Supabase.

The migration stays available on the V2.4 branch and PR #7. Revisit it only if a release gate needs asset-level provenance that the current tables cannot express. Asset provenance for local renders is currently recorded in per-render manifests, for example `production-output/editorial/<run>/manifest.json`.

The nine documentation-only agent skills from the same branch are carried over unchanged under `.agents/skills/media-engine-*`.
