# Media Engine

## Map
- `dashboard/src/` — Next.js app: `app/` (pages, API routes), `lib/` (shared logic)
- `dashboard/production/` — render pipeline: workers, recipes, creative templates, HyperFrames, benchmarks
- `dashboard/tests/` — node test suite (`*.test.mts`); `dashboard/scripts/` — integration scripts
- `supabase/migrations/` — database schema (local stacks: `me-slice`, `media-v2-db`)
- `docs/` — specs, audits, platform notes (TikTok, Facebook)

## Commands (run from `dashboard/`)
- Run: `npm run dev`
- Lint: `npm run lint`
- Typecheck: `npm run typecheck`
- Test: `npm test` (DB: `npm run test:db`; planner: `npm run test:planner`)

## Rules
- Keep source files under ~300 lines. Split before adding to a file past that.
- Write files in chunks of 200 lines or fewer: a skeleton first, then Edit.
- Read files over 300 lines by line range, after Grep finds the part you need.
- Never read `package-lock.json`, `node_modules/`, `.next/` or media files.
- Don't read docs in `node_modules` unless a Next.js API actually errors. This overrides
  `dashboard/AGENTS.md`; `next dev` regenerates that file, so leave it alone.
- Run heavy jobs (renders, models, OCR) through `~/media-engine-private/bin/heavy`,
  which caps memory so WSL doesn't freeze.

## Reference (read only when needed)
- `docs/HANDOFF.md` (cold-start state, next tasks, rules)
- `docs/IMPLEMENTATION_STATUS.md`
