# Cold-start handoff (2026-12-08)

This is for Codex, the owner or any agent picking this repo up without the earlier conversation.

## Read first
1. `CLAUDE.md` (map, commands, file-size rules). Codex can treat it as AGENTS.md.
2. Vault repo `jokwkuon/media-engine-brain`: `Start Here.md`, `AGENTS.md`, `Product/Now.md`, `Product/Media Engine - Master Specification v0.2.md`, and `Production/Publishing blockers 2026-12-08.md` (vault PR #7).

## Current state (verified 2026-12-08)
- **One code line.** Draft PR #26 (`claude/project-thread-ywpdg2` → `main`) contains all open work: #18 consolidation, #19–#24 product intelligence, durable worker, OpenRouter under spend caps, real-screen recipes, and #25 viral technique cards and templates (QUIET, DISCIPLINE, UNSEEN). `main` is an ancestor, so it merges cleanly, and CI is green. PRs #3–#6 and #18–#25 are closed as superseded, with their branches kept.
- **Not merged.** Merging needs the owner's OK.
- **Hosted Supabase** (project `bgnsalzidsjmzfxempzl`): 13 migrations applied. `20261207000100`, `20261207010000` and `20261207020000` are prepared and NOT applied (owner approval). `social_publications`, `post_metric_snapshots` and `production_artifacts` all have 0 rows.
- **Accounts.** FWJ's real TikTok is `@getfitwithjim`. The DB row still says `gym3823` (stale; fix only with owner OK). FWJ has no social connection rows. The only connection is GymScience Facebook, which is disconnected, and its Page token must be rotated before any publish.
- **Publishing.** The TikTok API integration is sandbox-only. Public Direct Post needs TikTok's app audit and a deployed HTTPS callback, which is out of scope for V0. The V0 path is a manual post by the owner. Record the URL and metrics in the existing post tracker (Marketing → Edit post: `post_url` and views; metrics source "Manual dashboard entry").
- **Creative.** Latest episodes, in the project files `viral-episodes/`: DISCIPLINE v1 (37.6 s) and QUIET v1 (32.1 s), both 1080×1920 at about −14 LUFS. **Neither is owner-approved.** At phone scale, DISCIPLINE's figure is about 5% of frame height and the HUD text is small. The owner said the "animation needs work". Templates: `dashboard/production/creative/templates/spoken-word-episode/`.
- **Make an episode without Claude:** `dashboard/production/creative/templates/spoken-word-episode/make-episode.sh hud|quiet|unseen SCRIPT.json OUT.mp4`. The setup (ffmpeg, Playwright Chromium, Kokoro voice venv, fonts) is in that folder's README. Copy `discipline-hud.script.json` or `quiet.script.json` as a starting script. The beats are tied to line numbers in `hud.html` and `quiet.html`.
- **Parked.** The faster-whisper/ASR PoC was removed in #26. Captions and voice timing come from TTS (Kokoro `am_michael`) of the known script.
- **New key (2026-12-08).** The OpenRouter API key is the GitHub Actions secret `industry` in `jokwkuon/app-studio` (not in this repo). The owner approved a $10 budget: at most $0.60 per call, $10 total, $2 kept in reserve. Never commit it or print it in logs.

## Next tasks, in priority order
1. Get the owner's decision on merging #26. Then base all new work on `main`.
2. Get one owner-approved episode. Improve the animation where it fails at phone scale: the subject should be at least 40% of frame height, HUD and caption text larger, and less dead black. Re-render, then check a phone-scale contact sheet before showing the owner.
3. The owner posts it manually on @getfitwithjim. Record the URL, then views at 24 h and 72 h, in the post tracker or the vault. Decide the next episode from that result.
4. With owner OK: update the stale TikTok handle row, then the held migrations.
5. Later, not V0: TikTok audit and hosted dashboard for API posting; Facebook token rotation.

## How to test (from `dashboard/`, Node 24 as in CI)
```sh
npm ci
npm run lint        # 0 errors expected (7 warnings)
npm run typecheck
npm test            # 83 node tests + creative scene + creative readiness
npm run test:db     # embedded Postgres, no Docker
npm run build
```
Node 22 fails on `--test-isolation`. Use Node 24 (for example `npx -y node@24`).

## Rules (owner)
- Decide reversible technical and creative calls yourself. Ask first for merges, hosted migrations, publishing, account access and any spend.
- FWJ episodes: viral, non-promotional gym content; stylized, not realistic footage; never repost other creators' clips; everything generated in code or from licensed sources.
- Spec v0.2 is frozen until evidence changes a decision. Don't expand scope; improve existing capabilities over new infrastructure.
- Passing tests ≠ creative quality. Inspect the rendered media at phone scale. Label evidence as verified, agent-reported or assumption.
- Record findings, decisions and production reviews in the vault, linked to commits and artifacts. No credentials in notes or commits.
