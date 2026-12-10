# Fitness and Workout Pack 06

## Intake and permissions

The original Gumroad ZIP was present in Windows Downloads and copied unchanged to the ignored fitness-mocap intake. All 70 archive members matched both extracted trees by SHA-256, including 66 animation FBXs, a UE5 guide and three UE retargeting files. The [intake inventory](evidence/v24/fitness-intake.json) records the archive digest, member checksums, durations, declared export rates, dominant key rates and bone-parent maps. Each exercise ships with a Rokoko Default, UE5 and iClone FBX. Source metadata identifies 61, 79 and 52 limb nodes respectively. All three sets total 905.75 seconds from first to last key. All 66 exports declare 60 FPS and have dominant 60 Hz key spacing. The publisher reports 60 FPS. The files establish the timing of the delivered animation and the publisher is the source for capture provenance.

The publisher permits personal and commercial project use and makes attribution optional. The terms prohibit standalone distribution, resale or repackaging of the pack. The intake inventory is the source record. The raw and fitted Blender motion bakes use the existing scene registry with `test` permissions, based on their current review state. Source archives, FBXs, editable derived libraries and assembly scenes stay in the ignored vault. [Publisher offer and terms](https://andersonrohr.gumroad.com/l/mocap_pack6)

## Reuse inventory

The durations below are from the Rokoko key timelines. Brand fit and integration work are planning assessments based on the action type and delivered files. Each proposed cut still needs a visual review before use. FitWithJim application scenes require separately sourced application footage.

| Clip | Seconds | Best initial use and integration check |
| --- | ---: | --- |
| 01 Box step up and down 01 | 48.65 | DailyGym or FitWithJim. Fit the box to the planted top foot and check alternating ground contact. |
| 02 Box step up and down 02 | 60.37 | DailyGym or FitWithJim. Compare lead foot and cadence with 01 before labeling a variation. |
| 03 Box step up and down 03 | 70.72 | FormLab comparison or DailyGym. Confirm what changes across cuts and calibrate the top surface. |
| 04 Box step up and down 04 | 64.77 | FormLab comparison or DailyGym. Check stance, turn and floor-to-box transition. |
| 05 Forward/backward run | 24.72 | DailyGym conditioning. Preserve translation and validate footfall against the floor. |
| 06 Jumping jacks | 13.67 | DailyGym or FitWithJim warm-up. Check the symmetry of landings and full reach within the portrait crop. |
| 07 Standing jump | 18.00 | FormLab takeoff/landing comparison or DailyGym. Verify airborne timing and root height. |
| 08 Stretching 01 | 21.63 | DailyGym or FitWithJim cooldown. Identify the stretch and split entry, hold and exit. |
| 09 Stretching 02 | 23.30 | DailyGym or FitWithJim cooldown. Check support contacts and range before labeling. |
| 10 Stretching 03 | 31.35 | DailyGym or FitWithJim cooldown. Check the full pose and floor or equipment contact. |
| 11 Stretching 04 | 26.82 | DailyGym or FitWithJim cooldown. Verify limb clearance and useful hold duration. |
| 12 Weighted forward lunge | 54.42 | FormLab or DailyGym. Identify the captured implement and fit front/rear foot contacts. |
| 13 Dumbbell squat | 65.52 | FormLab, DailyGym or FitWithJim. Resolve independent loads and hip depth. |
| 14 Calf raise | 43.85 | FormLab or DailyGym. Establish whether the clip uses a raised support and preserve toe pivot. |
| 15 Barbell upright row | 42.53 | DailyGym. Fit a rigid bar to two hands and check shoulder and wrist trajectories. |
| 16 Barbell curl | 46.07 | FormLab or DailyGym. Keep bar pose independent of the actor and review elbow and grip motion. |
| 17 Dumbbell curl rotation | 47.88 | FormLab or FitWithJim. Track each implement and preserve forearm rotation. |
| 18 Dumbbell lateral raise | 43.08 | FormLab or DailyGym. Match the two dumbbells and shoulder/hand paths. |
| 19 Seated row | 45.82 | DailyGym after machine fit. Check seat, feet, handle travel and cable continuity. |
| 20 Pec deck | 54.38 | DailyGym after machine fit. Fit seat and machine pivot to both arm paths. |
| 21 Bench press | 46.50 | FormLab review test. Compare measured equipment, wrists, pad support and any rack transition. |
| 22 Biceps pose | 11.72 | DailyGym or FitWithJim interstitial. Use as an authored pose beat and review shoulder and hand silhouette. |

## Bench transfer and reproduction

The selected input is `mocap/Rokoko_Default/21_Bench_Press.fbx` within the pack. Its two meshes are Newton character meshes. The press has no tracked bar object. The two 30 FPS raw bakes map 52 body and finger bones and include all 1,396 samples from source frames 0–2790 inclusive. The fitted review uses 150 samples from frames 340–638, every second source frame, with a bench-space alignment, separate floor plants and two grips on an independently animated bar. The bar trajectory is reconstructed from the midpoint and horizontal angle of the retargeted wrist pair. The V2.3 equipment system drives two hand IK controls in each shot. The fitted wardrobe replaces the body textures, adds skinned shirt and shorts shells and colors the shoe regions. The original Rocketbox libraries remain available in the vault.

The equipment review variants shorten the barbell to 2.20 m and the dumbbell to 0.42 m along their length axes. They preserve transverse dimensions. The bar origin sits on its shaft and the central grip diameter is approximately 29.1 mm. The bench pad is 0.458 m high, 1.244 m long and 0.344 m wide. The rack's original metal mesh contains a parked loaded bar, removed for the review shot. Rack position was adjusted after early frames showed bar/rack intersections. This loaded interval excludes a hook approach and rack contact.

Run these commands from `dashboard/` with Blender 4.5.3 and the existing V2.4 libraries in place.

```sh
vault="$PWD/production-output/asset-vault"
intake="$vault/intake/fitness-mocap"
pack=Mocap_Pack_06_Fitness_and_Workout
blender -b -t 4 --factory-startup --disable-autoexec --python-exit-code 1 \
  --python production/creative/assets/fitness-intake.py -- \
  "$intake/$pack.zip" "/mnt/c/Users/USER/Documents/$pack" "$intake/$pack" \
  production/creative/evidence/v24/fitness-intake.json
blender -b -t 4 --factory-startup --disable-autoexec --python-exit-code 1 \
  --python production/creative/assets/bench-review.py -- "$vault" --full-capture
blender -b -t 4 --factory-startup --disable-autoexec --python-exit-code 1 \
  --python production/creative/assets/bench-review.py -- "$vault"
node production/creative/assets/build-local-registry.mjs "$vault"
MEDIA_BLENDER_DEVICE=CUDA node production/creative/assets/render-bench-review.mjs "$vault" native 01
MEDIA_BLENDER_DEVICE=CUDA node production/creative/assets/render-bench-review.mjs "$vault" native 02
```

Run `inspect-bench-review.py` under Blender on each saved `shot.blend`, passing the JSON output path after `--`. The tool checks each evaluated mesh frame for wrist-target distance, proximity of sampled hand vertices to the shaft, rack intersections, sole heights, pad deltas, chest clearance and shirt/body intersections. Box and machine fits for the other clips remain at intake.

## Native motion review

| Rig | Five-second video | Frame 69 | Geometry |
| --- | --- | --- | --- |
| Rocketbox 01 | [MP4](evidence/v24/bench-review-01.mp4) | [Native still](evidence/v24/bench-review-01-low.jpg) | [150-frame measurements](evidence/v24/bench-geometry-01.json) |
| Rocketbox 02 | [MP4](evidence/v24/bench-review-02.mp4) | [Native still](evidence/v24/bench-review-02-low.jpg) | [150-frame measurements](evidence/v24/bench-geometry-02.json) |

Both clips decode at 1080 × 1920 with 150 frames at 30 FPS. All 300 rendered frames were inspected in order on contact sheets, with detail inspection around the low point. Both encodes were played at 1× in Chromium. The five seconds show a held upper position, one clear descent and ascent, and another hold. The bottom is frame 69. The camera keeps the soles, bar ends and elbows visible for review. At this size and angle, individual fingers and upper-back contact remain difficult to judge. The [review record](evidence/v24/bench-review-summary.json) binds the assets, media hashes, playback results and per-rig measurements.

- Both wrist targets stayed within 0.002 mm throughout the loaded interval, and the rack intersected the bar mesh on zero frames. The hand meshes intersect the bar around the grip, so wrist tracking alone cannot establish a clean wrap. Hook engagement and reracking remain untested.
- Sampled soles stayed within 1.6 mm above the floor. The pelvis penetrated the nominal pad plane by roughly 7–16 mm across the two rigs. The upper back ranged from a few millimeters below the pad plane to 11 mm above it, and the sampled rear head stayed roughly 10–11 cm above the pad. These are geometric measurements without load or pressure data.
- The bar travels about 0.30 m. The minimum shaft-to-chest vertical proxy is about 9–10 cm and the lowest frame reads as a partial press. Residual shirt/body intersections occur throughout. The second avatar retains a padded knee silhouette from the original football mesh. Both clips remain review evidence.
- The native V2.3 integration regression, unit and creative readiness tests passed. The scene renderer still reports creative status as pending and publishing as disabled.

## FormLab gates

The [rerun of the production preflight](evidence/v24/fitness-formlab-preflight.json) remains blocked. The render manifest is executable for test use. FormLab still needs its separately fitted finish-and-rack, prep-and-press and quiet-rest actions, approved shot markers, matched two-athlete staging, and style and asset signoffs tied to the exact production files. Specialist movement review and operator approval are pending. Publishing is disabled.
