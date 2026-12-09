# Reference-driven creative benchmark (proposal, no live runs)

Refs [App Studio #27](https://github.com/jokwkuon/app-studio/issues/27) and [PR #28](https://github.com/jokwkuon/app-studio/pull/28). This is an offline review harness for the existing creative pipeline, not a renderer or a new registry. Do not bypass the queue, evidence checks, publish gate or pinned tools.

## Reference → creative direction → scenes → evaluation

1. Put authorized references in the ignored production/references directory. Hash exact files and record permission, source and allowed use. Do not upload without explicit approval.
2. Reuse existing production/creative/run reference AUTHORIZED_MEDIA OUTPUT --measure-only (local scene, luma, motion, audio onset measurements). Existing Ollama reference analysis is optional when available. Listening/transcript/visual inspection are distinct evidence; mark missing dimensions unknown. A future Gemini adapter should return this same observation shape; no remote adapter is wired or authorized here.
3. Build a style bible with observed timestamp ranges, evidence artifacts and technique abstractions, not a copy of a creator's character, likeness, music, or expression. Include composition, lighting, camera, motion, typography, color, pacing, audio, story. Unknown is not a visible finding. Every technique needs a concrete acceptance check.
4. Freeze a plan in Git before production: same original script, brand tokens, product evidence, exact asset/reference hashes, scene IDs, duration and acceptance threshold. Input hash must be computed from the actual frozen bundle; the harness checks equality, not file bytes. Use existing product evidence and asset provenance, not a competing product manifest. Any universal shared schema is a proposal until approved.
5. Compare the current workflow against a controlled style-bible variant first, then Antigravity/Gemini, Antigravity/HyperFrames, Remotion, hybrid Higgsfield when authorized. Same output specification, preserve FWJ black/white and verified features. No provider usage or installs implied. Pinned HyperFrames skill availability must be checked against v0.9.104; upstream main may differ.
6. Preview short scenes before the full 15s cut. Record per-scene evidence, technical gate, asset rights, total cost including retries, time, human intervention and hash of final video. An independent coordinator assigns random blind IDs and keeps the method mapping private. Reviewers see only blind ID and exact video; no executor or method. Two independent human reviews required.
7. Evaluate with rubric: visual 25%, motion 20%, accuracy 20%, reference technique alignment 15%, narrative 10%, audio 10%. Threshold 80/100 proposed, zero critical defect. Product truth is a hard gate. Reviewers must state defects, not just scores. Costs remain separate. Result never automatically publishes or adopts.
8. Compare eligible results in App Studio Trade Offs and capability gate; two distinct real jobs before promotion eligibility. Save hashes, reviewer notes and measured outcomes in the existing Obsidian production memory. No claim of professional quality from a fixture.

## Commands

From dashboard:
- node --test tests/reference-benchmark.test.mjs
- node production/creative/reference-benchmark-cli.mjs style path/to/style-bible.json
- node production/creative/reference-benchmark-cli.mjs evaluate path/to/benchmark.json

Input format: see the synthetic fixture in tests/reference-benchmark.test.mjs; it is not real evidence. Plan and trial file shapes are local to this harness, not shared contracts. A missing candidate remains missing, not zero cost. Review independence, source permission, exact hashes, technical/rights declarations and actual video must be independently verified; the code checks structural completeness only. A failing baseline may still be compared if its only failure is below quality threshold; a missing or invalid baseline cannot support a conclusion.

## Candidate research pointers

- https://antigravity.google/docs/sdk/overview/ : SDK supports multimodal inputs, structured outputs, budgets, sessions and local runtimes. This is not proof of video rendering quality.
- https://ai.google.dev/gemini-api/docs/video-understanding : reference analysis, not guaranteed frame accuracy.
- https://github.com/heygen-com/hyperframes/blob/main/docs/guides/skills.mdx : reverse-any-video, verify pinned release before adopting.
- Three.js, Blender, GSAP, FFmpeg already in the production research/registry; reuse. Remotion and Higgsfield require separate license/budget review. Anatomy/interactive diagrams, Effekseer and game asset packs are later experiments with rights checks.

## Remaining blockers

No real output scored, no agent or remote video integration installed, no hosted job started. Owner-approved reference rights and product bundle, actual local worker/render dependencies, review time, and approved provider budget are needed. Existing ME-01/02 and publish approval remain first-class gates.
