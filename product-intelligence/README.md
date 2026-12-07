# Product intelligence — V0 scaffold

Status: scaffold only; no real capture package has been imported. This module complements the existing Media Engine production asset registry, not a replacement for it.

## Two-station workflow

1. Mac capture station: finish the current FitWithJim task in its local workspace. Preserve existing Appium tools, capture logs, feature IDs and evidence. Do not clone Media Engine there just for capture.
2. Export an explicitly reviewed, portable bundle with a manifest and approved assets. Exclude raw backups, account data, credentials, device identifiers, signing materials and unreviewed footage.
3. Transfer locally to the Windows/WSL production station. Validate the bundle before connecting it to Media Engine.
4. Codex maps approved assets to the existing brand-scoped production registry; Supabase remains the live source of truth. Obsidian stores linked knowledge and decisions, not private media or tokens.
5. Generate product demonstrations from real assets and verified claims, with editorial approval. Product research findings feed a separate developer backlog.

No device operation, upload, migration, publishing or network request is performed by this scaffold.

## Contract

See [capture contract](CONTRACT.md) and [synthetic example](examples/manifest.json). Run the dependency-free validator:

```sh
python3 product-intelligence/validate.py product-intelligence/examples/manifest.json
python3 -m unittest discover -s product-intelligence/tests -v
```

For an actual handoff, point the validator at the manifest in the transferred package, outside Git. It requires referenced files to exist beneath the bundle directory and verifies their SHA-256. It does not certify the accuracy of a capture, redact media, or grant permission to publish. A human must review those independently.

## Acceptance gates

- One persona import, capture, validation and cleanup cycle is proven by the capture station; record failures and limitations.
- Universal interactions (title generation, editing/swaps, native and Siri logging, Lock Screen, ChatGPT, Watch where supported) are tested once, not repeated blindly per persona.
- Persona-dependent history, muscle balance, trends and recommendations are captured where supported. Remaining personas and features are explicitly marked pending or blocked.
- Feature claims link to evidence. Observed behavior, owner-reported behavior and hypotheses remain distinct.
- Product findings include reproduction steps, severity, persona, proposed improvement and acceptance criteria. Synthetic evaluation is not customer research.
- Media Engine ingests only reviewed assets into an authorized brand scope. No raw personal data in Git, no changes to live schema or production records without review.

See [handoff](HANDOFF.md) for the PC integration sequence.
