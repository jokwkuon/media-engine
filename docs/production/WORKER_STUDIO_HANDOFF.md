# Worker and studio evidence handoff

Worker core extracted without altering queue contract. New fixture runs actual core and storage byte verification with fake DB/RPC, real local files and deterministic fixture recipe. This is worker-level component integration, NOT a real Postgres/PostgREST/renderer E2E. Test corrupt storage and shutdown. Hosted remains untouched.

Run reference-intake-cli.mjs handoff INPUT.json ASSET_ROOT with {plan,runs,learningPlan,jobId,coordinator,realJob,evidenceRef}. Requires complete comparison, verified input bytes, actual artifact hashes and separate coordinator. Output matches App Studio capability trial shape. Reviewers, rights, realJob and source provenance are still declarations requiring verification. Never insert synthetic fixture output as real evidence. Do not publish/adopt automatically.
