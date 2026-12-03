# Media Engine V3 architecture audit

Baseline `1376918e4ade1a938cc3207c6c3bb0ffd57e32cd`, integration branch. The working tree contained an unrelated password recovery edit in `dashboard/src/app/page.tsx`.

```mermaid
flowchart LR
  PG[(Supabase)]
  Planner["Intelligence LangGraph"] -->|Approve proposal| Calendar
  Calendar -->|marketing_posts| PG
  Calendar -->|Manual V2.2 manifest| API["Production API"]
  API -->|Owner and draft check| PG
  API -->|request.json| Worker["Workspace worker"]
  Worker --> Scene["Scene renderer"]
  Scene -->|Local preview and progress| API
  Original["Original CLI LangGraph"] --> Scene
  Original --> Critic["Visual and sequence critics"]
  Legacy["Legacy CLI LangGraph"] --> Python["Pillow and FFmpeg"]
  Library["Slide editor"] -->|Projects and assets| PG
  Library -->|Browser exports| Media["Image and carousel files"]
  Discover["Discover and Community"] -->|Saved observations and excerpts| PG
  Calendar -->|Separate publishing forms| Social["Facebook and TikTok endpoints"]
  Social -->|Connection and publication records| PG
```

## Execution paths

| Entry point | Actual execution | Evidence |
|---|---|---|
| Calendar approval | Intelligence generates and reviews proposals; approval persists a Calendar draft | `dashboard/src/app/api/intelligence/{route.ts,approve/route.ts}`, approval migration `20261202220417` |
| Calendar video production | User uploads a manifest. API verifies the draft then creates an owner/post-scoped request. Single workspace worker validates, renders and returns a video and poster. Review writes a timestamp. | `dashboard/src/app/api/production/route.ts`, `dashboard/production/workspace-worker{,.mjs}`, `dashboard/src/app/{marketing,production-review}.tsx` |
| Scene rendering | Blender, rendered HyperFrames HTML, native clip adapters for HyperFrames, ComfyUI and licensed footage, and FFmpeg compositing | `dashboard/production/creative/scene/{render,manifest}.mjs` |
| Standalone creative direction | LangGraph chooses a concept, validates its scene, renders, runs visual and sequence critiques and attempts limited repairs. Calendar does not call it. | `dashboard/production/creative/original.mjs`, `scene/{review,quality,sequence-review,novelty,playbooks}.mjs`, `vision.mjs` |
| Standalone procedural videos | A separate LangGraph and schema render catalog or hand-authored three-beat stories with Pillow and FFmpeg. This was the original One Line Left source. | `dashboard/production/{run,worker.mjs,render.py,catalog.mjs,assets.json}` |
| Slides and images | Existing browser editor saves slide projects, composes frames and exports assets. Projects can reference Calendar source posts. | `dashboard/src/app/{slide-editor,library}.tsx`, `dashboard/src/lib/slides.ts`, migrations `20261127071730`, `20261202220417` |
| Discover and Community | Discover reads saved competitor observations and prompts local Ollama. Community uses saved excerpts and restricts citations to retrieved IDs. | `dashboard/src/app/api/{discover,community}/route.ts`, `dashboard/src/lib/community.ts` |

## Hosted database and integration state

Read-only queries reconfirmed 14 public base tables and the nine migration versions in `supabase/migrations`. Counts were 3 brands, 6 accounts, 18 marketing posts, 1 disconnected Facebook connection, 0 credentials, 0 production jobs, 0 content items, 0 publications and 0 post metric snapshots. Owner session and provider capabilities were not verified by this audit.

- `brands` owns `social_accounts`, `content_items`, `competitor_observations`, `research_library` and `slide_projects`. `production_jobs` references content by owner, brand and content ID. Calendar uses `marketing_posts` with an account FK and detached production state. Account snapshots reference accounts. Slide projects can reference posts and accounts. See migrations `20261127015030`, `20261127021028`, `20261127052826`, `20261127064159`, `20261127070236`, `20261127071730`, `20261202220417`.
- Connections are scoped to owner, brand and account. Credentials are keyed by connection and kept server-side. OAuth attempts are owner/brand scoped. Publications and metric snapshots reference owned Calendar posts. See `20261202220421` and `20261202220458`.
- Facebook uses one globally configured Page and verifies the selected account matches before acting. TikTok has OAuth state, encrypted credential storage, refresh, connection leases and submission reconciliation. Instagram and YouTube have no verified runtime connection here. X, Grok, Reddit and Cursor are disabled in provider availability. See `dashboard/src/lib/social/{adapter,store,security,providers,facebook,tiktok,publish,sync}.ts` and `dashboard/src/app/api/{social,auth}/`.
- Local asset registries enforce use eligibility and SHA-256 at renderer intake. The private vault has review and geometry records, with fitness mocap limitations documented in `dashboard/production/creative/{V2.4,FITNESS-MOCAP}.md`. The V2.4 critic pilot measured zero held-out true-positive detections for both attempted models. License eligibility, exact asset identity and actual creative suitability are separate decisions.

## Ranked debt and migration direction

1. **Critical — creative decisions bypass the Calendar execution path.** Concept approval and manifest upload are independent. Bind a versioned brief, storyboard, visual gates and renderer selection to the execution revision. A technical pass and the timestamp-only review are insufficient for creative approval.
2. **Critical — split production identity and state.** Adopt existing content and job tables with owned Calendar linkage, revisions, leased execution and append-only events. Keep valid local caches as worker implementation details. Do an explicit compatibility cutover for legacy workspaces.
3. **High — media identity breaks at publication handoff.** Publishing forms and approved artifact are independent. Bind creative and publishing approvals separately to revision, hash, account and caption version. Preserve provider status reconciliation.
4. **High — evidence gaps.** Research uses saved evidence, critic recall is unproven, and worker status replacement loses timing and causality. Record versioned input/output references and measurable checks through the normal user path. Preserve unknown metrics and interpret local or historical evidence as such.
5. **High — provider activation lacks an auditable budget.** Reuse account-level authorization and credential isolation, require budget reservations before paid operations, and verify account capabilities live. Do not infer a connection from environment configuration.
6. **Medium — multiple renderer generations.** Preserve the standalone scripts and fixtures as reproducible experiments. Keep the reusable scene contract and separate adapters. CI definitions under `.github/workflows/` cover lint, types, unit tests, migration replay, build and planner/browser checks. These fixtures cannot establish external API access or creative readiness.

## Security boundaries

Calendar preview is owner-gated by authenticated draft lookup and local paths. The worker takes assets from operator-configured registries and verifies path containment and hashes. The current worker logs a raw exception that can contain local paths and command details. Runtime observability must use structured allowlisted failure data. Private brand storage and RLS are established by migrations, with access patterns distinct from the service-role social adapter. A valid media hash can prove identity, while a human decision is required to establish creative suitability.
