# Capture bundle contract v1

The bundle root contains manifest.json and reviewed files. All paths are relative to that root; no absolute paths, parent traversals, symlinks or private files. The repository is public: commit only generic code and synthetic fixtures. Keep real capture packages outside Git.

Required top-level fields: schema_version (1), product_id, app_version, capture_id, personas, features, assets, findings. IDs are stable lowercase tokens with letters, digits, underscores, or hyphens. Feature IDs from the capture station can be normalized while preserving a mapping in the handoff. IDs are unique per collection.

- personas: id, description, synthetic (true).
- features: id, name, status (reported, observed, verified, blocked, pending), evidence (array of asset IDs), claim (null or string). A verified feature requires at least one evidence asset. A claim is allowed only for verified features and must have at least one reviewed, approved evidence asset. A claim is not automatic permission to publish.
- assets: id, feature_id, persona_id (null for universal), path, sha256 (lowercase hex), kind (screenshot, video, document, trace), privacy (reviewed), approval (approved or review_required). Only explicitly privacy-reviewed, non-personal assets belong in the transferable bundle. Marketing selection must require approved assets.
- findings: id, feature_id, persona_id (nullable), classification (bug, ux, feature, opportunity), status (hypothesis or reproduced), severity (low, medium, high, critical), problem, recommendation, acceptance, evidence (asset IDs). Reproduced findings need evidence. Evidence must belong to the named feature, and persona-specific evidence must agree with the finding persona.

For each feature, evidence should show inputs, action, and result; provide timestamps for video in the accompanying reviewed document, along with build/device class, journey, test assertions, automation references and remaining blockers. Never include raw UI trees with private text without sanitizing and reviewing them. Do not treat file hashes as proof of the behavior described.

For FitWithJim, prioritize these persona groups: leg-day enthusiast, leg-day skipper, inconsistent lifter, beginner, progressive overload, busy professional, comeback and plateau. Compare persona-dependent analytics and recommendations only after confirming data isolation. Log the observed limitation of any supported deletion/import workflow, including sync effects, invisible empty workouts and subscription gates. Never bypass platform or subscription restrictions.

Product improvement findings should be evidence-based and not conflate simulated task success with actual user demand. Use external feedback and customer research as a later validation input.
