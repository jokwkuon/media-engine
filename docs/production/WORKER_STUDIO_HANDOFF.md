# Worker and studio evidence handoff

Worker core extracted without altering queue contract. New fixture runs actual core and storage byte verification with fake DB/RPC, real local files and deterministic fixture recipe. This is worker-level component integration, NOT a real Postgres/PostgREST/renderer E2E. Test corrupt storage and shutdown. Hosted remains untouched.

Run reference-intake-cli.mjs handoff INPUT.json ASSET_ROOT with {plan,runs,learningPlan,jobId,coordinator,realJob,evidenceRef}. Requires complete comparison, verified input bytes, actual artifact hashes and separate coordinator. Output matches App Studio capability trial shape. Reviewers, rights, realJob and source provenance are still declarations requiring verification. Never insert synthetic fixture output as real evidence. Do not publish/adopt automatically.

## Artifact-bound handoff to App Studio

With a verified frozen reference plan, run node production/creative/reference-intake-cli.mjs receipt PLAN.json ASSET_ROOT > ASSET_ROOT/input-receipt.json (choose a new file). This emits exact compact canonical bytes without a trailing newline. For handoff, include inputArtifact:"input-receipt.json" (relative to ASSET_ROOT) and synthetic:false only for independently reviewed real work. The bridge verifies original input files, canonical receipt and actual video hashes; the result includes relative artifact paths, hashes and the explicit real-job declaration compatible with tools/learning-evidence.mjs. The old hash-only output remains compatible with older consumers but is not eligible for the new artifact-bound gate. Do not copy review assets into Git or label synthetic fixtures real. Human review and authenticity remain required.
