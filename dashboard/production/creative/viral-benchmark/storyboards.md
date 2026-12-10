# Storyboards and shot plans

## DailyGym · 29 seconds

The lead is a moving athlete and a compact opening question answered in five cut blocks. Each block begins with a planted top position and uses a matched pace and graphic treatment. Cool front-edge fill, a broad directional warm key and a cool separation light reveal form. A neutral training surface provides contact shadows. Lato typography uses a high-contrast title and a single lower cue. A synthesized pulse runs throughout, with a higher transient on changes.

| Time | Visual | Cue and edit |
|---|---|---|
| 0.00–5.80 | Three-quarter side angle. Original Rocketbox athlete demonstrates standard placement, with head, both feet and the near hand visible. | “5 WAYS TO PUSH UP” immediately. Change to “STANDARD” at 1.8 s. Explain shoulder-width placement. |
| 5.80–11.60 | Higher frontal angle. Shift both hands in toward the torso. | “CLOSE GRIP.” Hard cut on the reset with a cue tone. |
| 11.60–17.40 | Matched frontal angle. Keep the same exercise plane with a wider palm spread. | “WIDER GRIP.” Same scale makes width change legible. |
| 17.40–23.20 | Three-quarter angle with rounded rectangular hand support. | “HANDS ELEVATED.” Explain the lighter starting point. |
| 23.20–29.00 | Side-on angle with raised toe support. | “FEET ELEVATED.” Explain greater load through hands. End after the rep returns to its top position. |

## GymScience · 16 seconds

Same character, stage and three-quarter angle in two matched crops. The lighter and heavier loads are visible from relative plate dimensions. Arm bends and returned weights remain in view while the advice changes. A single key/fill/rim design protects visual equivalence. Two treatment colors encode the conditions. Motion continues through title changes. Synthetic music plays underneath and a short reminder sound marks each information reveal.

| Time | Visual | Cue |
|---|---|---|
| 0.00–2.80 | Both panels start low with small versus large plates and perform curls at distinct cadences. | “DO YOU NEED HEAVY WEIGHTS?” |
| 2.80–7.00 | Same conditions continue. Use cycle contrast to show different typical rep quantities. | “MAKE THE SET CHALLENGING.” |
| 7.00–12.00 | Maintain matched bodies and crops through the first payoff. | “BOTH CAN BUILD MUSCLE.” Qualify the message by proximity to failure. |
| 12.00–16.00 | Same comparison with the strength takeaway. | “TRAIN HEAVIER FOR MAX STRENGTH.” |

## Direction selection

DailyGym selects the three-quarter treatment for the lead because the torso and floor contact read together. The profile and frontal variations are used where elevation and spacing matter most. GymScience selects the three-quarter arm view because facing farther to the side hides the trailing hand and frontal staging makes the shape of the curl harder to read. The torso crop in the comparison keeps the curls bigger than the full-body test. Style candidates and the earlier motion tests document the decisions and remain available for review.

## Reproduction from this directory

```sh
for spec in 'standard 0' 'close 2' 'wide 2' 'incline 0' 'decline 1' 'light 0' 'heavy 0'; do
  set -- $spec
  ../v21-tools/blender-4.5.3-linux-x64/blender -b -t 5 --python-exit-code 1 --python source/stage.py -- "$@"
done
for shot in standard-0 close-2 wide-2 incline-0 decline-1; do
  bash source/render-shots.sh master cuda "$shot"
done
for shot in light-0 heavy-0; do
  MEDIA_BENCHMARK_SCENE_ROOT=grip-revision bash source/render-shots.sh revised cuda "$shot"
done
../v21-tools/venv/bin/python source/edit.py master daily
../v21-tools/venv/bin/python source/edit.py revised science
```

The Blender scenes pack their copy of the character images. The renderer writes one checkpoint per frame and uses native portrait dimensions for final editing. The independent edit manifest keeps text and timings editable. If editing scene geometry, use a separate render revision or rerender that shot’s frames before recomposing. The pipeline assumes the local vault and tool paths, plus FFmpeg and local Lato fonts. CPU can be selected in place of CUDA with a larger time budget. DailyGym reuses support heights, hand positions, moves and camera choices. GymScience reuses the paired crops, tempo and material treatments. A different exercise requires new movement authoring and equipment fit; changed coaching copy or comparison data can be edited directly.
