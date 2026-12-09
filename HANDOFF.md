# HANDOFF: Media Engine

Updated 2026-12-09. Anyone can start here cold, whether Claude, Codex, Aider, Gemini CLI, a local model or the owner.

- **Full cold-start note** (state, next tasks in order, how to test, how to make an episode): `docs/HANDOFF.md`.
- **Rules:** read `CLAUDE.md` and `dashboard/AGENTS.md` first. Do nothing below without the owner's written OK: merges, hosted migrations, publishing, spend, or destructive operations. Never fabricate results, and never commit secrets.
- **Code line:** PR #26 (`claude/project-thread-ywpdg2` → `main`) is the one consolidated line, and its CI is green. The merge is waiting on the owner.
- **Publishing:** posting is done by hand from the FWJ TikTok account, @getfitwithjim. The candidate videos are DISCIPLINE and QUIET. The vault note is media-engine-brain PR 7.
- **Queue:** the hosted queue functions exist, but no job has ever run. The four reasons, and the fastest way to verify the path end to end, are in the "Media Engine queue" section of `jokwkuon/app-studio` `HANDOFF.md`.
- **Fallback coding agents** for when Claude and Codex are out of usage: `jokwkuon/app-studio` [`docs/FALLBACK-AGENTS.md`](https://github.com/jokwkuon/app-studio/blob/main/docs/FALLBACK-AGENTS.md). It covers Aider with OpenRouter, Gemini CLI and local Ollama. The $10 OpenRouter budget is shared, so give a coding key its own credit limit.
- **Tests:** `cd dashboard && npm test`. On Node 22 here, use `--experimental-test-isolation=none` in place of `--test-isolation=none`.
