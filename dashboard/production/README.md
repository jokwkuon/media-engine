# Media Engine V2 production lab

[Open the V2.1 flagship cuts and production notes](creative/showcase/README.md)

[Open the 12-video gallery](demo/index.html) · [Job log](evidence/jobs.jsonl) · [Quality fixtures](evidence/qc-fixtures.json) · [Asset registry](assets.json) · [Tool and research review](RESEARCH.md)

The gallery contains 12 original nine-second prototypes, three per production format. Each entry includes its MP4, nine-frame contact sheet, source manifest, and quality report. All clips export as 1080 × 1920 H.264 with AAC at 30 FPS. The authoring canvas is 540 × 960. These clips are illustrative motion graphics and require editorial review before publication.

## Install and run

From `dashboard`, use Node 24, Python 3.14, Git, `flock` from util-linux, and DejaVu fonts 2.37. WSL2 can run the CPU renderer with no GPU, Docker, service credentials, public endpoint, or hosted project.

```sh
npm ci
python3 -m venv .venv
.venv/bin/pip install -r production/requirements.txt
export MEDIA_PYTHON="$PWD/.venv/bin/python"

# One job or the complete catalog.
production/run production-output elbow-arc
production/run production-output all

# Reproduce the logged batch and inject a black second scene into the first job.
set -o pipefail
production/run production-output all --inject-black | tee production-output/jobs.jsonl
python3 production/package-demo.py production-output production-output/jobs.jsonl production-output/gallery
```

Open the gallery HTML from disk or serve its directory with `python3 -m http.server 8787 --bind 127.0.0.1 --directory production-output/gallery`. `MEDIA_FONT_DIR` can point to the directory holding DejaVu TTFs. The tested Python wheel bundles FFmpeg 7.0.2. `MEDIA_FFMPEG` selects a different local binary if needed.

With Ollama bound to loopback, `production/benchmark` exercises the dashboard's LangChain Ollama adapter and records the installed model digest, bytes, time and sampled GPU memory. For the vision test, use the first frame shown in the rest-clock contact sheet as a standalone JPEG, then run `node production/benchmark-vision.mjs qwen3-vl:4b path/to/frame.jpg` or select `qwen3-vl:8b`. Run model processes one at a time. The vision test unloads the selected model when its trials finish.

## Execution and state

```mermaid
flowchart LR
  Manifest[Curated catalog and Zod manifest] --> Evidence[Evidence and storyboard checks]
  Evidence --> Render[Deterministic scene rendering]
  Render --> Review[Full decoded scene review]
  Review -->|Repairable finding, one retry| Render
  Review -->|Retry exhausted or execution error| Quarantine
  Review -->|All scenes pass| Assemble[Assemble, decode and verify export]
  Assemble -->|Pass| Gallery[Prototype with editorial review required]
  Assemble -->|Fail| Quarantine
```

The CLI reuses LangGraph and Zod from the application. A revision incorporates the manifest, render implementation and reported runtime versions. The worker holds a single local OS lock and writes scene checkpoints atomically. On restart, a scene with a matching SHA-256 and passing checkpoint can be reused. A stopped process releases its OS lock. The worker records PID, periodic heartbeat, timestamps, render and review duration, and terminal status. Signal cancellation interrupts child operations and a 60-second timeout bounds each child invocation. Each failing technical scene gets at most one repair attempt per invocation. The defect fixture is generated only with the explicit flag. It demonstrates replacing the failed scene while retaining the other passing scenes.

Job directories retain temporary and quarantined material for diagnosis. The gallery packager accepts the completed batch log and includes completed technical exports. Publishing has no executable path. The worker runs the curated catalog offline and performs no network research or generative inference when rendering.

The local additive migration extends the existing `production_jobs` relationship with brand playbooks, asset records, creative revisions, asset references, research evidence and scene attempts. Authenticated owners can read their own records under RLS. Database mutations are reserved to the backend role. Composite foreign keys enforce owner and brand scope. Referenced assets are protected from individual deletion. Existing hosted records and publish settings were left untouched. The file worker does not upload or sync to Supabase.

### Format specifications

| Format | Three-beat structure | Animation and framing | Sound and editorial gate |
| --- | --- | --- | --- |
| Scientific experiment | Question, controlled comparison, scoped result | Side-by-side study markers on a dark grid. The result scene marks the supported comparison. The graphic illustrates study design. | Generated metronomic pulse. Each result requires a matching curated finding and DOI. |
| Visual gym parable | Everyday object, change of context, final reframe | Wide, alternate and close views of objects in a stylized spotlight. An object carries the story through three caption beats. | Original synthesized stings. No stock footage, logos or sampled music. |
| Workout chart | Name the motion, isolate its joint, follow the return | Fixed geometric figure over a chart with highlighted action. The three-second movement cycles return toward neutral before cut. | Pulses only. Schematic reference pending professional movement review. |
| Mobility routine | Setup, small action, return or swap | Warm editorial palette with a circular movement trace. Stable caption placement and an animated action cue. | Pulses only. No treatment claim. Professional review required for motion and cues. |

### Brand playbooks

Prototype identities are isolated in the catalog. They do not create dashboard or hosted brand records. All six use original sound or audio with documented rights. The prototype batch uses synthesized tones and no sampled music.

| Brand | Audience and voice | Typography and color | Template and character | Prohibited style and evidence policy | Objective |
| --- | --- | --- | --- | --- | --- |
| FitWithJim, primary product | Recreational lifters. Clear and encouraging. | DejaVu Sans Bold, black and white (forest/cream/lime rejected 2026-12-07) | Workout chart with joint diagram | Body shaming and numerical promises. Review movement cues. | Exercise-library engagement |
| DailyGym | New gym users. Brief and direct. | DejaVu Sans Bold, navy, gold | Field-guide workout chart with joint diagram | Intimidation and hustle slogans. Review movement cues. | Saves |
| FormLab | Evidence-curious lifters. Precise and qualified. | DejaVu Sans Bold, dark teal, mint | Laboratory experiment without a presenter | Invented data visualizations. Match claims to primary studies and relevant cohorts. | Study engagement |
| GymMindset | Lifters building a habit. Quiet and observant. | DejaVu Serif Bold, plum, copper | Visual parable with gym objects as protagonists | Transformation promises and shouting. Use original fictional scripts. | Completion and replays |
| Walk It Off | Desk workers taking a break. Gentle and concise. | DejaVu Serif Bold, paper, indigo, rust | Mobility routine with joint diagram and arc | Treatment claims and forced ranges. Review exercise cues. | Saves and routine completion |
| Gym Ranked | Gear and programming enthusiasts. Opinionated with stated criteria. | DejaVu Sans Bold, violet, pink | Side-by-side study comparison without a presenter | Undisclosed sponsorship and universal rankings. Disclose the comparison basis and limits. | Discussion and shares |

## Verification and costs

The batch log records actual job timing and repair count. A repeat invocation of the repaired job reused its scene checkpoints and passed export review in 1.04 seconds. Per-scene timings include rendering and technical checks. See the fixture JSON for detected frame and time ranges. The first calibration attempt at −55 dB mistook low-motion sequences for frozen output. The retained −72 dB configuration was tested against the production batch plus clean, black, exactly frozen, clipped and truncated fixtures. Full-frame decoding covered every exported frame. [FFprobe](evidence/ffprobe.jsonl) independently confirmed 270 frames, 30 FPS, 1080 × 1920, H.264 and AAC on all twelve clips. [Chromium](evidence/gallery-browser.jsonl) loaded the first decoded frame of every MP4. Contact sheets were visually reviewed for every title, with sampled frames across all three scenes. Clip checks cover decode, frame count, dimensions, FPS, black and frozen ranges and audio peak. Programmatic text bounds use a common editorial safe area. Platform-specific overlays, automated anatomy assessment, OCR, reference originality and rights judgment are outside the validated quality gate.

Paid API usage was **$0**. Estimated electricity per clip, in USD, is wall seconds × 0.09 kW × $0.25/kWh ÷ 3600. This assumes 90 W average system draw and a $0.25/kWh tariff. See [per-video estimates](evidence/economics.csv). GPU inference was a separate benchmark and excluded from clip cost. Labor and hardware depreciation are excluded.

## Remaining work

- Obtain authorized reference footage and complete native-frame analysis and contact sheets.
- Validate Blender and integrate HyperFrames beyond its offline smoke test. Build and independently review the specified rigged characters, environments, equipment, and twenty motion loops. The current parables are 2D object stories and the movement charts are schematics.
- Add content discovery, review-grounded research ingestion, durable shared job leasing, multi-worker claims, a performance feedback loop, and persistent retry policies that survive repeated CLI invocations. The current lock handles one host and one cooperating worker. It is not a distributed lease.
- Complete specialist models, OCR, pose, speech and visual review benchmarks and calibrate on real failure modes. Add platform variants, metrics, experiments and economics integration. Gate autopilot on independent creative and safety review, platform OAuth and explicit policies.

### HyperFrames smoke test

Install the isolated lock with `npm --prefix production/hyperframes ci --ignore-scripts`. With FFmpeg and FFprobe on PATH and `PUPPETEER_EXECUTABLE_PATH` set to a Chromium headless shell, run

```sh
HYPERFRAMES_NO_TELEMETRY=1 production/hyperframes/node_modules/.bin/hyperframes render \
  production/hyperframes/plate --workers 1 --output production-output/hyperframes-smoke.mp4
```

The successful WSL2 test used screenshot capture and software rendering. HyperFrames requires temporary and output volumes above its disk-space threshold.
