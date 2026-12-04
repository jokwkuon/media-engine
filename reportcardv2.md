# Viral Benchmark V2 reportcard

Started 2026-12-03 on `production/viral-reference-benchmark` at `59ec1871b1129b627227ef5bc805c11bcbce374b`. Stage 1 only. Human approval is required before either complete render. All paths are repository-relative unless indicated. Prior run is `dashboard/production-output/viral-reference-benchmark`. V2 is the sibling `viral-reference-benchmark-v2`. Dashboard input blob at start was `8232a1b64d8c8a00786d8be33db1984fd7c8f6c0`.

## Running tool and command log

Commands ran in Bash from the repository root unless shown otherwise. The complete render and edit commands are recorded below as they are exercised.

1. Shell via `functions.exec → exec_command`: `pwd; git status --short --branch; git log -4 --oneline; rg --files --hidden -g AGENTS.md -g '*reportcard*' -g '!node_modules' -g '!.git'; ls -la; ls -la dashboard/production`. Confirmed branch, prior commit and user edit in `dashboard/src/app/page.tsx`.
2. Read `cat reportcard dashboard/AGENTS.md`. Inventoried `find dashboard/production/creative dashboard/production/references dashboard/production-output -maxdepth 3 -type f | sort | head -220`, `command -v blender ffmpeg python3`, `du -h -d 2 dashboard/production-output | sort -h | tail -30`. No system Blender on PATH. Discovered GitHub issue, Higgsfield balance and background Blender tools in `ALL_TOOLS` using `/github.*issue|bl_get_skill|higgsfield.*balance/`. Used standalone Blender for a reproducible local workflow.
3. GitHub read `mcp__codex_apps__github_fetch_issue({repository_full_name:"jokwkuon/media-engine",issue_number:13})`. Confirmed open, private review scope and original three posts. Web search queries: “push up hand position Cogley 2005 narrow wide EMG Ebben elevation push up kinetic”, “Schoenfeld resistance load hypertrophy strength low high load meta analysis Morton 2016 PubMed”, “Blender human base meshes license CC0 MPFB MakeHuman assets license Z-Anatomy CC BY SA”. Inspected `ls -la dashboard/production/creative/viral-benchmark`, `ls dashboard/production-output`, `find dashboard/production-output -maxdepth 4 \( -name blender -o -iname '*mara*' -o -iname '*license*' -o -iname '*reference*' \) | head -90`, `command -v ffmpeg python3`, `git hash-object dashboard/src/app/page.tsx`, `ls -lh dashboard/production/references`.
4. In the prior output directory, ran `ls -la` and `find . -maxdepth 2 -type f | grep -v '/frames' | head -160`. Read all five tracked prose/manifest files with `cat dashboard/production/creative/viral-benchmark/{README.md,manifest.json,asset-and-research.md,storyboards.md,Rocketbox-LICENSE.md}`. Checked prior tool binaries with `ls -l dashboard/production-output/v21-tools/{blender,venv/bin/python}`, bundle contents with `unzip -l dashboard/production-output/asset-vault/intake/human-base-meshes-v1.4.1.zip | head -35`, and UTC with `date -u +%FT%TZ`.
5. Created the V2 output and source directories with `mkdir -p dashboard/production-output/viral-reference-benchmark-v2 dashboard/production/creative/viral-benchmark-v2`. Read the previous run's `references/analysis.md`, `qa/quality-review.md`, tracked `stage.py` and `geometry.py`. Listed reference evidence with `find "$p/references" -maxdepth 2 -type f | sort | head -70` where `p` was the prior output directory. Opened `v21-character/mara.blend` in local Blender 4.5.3 with `-b -t 4 --python-expr` and printed scene objects, mesh vertex count, rig names, matrix and rest joint coordinates. Found a skinned 19,158-vertex MPFB mesh, identity transforms, clavicles, finger segments and toe bones.
6. Looked up source generation with `rg -n 'mara.blend|Mara · anatomical' dashboard/production -g '*.py' -g '*.md'`; read `character.py`, first 200 lines of `studio.py` and root `.gitignore`. Inspected `asset-vault/previews/mpfb-mara.png` with `view_image`; neutral preexisting body, good silhouette and articulated hands, weak definition in neutral material. Ran `nvidia-smi -L`, `ls -l /dev/nvidia*`, `ls -l dashboard/production-output/v21-tools/bin`, `ls /usr/share/fonts/truetype`, and the prior venv Python's `import PIL,cv2;print(PIL.__version__,cv2.__version__)`. GPU unavailable in this runtime, Pillow 12.2/OpenCV 5.1 available.
7. Extracted only the local Studio Blender bundle member with `unzip -p dashboard/production-output/asset-vault/intake/human-base-meshes-v1.4.1.zip human-base-meshes-bundle-v1.4.1/human_base_meshes_bundle.blend > dashboard/production-output/viral-reference-benchmark-v2/studio-mesh-library.blend`. Used Blender library inspection via `bpy.data.libraries.load` to list all objects and collections. `addon_utils.enable('bl_ext.user_default.mpfb')` failed, and `ls -la /home/user/.config/blender/4.5/extensions/user_default` confirmed the extension was absent in this host profile. Saved MPFB scene remains usable. Ran `nproc`, `command -v espeak espeak-ng`, listed local ComfyUI model files, prior source files, HyperFrames files and asset source-review folders. Looked up Rohr inventory with `rg -i 'mocap|rohr' dashboard/production-output/viral-reference-benchmark/vault-inventory.txt | head -28` and reviewed MPFB asset terms with `head -45 dashboard/production-output/v21-tools/mpfb2/LICENSE.ASSETS.md`. No VO synthesis executable found by that probe. Local FLUX Klein and Wan 2.2 weights are present.

8. Authored `stage.py` with local shell heredoc. Initial `bone.constraints.clear()` call failed on Blender's RNA collection. Read the failure log and replaced it with explicit constraint removal. The original style loop used the saved Mara input for all five shots and `-t 8`. Its first DailyGym plate cropped the subject at both frame edges, and the first GymScience plate showed a palm/handle fit problem and hard wall/floor break. Viewed the reduced JPEGs with `view_image`; the reduced JPEGs came from `ffmpeg -v error -i "$p/$shot/plate.png" -vf scale=405:720 -frames:v 1 "$p/$shot-look.jpg"`. Preserved the initial completed probes under `first-probes/` in V2 before changing source.
9. Web read Cogley, Ebben, Morton and Robinson PubMed pages by PMID 16095413, 21873902, 27174923 and 38970765. The Ebben and Robinson PubMed pages returned challenge pages, so searched “Ebben 2011 kinetic analysis several variations push up 21873902 hands feet elevated vertical ground reaction forces” and “Robinson 2024 proximity to failure muscle hypertrophy meta regression 38970765”. Used the article PDF and author manuscript. Additional searches “site:studio.blender.org Human Base Meshes 1.4.1 CC0 blender studio demo files”, “site:blender.org download demo files human base meshes 1.4.1 CC0”, “site:z-anatomy.com Z anatomy CC BY SA license”, and “Z-Anatomy github license CC BY SA anatomy models Kervyn”. Citations, commercial-use scope and draft scripts are in `editorial.md`.
10. MPFB recovery. Ran local Blender with `-b -t 4 --python-exit-code 1 --python-expr` and added the source `mpfb2/src` path in the expression. `addon_utils.enable('mpfb')` tried to create default user settings in the read-only home. Setting `BLENDER_USER_CONFIG` alone did not change the add-on's chosen resource root. Setting `XDG_CONFIG_HOME` moved state to the run directory but direct source import still lacked extension context. Created a symlink at `$p/xdg/blender/4.5/extensions/user_default/mpfb` and tried `addon_utils.enable('bl_ext.user_default.mpfb')`; initial registration still lacked preferences. Passing `default_set=True` solved it. Logs `mpfb-probe.log`, `mpfb-xdg.log`, `mpfb-extension.log`, `mpfb-default-set.log`. Authored and ran `body.py` for a broader athletic variant. Used local Blender inspection of initial saved bones to set mask heights and rig dimensions. Verified installed HyperFrames version via `cat dashboard/production/hyperframes/package.json`.
11. Authored and ran `compare.py` (initial reference mode). It logs every FFmpeg and FFprobe argument to `comparisons/reference-commands.json`, samples the three references and two V1 cuts, full-decodes all five audio/video pairs and probes all five. Used `view_image` on `comparisons/references-samples.jpg` and `comparisons/prior-output-samples.jpg`. Cross-checked prior audio via the prior audio analysis, speech probe and signal logs. Collected the remaining tracked V1 production Python/shell/browser sources via `cat dashboard/production/creative/viral-benchmark/{edit.py,render.py,render-shots.sh,verify-media.sh,playback.cjs,reference_metrics.py,frame-review.py,review-boards.py} > "$p/prior-source-review.txt"` (415 lines). Read the earlier creative review alongside observed frames.
12. Higgsfield catalog only. Discovered `mcp__codex_apps__higgsfield_models_list` via `ALL_TOOLS`, then called `{type:"video",input:"image",limit:4,context:"Evaluate available reference-image video tools for private fitness preview production."}`. It returned reference-conditioned video models including Seedance. This supports an offline design comparison, and received no media or paid job. Local ComfyUI/FLUX/Wan were evaluated through the model inventory and previous local results. A background plate is a potential use. The exercise plane required deterministic contact, legible silhouette, equipment attachment and editability. Blender CPU produced these controls. FFmpeg and Pillow gave direct control over one text layer and audio mux. HyperFrames was available for HTML composition but unnecessary for this small edit scope.
13. Iteration commands used `python3 - <<'PY'` for source substitutions, `sed -i` for the Blender constraints and diagnostic filter correction, and `cp -a` for preserved V2 drafts. Revised still lens fit to horizontal, replaced visible horizon with a studio return, changed stage materials, reduced surface bump, tested transparent ink portrait, and widened the visible push-up pose. Saved outputs from subsequent still attempts inside `style-refinement/`. Viewed reduced 324×576 and 405×720 JPEGs with `view_image` on DailyGym, GymScience, sculpture, ink, and lighter-load proofs. Original clips and V1 cuts remain in place.
14. First bounded motion: parallel Blender calls with `-t 6 --python-exit-code 1 --python "$s/stage.py" -- "$shot" "$p" --motion`, once per lane. Saved original motion scenes and partial render frames. Used `check_scene.py` to inspect rendered-scene transforms and sampled surfaces. First diagnostic hit an IndexError because the MPFB Mask modifier removed helper vertices, changing indices. Disabled topology-changing modifiers in the diagnostic evaluation and restricted sampling to the original body group. Main motion render was interrupted after enough frames were saved to expose defects (`write_stdin`, session 11303, Ctrl-C, exit 130). No full-length render was started.
15. Engineering the repairs. Used saved `--motion --scene-only` cases under `motion-refinement/` to measure revised poses with `check_scene.py`. A 120-frame survey showed last-pass push-up arm length stretch eliminated at `.275` top plank angle, but the elbow started at 39.6° flexion. Earlier geometry at `.33` top angle had effectively 0° top elbow flexion and stretched the arm 20.5 mm and forearm 21.2 mm. Left fingertip penetration on the early pass approached 24 mm and toe penetration 8.6 mm. Proposed approval revision uses a `.290` top angle with revised wrist height and finger pitch. The curl's early sampled handle included up to 68 hand vertices inside a 12 mm radius. Ran grid fit over two local grip offsets and six frames via `probe_grip.py`; chose .077 m along the forearm and .047 m palmar offset, with many nearby vertices in the probe. The full scene check below records remaining penetration. Measurements are mesh-vertex proxies and an authored rig, with no force/pressure or clinical review.
16. Authored editable `compose.py` for the print treatment, screen copy, directional arrows, original seeded stereo guide music, FFmpeg encoding, decode, metadata assertions and consecutive-frame sheets. Exact FFmpeg arguments are serialized by the scripts. Authored `editorial.md` with research and rights. Created `input-sha256.txt` using `sha256sum dashboard/production/references/*.mp4 dashboard/production-output/v21-character/mara.blend dashboard/production-output/viral-reference-benchmark/delivery/*.mp4`. Used `git diff --check`, `git status --short --branch`, `git check-ignore dashboard/production/references/fitprotocol-pushups.mp4` and `git hash-object dashboard/src/app/page.tsx` for change scope. Sampled progress via `find ... -name 'frame-*.png' | wc -l`, `tail` on named Blender logs, `ls -l`, `date -u +%FT%TZ` and `df -h` on the V2 directory.

## Direct V1 and competitor review

The private contact sheets label timestamps so observations can be reviewed from the original clips. V1 scores are historic evaluation data and the requested creative rejection controls this rebuild.

| Item | Observed comparison and design response |
|---|---|
| Fit Protocol push-ups | A featureless athletic silhouette and exaggerated torso make torso motion easy to follow. Red muscle regions travel with the chest/shoulders. Broad bright highlights and strong edge separation make anatomy clear on a dark floor. The low frontal introduction nearly fills the phone width. Higher front shots compare grip positions and a stronger overhead/top change introduces pike. Rapid transitions and continuous narration carry the rhythm. The V1 body baseline is small, with digital wardrobe details, muted diffuse lighting, and long holds under a fixed header and boxed cue. V2 uses a more tightly framed clay study, an elbow-focused cut, modeled contact and a separate standing anatomy plate. |
| IRON load | Simplified figures have very little facial detail. Large circular plates, spot pools and cyan/orange pairing let the viewer see the condition before reading fine type. The fixed comparison changes visually when the chart advances and the result arrives. V1 borrowed the lowest-value aspect of that rhythm: the fixed composition, but added repeated title/header regions and a lower cue. V2 puts the same single-arm curl and two plate sizes in matched style frames, then uses a separate camera on the working arm for the motion study. The storyboard adds a short parallel comparison only where it answers a question. |
| IRON mind-muscle | The metallic arm fragments isolate the moving segment. Local light around the weight versus the biceps conveys focus. The elbow stays visually anchored, and the plate shows time and result changes through graphics while the camera stays stable. V1's unchanging full-figure pair leaves arm details and grip small. V2 tests a cut to the upper arm and grip, using shape and lighting to carry the cue. The original percentages, figure assets and composition are excluded. |
| Sound | Prior waveform/speech evidence supports narrated A and music-led B/C. V1's original synth accents signal edits but carry little technique context and have no narration. V2 provides a calm original voice script for DailyGym and a music-led study for GymScience. The MP4s use short original synthesis beds. Narrator performance and subjective mix review are pending. |

## Reproduction inputs

The tools are Blender 4.5.3 LTS, system FFmpeg/FFprobe, and the existing venv with Python, Pillow 12.2, OpenCV 5.1 and NumPy. Lato fonts are at `/usr/share/fonts/truetype/lato`. The rigged Mara input is the preexisting local `v21-character/mara.blend`. If rebuilding Mara, use `dashboard/production/creative/character.py` with the same workspace-local MPFB configuration below. The report and shaders form the editable production source together with the generated Blender scenes. All comparison inputs require the original local files named in `compare.py`.

```bash
p=dashboard/production-output/viral-reference-benchmark-v2
s=dashboard/production/creative/viral-benchmark-v2
tools_dir=dashboard/production-output/v21-tools
b="$tools_dir/blender-4.5.3-linux-x64/blender"
py="$tools_dir/venv/bin/python"
m=dashboard/production-output/v21-character/mara.blend

mkdir -p "$p"/{style-refinement,final-studies,xdg/blender/4.5/extensions/user_default}
if test ! -L "$p/xdg/blender/4.5/extensions/user_default/mpfb"; then
  ln -s "$PWD/$tools_dir/mpfb2/src/mpfb" "$p/xdg/blender/4.5/extensions/user_default/mpfb"
fi
XDG_CONFIG_HOME="$PWD/$p/xdg" "$b" -b -t 4 --python-exit-code 1 --python "$s/body.py" -- "$p/athlete.blend" > "$p/body.log" 2>&1
"$py" "$s/compare.py" "$p"

for shot in daily science sculpture ink load; do
  case "$shot" in daily|ink) body="$m";; *) body="$p/athlete.blend";; esac
  "$b" -b "$body" -t 3 --python-exit-code 1 --python "$s/stage.py" -- "$shot" "$p/style-refinement" > "$p/style-refinement/$shot-style.log" 2>&1 || exit 1
done
"$py" "$s/compose.py" "$p" style --plates "$p/style-refinement"

for shot in daily science; do
  case "$shot" in daily) body="$m";; *) body="$p/athlete.blend";; esac
  "$b" -b "$body" -t 5 --python-exit-code 1 --python "$s/stage.py" -- "$shot" "$p/final-studies" --motion > "$p/final-studies/$shot-render.log" 2>&1 || exit 1
  "$b" -b "$p/final-studies/$shot/motion.blend" -t 2 --python-exit-code 1 --python "$s/check_scene.py" -- "$p/final-studies/$shot/geometry.json" > "$p/final-studies/$shot-check.log" 2>&1 || exit 1
done
"$py" "$s/compose.py" "$p" motion --plates "$p/final-studies"
"$py" "$s/compare.py" "$p" --v2
```

The actual approval runs dispatched the two lane render/check jobs in parallel and saved run-specific geometry probes; the serial commands reproduce the outputs with lower CPU contention. The style render batch was started before the final two small motion adjustments, so contact and grip offsets in the style plates and the test clips can differ. Under each V2 study folder, `motion.blend` stores the authored pose curves, detailed scene and test camera cuts. The MP4 motion plates have reduced CPU render resolution and are upscaled in the 1080 × 1920 edit. Still direction frames are rendered at native 1080 × 1920.

## Final approval pass and differences from intermediate passes

- `ollama list` ran read-only and showed Qwen3-VL 4B, 8B and 8B Instruct. No V2 inference was used in approval. V1 reported timeouts and unhelpful thinking-only output. The frame review here used direct images and local measurements.
- Imported the local Rohr `mocap/Rokoko_Default/17_Dumbbell_Curl_Rotation.fbx` into an empty Blender scene via `bpy.ops.import_scene.fbx(filepath=os.environ["V2_MOCAP_PROBE"])`. Recorded action and joint names in `mocap-probe.log`. Import found a 61-bone armature and 2,874 frames at 60 fps. No capture data was appended to either deliverable. A retarget and separate hand-to-handle fit are needed before using that movement in production.
- `view_image` checks covered daily and science style JPEGs, first frames and the science detail/curl reversal. `ffmpeg -v error -y -i INPUT -vf scale=324:576 -frames:v 1 REVIEW.jpg` made smaller review images. Inspected the initial and revised `three-directions.jpg` and the standalone sculpture and lighter loading render. Moved metal headlines above the head and relocated the width annotation toward the hands.
- The second DailyGym buildup held the planted wrist joint and reduced stretch, but its surface palm was still about 18–19 mm above the floor. In `palm-refinement/`, lowered the hand to 24 mm wrist height, lowered the toe control 4 mm, shortened the body tilt from .290 to .264, and tested finger pitch. A per-group Blender diagnostic found that the thumb accounted for the low vertex, while fingertip mesh still sat high. The final `contact-repair/` scene changes the finger and thumb pitches independently. Measured contact in the final DailyGym scene: minimum palm 1.12–2.28 mm above floor, minimum finger about 2.98 mm, and toe about 0.91 mm in sampled poses. The rig stays in a bent-elbow high position at about 30° from full extension. The final upper/lower arm length variations are below 0.001 mm in the sampled bone series. Elbow flexion peaked around 105°. The left upper-arm angular step peaked about 3.7°/frame. Remaining rework for full production includes a coaching-reviewed top position and modeling believable pressure at the pads.
- Final GymScience grip audit sampled a closest vertex around 11.3–12.5 mm from the axis of a 12 mm radius handle, with zero or one sampled vertex inside, down from up to 68 in the first diagnostic. Left elbow flexion spans about 13–127° and segment lengths are stable within 0.001 mm in the saved rig. The near arm turns up to 7.73° in one frame, with the greatest motion between turnaround points. Matching equipment and finger wrap is demonstrable in the macro cut. The left thumb and right idle arm read stiff, and the skin material does not model independent biceps volume change. This is a designed motion example under a heavy-looking load.
- Bounded render recovery. The first revised style batch exited 143 during the optional full-body sculpture angle. Kept the completed crop and reran `ink` and `load` separately with `-t 4`. The previous partial DailyGym take survived under `first-probes/daily-motion-pass-two`. Interrupted the second motion group using `write_stdin` Ctrl-C (session 67610, exit 130) after validating the contact repair. Copied `contact-repair/daily` to `final-studies/daily`. Validated the 67 existing GymScience plate files with `PIL.Image.verify()`, with incomplete files set aside by the probe if present. The first resume command ended with signal 143. Switched to the atomic 12-frame checkpoints in `render_study.py`, which preserve complete plates across process interruptions.
- The final style board contains Clay movement study (warm directional shape and a three-quarter body-line demonstration), Printed coaching plate (overhead contour, quantized green ink, hatching and a hand-width arrow), and Cast-metal training study (broader athletic proportions, directional/specular separation and weight-size variations). Clay and print share Mara's base rig, while the cast-metal study uses the more muscular MPFB build. The three visual systems are distinct. The clay and cast-metal body additions are core mesh adjustments and procedural materials, with no anatomical atlas included.
- V2 has targeted improvements in screen occupancy, typography, cut scale, lighting separation, and the use of visual landmarks for education. Prior reference fidelity is still a higher bar for muscle structure and deformation. The masks are conceptual regions, with surface definition below the Fit Protocol sculpt. More exercises, actual changes in effort with load, audio performance and the full scientific narrative remain in the approved-production storyboard.

```bash
# Resume missing plates in short batches. Each batch is safe after interruption.
for shot in daily science; do
  while [ "$(find "$p/final-studies/$shot" -name 'frame-*.png' | wc -l)" -lt 120 ]; do
    "$b" -b "$p/final-studies/$shot/motion.blend" -t 6 --python-exit-code 1 \
      --python "$s/render_study.py" -- "$p/final-studies/$shot" --limit 12 || exit 1
  done
done
"$py" "$s/measure_edit.py" "$p"
sha256sum -c "$p/input-sha256.txt"
```

## Review files

All media in this list are under `dashboard/production-output/viral-reference-benchmark-v2/`. For private review only.

| What to inspect | Files |
|---|---|
| Three visual directions | `three-directions.jpg`, `daily-style.png`, `ink-style.png`, `science-style.png` |
| Anatomical visualization and weight comparison | `sculpture-style.png`, `load-style.png`, `science-style.png`, `dailygym-contact-proof.png` |
| DailyGym | `dailygym-motion-test.mp4`, `dailygym-turnaround.jpg`, `dailygym-camera-cut.jpg`, `dailygym-second-turnaround.jpg` |
| GymScience | `gymscience-motion-test.mp4`, `gymscience-turnaround.jpg`, `gymscience-camera-cut.jpg`, `gymscience-second-turnaround.jpg` |
| Visual benchmarks | `comparisons/dailygym-v1-v2-reference.jpg`, `comparisons/gymscience-v1-v2-references.jpg`, plus the initial samples for all references and both prior cuts |
| Editable media | `final-studies/{daily,science}/motion.blend` and `style-refinement/{daily,science,sculpture,ink,load}/style.blend` |
| Science, original rough scripts, and rights | `dashboard/production/creative/viral-benchmark-v2/editorial.md` |

Full-length production depends on human signoff on the direction, shot framing, character anatomy and the exercise motion visible here. The DailyGym approval clip covers the baseline press. The GymScience approval clip covers a heavy-looking curl at one tempo with wide and tighter shots. Lighter and heavier are shown together in style review, while fatigue and training outcomes are in the draft editorial plan. Additional exercises, motion-capture retargeting, a performed voiceover and final mix remain outside the approved preview scope.

### Final command details

- Used local Blender again with `bpy.data.libraries.load` on `studio-mesh-library.blend` to inspect the male realistic and male/female stylized meshes. The realistic body was 10,582 vertices with Multires. Each stylized body was 12,502 vertices. These selected bodies had zero vertex groups or appended armatures. See `studio-library-probe.log`.
- Re-read the complete `qa/quality-review.md` and the captured 415 lines of V1 production support source. Parsed all 1,137 lines of the vault inventory with Python into `prior-inventory-summary.json`. Verified original media/mannequin checksums with `sha256sum -c "$p/input-sha256.txt"`.
- Independently ran `ffmpeg -hide_banner -i "$f" -map 0:a:0 -af ebur128=peak=true -f null -` on the three original references. Measured integrated loudness was −14.2, −18.8 and −15.0 LUFS, respectively. The last rounded reading differs from the prior −14.9 by 0.1 LU; true peaks match prior notes. Played no creator audio in the V2 edit. The scope of source audio assessment is the recorded speech probe plus current audio measurement.
- Composed the two approval clips separately with `"$py" "$s/compose.py" "$p" motion --plates "$p/final-studies" --lane science` and the same command with `--lane daily`. The script captures exact per-lane FFmpeg/FFprobe argv under `motion-science-commands.json` and `motion-daily-commands.json`. It uses seeded original stereo cues, H.264, AAC, H.264 faststart and a full FFmpeg `-xerror` decode plus metadata check. Visual QA opened turnaround and cut sheets with `view_image`.
- Native contact proof command: `V2_NATIVE_PROOF="$PWD/$p/dailygym-contact-proof.png" "$b" -b "$p/final-studies/daily/motion.blend" -t 4 --python-exit-code 1 --python-expr "import bpy,os; s=bpy.context.scene; s.frame_set(46); s.render.resolution_percentage=100; s.render.filepath=os.environ['V2_NATIVE_PROOF']; bpy.ops.render.render(write_still=True)"`. Recorded under `dailygym-contact-proof.log`.

### Verified approval exports and save checkpoint

Both exports fully decoded and completed a rate-limited FFmpeg playback pass using `ffmpeg -hide_banner -readrate 1 -xerror -i "$p/$name-motion-test.mp4" -map 0:v:0 -map 0:a:0 -af ebur128=peak=true -f null -`. The playback pass measures decoder timing. The visual checks used ordered images, and subjective listening is pending. Removed the motion arrow during the push-up ascent and ended the curl leader before the weight occluded its target. Preserved the prior edits in `first-probes/edit/`, then reran the two-lane `compose.py`, `compare.py --v2`, `measure_edit.py` and both playback checks.

| Check | DailyGym | GymScience |
|---|---:|---:|
| Export duration and rate | 4.000 s, 120 frames, 30 fps | 4.000 s, 120 frames, 30 fps |
| Streams | 1080 × 1920 H.264 and 48 kHz stereo AAC | 1080 × 1920 H.264 and 48 kHz stereo AAC |
| Loudness and true peak | −19.4 LUFS, −1.8 dBFS | −19.5 LUFS, −2.2 dBFS |
| Completed plate write time, summed | 345.63 s | 462.57 s |

Per-frame render time is summed from Blender logs across concurrent invocations. The last recomposition was launched at about 11:46 UTC, roughly 23 minutes after the initial inspection. The save turn resumed with a later wall clock. Native DailyGym contact proof render took 45.36 s during concurrent work. Paid provider spend was $0. Computation and electricity were local and unmetered. `approval-sha256.txt` verifies the delivered style PNGs, MP4s and private boards. Compiled V2 Python with `python3 -m compileall -q dashboard/production/creative/viral-benchmark-v2`. Confirmed the dashboard file hash matches preflight.

Save scope for the user's checkpoint request is `git add -- reportcardv2.md dashboard/production/creative/viral-benchmark-v2`, `git diff --cached --check`, and `git commit -m "Save Viral Benchmark V2 approval previews workflow"`. Delivery artifacts remain in the ignored output directory. The review gate remains open for the user's creative decision.

## Recovery and revised approval previews

Resumed from GitHub issue [#13 recovery checkpoint](https://github.com/jokwkuon/media-engine/issues/13#issuecomment-7399947657) and local commit `0ede87b187da8a988ee90cf61cc70a6cc89ed27f`. Read the reportcard and issue comments, then pushed the exact commit using `git push origin 0ede87b:refs/heads/backup/viral-benchmark-v2-2026-12-03`. The sandboxed readback could not resolve GitHub. The network-authorized `git ls-remote --heads origin refs/heads/backup/viral-benchmark-v2-2026-12-03` returned the exact full commit ID. The backup branch is reserved for that checkpoint. The unrelated dashboard edit remained in the worktree.

Both original checksum manifests passed `sha256sum -c`. Blender 4.5.3 opened all 25 pre-existing V2 `.blend` files in background mode and printed their filenames and object counts to `revision-02/blender-checkpoint-audit.log`. Pillow decoded 19 checkpoint JPG/PNG images, including the comparison boards. Both prior motion tests passed `ffmpeg -v error -xerror -i INPUT -map 0:v:0 -map 0:a:0 -f null -`. Each prior lane has 120 saved source plates.

### Private storage and production records

Read the Supabase skill and product changelog. The connected Supabase tool queried the existing hosted project, using SELECT only. Both buckets are private. The asset library accepts JPEG, PNG and WebP up to 6 MiB and uses owner-scoped uploads. The production bucket had zero objects, and the hosted job and artifact tables had zero rows. Source lookup used `git grep -n 'storeProductionArtifact\|claim_production_job'` and the tracked `durable-artifacts.mjs` plus the private production artifact migration. The approved production path takes a genuine owner-approved creative revision and a current running job with an unexpired worker lease before reserving the object. The helper verifies bytes after download before finalizing the record. This run had no qualifying job or lease, and the requested creative gate is still pending. The cloud upload and remote record registration are blocked on that path. No SQL writes, fabricated state, alternate bucket writes, or paid operations occurred.

Prepared the local archive `revision-02/original-assets-0ede87b.tar.gz` from an explicit 17-file allowlist of original production scenes, previews and style images. The working directory for the archive commands was the V2 output root. Used `xargs -d '\n' sha256sum < revision-02/backup-files.txt > revision-02/backup-contents.sha256`, `tar -czf revision-02/original-assets-0ede87b.tar.gz -T revision-02/backup-files.txt revision-02/backup-contents.sha256` and `sha256sum` for the archive. Python reopened the archive, checked its membership against the allowlist, and verified each file stream with `hashlib.file_digest(content, 'sha256')`. The restricted comparison boards, reference media, vendor library and credentials were excluded. This archive is a verified local backup; a verified Supabase upload remains pending.

### Motion repair

- DailyGym derives its shoulder lift from the rig's upper- and lower-arm lengths and a 5° target, then eases that lift out toward the bottom. It keeps the existing wrist/toe targets and original staging. A Blender bilateral check measured both elbows at 5.000° at frame 1, 104.816° at frame 46, and 4.999° at frame 80. The earlier high position measured about 30°. The 120-frame survey measured sub-millimeter hand and toe stability and sub-millimeter arm-length variation. At sampled frames, the palm remains within approximately 0.3–2.3 mm of the ground. This is a posed contact check.
- GymScience uses the same athlete, studio and synchronized camera cuts. The lighter model is animated for two approximately two-second cycles. The existing verified heavier four-second source plates supply the other condition. Matching crop and load labels make the two motions comparable. The cadence is authored for illustration.
- Saved revised scenes and new media under `revision-02`. Original files and source plates stayed in place.

```bash
p=dashboard/production-output/viral-reference-benchmark-v2
r="$p/revision-02"
s=dashboard/production/creative/viral-benchmark-v2
tools_dir=dashboard/production-output/v21-tools
b="$tools_dir/blender-4.5.3-linux-x64/blender"
py="$tools_dir/venv/bin/python"
"$b" -b dashboard/production-output/v21-character/mara.blend -t 5 --python-exit-code 1 --python "$s/stage.py" -- daily "$r" --motion --scene-only --extended-top
"$b" -b "$p/athlete.blend" -t 5 --python-exit-code 1 --python "$s/stage.py" -- load "$r" --motion --scene-only
for lane in daily load; do
  "$b" -b "$r/$lane/motion.blend" -t 3 --python-exit-code 1 --python "$s/check_scene.py" -- "$r/$lane/geometry.json" || exit 1
  while [ "$(find "$r/$lane" -name 'frame-*.png' | wc -l)" -lt 120 ]; do
    "$b" -b "$r/$lane/motion.blend" -t 6 --python-exit-code 1 --python "$s/render_study.py" -- "$r/$lane" --limit 12 || exit 1
  done
done
"$py" "$s/compose.py" "$r" motion --plates "$r" --heavy-plates "$p/final-studies/science"
"$py" "$s/compare.py" "$r" --v2 --previous-v2 "$p"
"$py" "$s/measure_edit.py" "$r"
```

The lane scene/check/render commands ran concurrently, with logs in `revision-02/{daily,load}.log`. Both clips remain approval previews.

### Revised export verification and issue update

Both revised previews passed the complete FFmpeg video/audio decode in the composer and a second `-readrate 1 -xerror` playback pass. FFprobe and OpenCV verified 120 frames, 4.000 seconds, 1080 × 1920 H.264 at 30 fps and AAC per export. Used `view_image` on working crop probes and the matching before/after JPGs. The first paired edit clipped a dumbbell at part of its arc. Retained that cut under `revision-02/first-edit/`, widened each panel's vertical framing, then reran `compose.py --lane science`, `compare.py --v2 --previous-v2`, `measure_edit.py`, and the GymScience rate-limited decode. Both loads and their grips are visible in the final paired comparison samples. Playback verification measures decoding, and the motion and mix still need human creative review.

`revision-02/revised-approval.sha256` covers both revised clips, both before/after boards and both new editable scenes. Rechecked the original approval checksum manifest afterward. The local archive is 55,877,557 bytes and has SHA-256 `67dabfc5f32b2153d8946584f32de90b0daa86e2b0ced124230ce18f619720ae`. A presence-only configuration check found no hosted worker service-role or secret key in the current shell and dashboard configuration. No credential values were printed. Verified Python with `python3 -m compileall -q dashboard/production/creative/viral-benchmark-v2` and whitespace with `git diff --check`. Posted verified results and the Supabase blocker using the GitHub issue comment tool. [Issue #13 update](https://github.com/jokwkuon/media-engine/issues/13#issuecomment-7400344546)

Saved the revised report and three production scripts as a local Git checkpoint. The isolated remote branch retains the exact original checkpoint. Human approval is pending for both four-second studies.
