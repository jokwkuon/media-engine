# Media Engine V2.1 local production

Start with the [V2 creative audit](AUDIT.md). The new workflow writes only to local output directories. Publishing is disabled. It makes no hosted database calls. The V2 worker still owns the existing evidence check, scene checkpoints, technical export gate and one technical retry. V2.1 adds a validated file-manifest entry point for that worker.

## Reference analysis

Use [the authorized intake directory](../references/README.md). Install the Python requirements in an isolated environment, supply its interpreter as `MEDIA_PYTHON`, and run the Ollama server on loopback with `qwen3-vl:8b-instruct` available. Set `MEDIA_VISION_MODEL` to evaluate another local checkpoint.

```sh
python3 -m venv production-output/v21-venv
production-output/v21-venv/bin/pip install -r production/creative/requirements.txt
export MEDIA_PYTHON="$PWD/production-output/v21-venv/bin/python"
export XDG_RUNTIME_DIR="$PWD/production-output"
production/creative/run reference production/demo/rest-clock/video.mp4 production-output/reference-rest-clock
```

OpenCV handles decoding, luma and sampled dense optical flow. PySceneDetect marks content changes with a documented threshold. FFmpeg measures silence boundaries and supplies mono PCM for energy-onset candidates on the first audio stream. Qwen3-VL describes composition, visible type, lighting, apparent camera or subject movement and narrative beats, then synthesizes a specification. Use `--measure-only` to run without Ollama. For clips with text-only changes on the same background, calibrate `--threshold` against known cuts. The Rest Clock example detected the 3s and 6s edits at threshold 3. Gradual or low-area cuts may be missed. Optical flow captures pixel movement and can mix motion from the subject, camera, and overlays. Timing is based on nominal frame rate, so variable-rate footage needs timestamp verification. The model sees contact sheets and measured silence, so attribution of effects, music, voices, and sound events still requires listening.

## Blender and HyperFrames

Blender 4.5.3 LTS with MPFB 2.0.18 was tested locally with the core MPFB asset revision `d9648f3257a0b9712281d466245f30d656250154`. Install MPFB in Blender’s user extension repository. `character.py` uses the default `user_default` repository name. Set `XDG_RUNTIME_DIR` to the same location for all cooperating local jobs. Acquire the V2 OS lock before launching Blender CUDA, ComfyUI, or other GPU work.

```sh
blender -b --python-exit-code 1 --python production/creative/character.py -- production-output/mara.blend
blender -b production-output/mara.blend --python-exit-code 1 --python production/creative/studio.py -- shoulder production-output/plates/shoulder --device CUDA --samples 20
blender -b production-output/mara.blend --python-exit-code 1 --python production/creative/studio.py -- neck production-output/plates/neck --device CUDA --samples 20
blender -b --factory-startup --python-exit-code 1 --python production/creative/studio.py -- gym production-output/plates/gym --device CUDA --samples 20
for movement in shoulder neck; do
  ffmpeg -framerate 30 -i "production-output/plates/$movement/frame-%04d.png" \
    -vf hqdn3d=1.1:0.9:2:1.7 -c:v libx264 -pix_fmt yuv420p -crf 17 "production-output/plates/$movement.mp4"
done
```

The two movement studies use a human mesh with a weighted FK rig, keyframed arm or neck motion, soft area lights and a matte ceramic finish. They are unloaded exercises. The geometry report samples joint orientation, bilateral positions and the loop seam. A static foot bone does not by itself prove sole-to-floor contact or correct biomechanics. GymMindset uses an original 3D bench, note and dumbbells as the story’s three visual anchors.

Install the pinned HyperFrames CLI with `npm --prefix production/hyperframes ci --ignore-scripts`. Supply FFmpeg and FFprobe on PATH, Chromium headless via `PUPPETEER_EXECUTABLE_PATH`, and local DejaVu fonts. Set `TMPDIR` to a volume with enough free space. HyperFrames builds native 1080 × 1920 timed titles, chart graphics, transitions and the sound edit. A browser gate checks authored labels, rendered text bounds and overlaps between selected visual regions. FFmpeg adds the Blender exercise loop to an authored window after HyperFrames finishes the graphics. The software-only browser uses a separate local lock from GPU work.

```sh
production/creative/run flagship production-output/films production-output/plates formlab
production/creative/run flagship production-output/films production-output/plates gymmindset
production/creative/run flagship production-output/films production-output/plates dailygym
production/creative/run flagship production-output/films production-output/plates walk-it-off
```

Each revision contains the MP4, time-coded contact sheet, full-resolution scene previews, editable HyperFrames files, manifest and quality JSON. Use the default Reels layout or pass `tiktok` to change the title-safe platform insets. The runner hashes sources and reuses an output only after checking its technical report and the final file digest.

## Unattended concepts and quality evidence

```sh
production/creative/run original production-output/original FormLab \
  "How does one minute versus three minutes of rest change strength after eight weeks?"
production/creative/run benchmark PATH_TO_MOVEMENT_SCENE_CONTACT_SHEET production-output/defect-benchmark
```

The original job retrieves from the local approved evidence corpus. LangChain pitches three directions using local `qwen3:8b`. LangGraph selects an eligible direction, freezes the supported study text and conditions in the manifest, and invokes the V2 technical worker. The creative node invokes Qwen3-VL and stores findings by scene, time range and element. The graph can attempt one eligible copy repair and reassess it. Parables support hook, typography and clipping edits. Scientific comparisons support an opening-question edit while preserving the rest of the study text. Use `--resume ORIGINAL_ID` with the same brief to continue a recorded direction. The repaired cut is selected only when it passes the technical gate and the model returns fewer findings in an otherwise complete assessment. Scientific and movement review remain distinct. Brand memory is a local title/premise record and exact repeat guard. Similarity detection and open-ended source discovery remain experimental.

The defect benchmark generates one clean control and eight labeled synthetic variants. Its JSON records model failures, expected defects, detections, additional findings and missed defects separately. Findings are advisory until independently verified. The benchmark is not a generalization claim.

## Tool status and rights

| Tool | Status and evaluation |
| --- | --- |
| FFmpeg, OpenCV, PySceneDetect | Invoked locally by the reference pipeline. FFmpeg also gates every final video. |
| Blender 4.5.3 LTS, Cycles and MPFB | Integrated for scripted staging, camera and render, with CUDA validated on an RTX 3060. MPFB core assets are CC0. |
| MakeHuman | Evaluated as a source of compatible bodies and rigs. MPFB was chosen for a scriptable Blender-native path. Only core assets have the stated CC0 terms. |
| Adobe Mixamo | Evaluated as a commercial-use motion source. The official FAQ allows royalty-free use in commercial projects. No Mixamo files are included or used. |
| FreeMoCap | Evaluated as an own-footage multi-camera capture and Blender retargeting option. No performer recording or calibrated multi-camera capture was supplied. No motion was inferred from absent footage. |
| HyperFrames 0.9.104 | Integrated for native graphics, motion, transitions, audio and platform layouts. Actual Blender exercise motion is composited from the rendered plates. |
| Qwen3-VL 8B | Integrated into reference analysis, the original job graph and defect benchmark. Read the runtime evidence for failures and measured coverage. |
| ComfyUI and FLUX.2 Klein 4B | Installed and invoked through a local four-step FP8 workflow. The reviewed gym-floor texture is confined to the FormLab backdrop. No generation was used for exercise movement. |

[MPFB terms](https://github.com/makehumancommunity/mpfb2/blob/master/LICENSE.md) · [MakeHuman core asset terms](https://www.makehumancommunity.org/about/license.html) · [Adobe Mixamo FAQ](https://helpx.adobe.com/creative-cloud/faq/mixamo-faq.html) · [FreeMoCap documentation](https://docs.freemocap.org/about/faq/) · [FLUX.2 model licenses](https://github.com/black-forest-labs/flux2) · [FormLab primary trial](https://pubmed.ncbi.nlm.nih.gov/26605807/)

## Delivered evidence

[Flagship cuts, editable assets and comparison](showcase/README.md)

- The V2 regression injected a deliberately black second scene, repaired it once, and reused the resulting revision on the next invocation. The first run took 11.86 seconds and the repeat took 1.92 seconds. [Repair log](evidence/v2-repair.jsonl) · [Checkpoint reuse log](evidence/v2-checkpoint-reuse.jsonl)
- The intake example uses the checked-in Rest Clock prototype. At threshold 3, PySceneDetect recovered the three authored beats and FFmpeg/OpenCV measured 12 audio energy onsets. The Instruct model generated a specification and occasionally treated the contact sheet’s three samples as three panels within the video itself. Review those descriptions before reuse. [Measurements](evidence/v2-rest-clock-measurements.json) · [Model specification](evidence/v2-rest-clock-specification.json)
- Qwen3-VL 8B Instruct returned all nine fixture assessments and identified two of the eight injected defects. It also flagged the clean control for two defects. The measured miss rate makes the vision output advisory. The separate deterministic layout, technical and pose checks still gate or inform their own areas. [Fixture results](evidence/defect-benchmark/results.json)
- The cost sheet records measured graphics and review wall times, plus Blender timings. The Walk It Off plate timing sums completed frame-reported times across an interrupted and resumed run, including observed stalls. It is an outlier and unsuitable for throughput planning. Electricity uses assumed 90 W CPU stages, 180 W GPU stages and $0.25/kWh. No power meter or paid API was used. [Cost sheet](evidence/flagship-costs.csv)
- ComfyUI generated a 768 × 1024 texture at four steps in 19.85 seconds end to end with 8,885 MiB sampled peak GPU memory on the RTX 3060. The run used local FP8 distilled FLUX.2 Klein 4B weights, Qwen 3 4B FP4 text encoder and FLUX.2 VAE. The darkened texture serves only as decorative background in FormLab. [Benchmark](evidence/flux-klein-benchmark.json) · [Editable workflow](showcase/plates/lab/workflow-api.json) · [Texture](showcase/plates/lab/gym-floor.png)
- The browser layout gate returned no findings on all four cuts. In a separate FormLab fixture it found the injected 7-minute label and left-edge clipping. The V2 worker also rejected the same class of study-label mismatch before rendering a file manifest. [Deterministic layout fixture](evidence/deterministic-layout-fixture.json)
