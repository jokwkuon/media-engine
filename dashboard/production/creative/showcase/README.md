# V2.1 flagship review cuts

The four local cuts export at 1080 × 1920 and 30 FPS with original authored audio. They passed full-decode technical and layout checks. Editorial approval remains open.

| Film | MP4 | Full-resolution scene previews | Contact sheet | Production record |
| --- | --- | --- | --- | --- |
| FormLab · Under the rest clock | [16s video](formlab/video.mp4) | [1](formlab/preview-1.jpg) · [2](formlab/preview-2.jpg) · [3](formlab/preview-3.jpg) | [Contact sheet](formlab/contact.jpg) | [Manifest](formlab/manifest.json) · [Quality](formlab/quality.json) |
| GymMindset · The second set | [17s video](gymmindset/video.mp4) | [1](gymmindset/preview-1.jpg) · [2](gymmindset/preview-2.jpg) · [3](gymmindset/preview-3.jpg) | [Contact sheet](gymmindset/contact.jpg) | [Manifest](gymmindset/manifest.json) · [Quality](gymmindset/quality.json) |
| DailyGym · The side raise | [16s video](dailygym/video.mp4) | [1](dailygym/preview-1.jpg) · [2](dailygym/preview-2.jpg) · [3](dailygym/preview-3.jpg) · [4](dailygym/preview-4.jpg) | [Contact sheet](dailygym/contact.jpg) | [Manifest](dailygym/manifest.json) · [Quality](dailygym/quality.json) |
| Walk It Off · A desk break for your neck | [16s video](walk-it-off/video.mp4) | [1](walk-it-off/preview-1.jpg) · [2](walk-it-off/preview-2.jpg) · [3](walk-it-off/preview-3.jpg) · [4](walk-it-off/preview-4.jpg) | [Contact sheet](walk-it-off/contact.jpg) | [Manifest](walk-it-off/manifest.json) · [Quality](walk-it-off/quality.json) |

## Editorial judgment

| Film | Change from V2 | Remaining creative issue |
| --- | --- | --- |
| FormLab | A 1:3 timed comparison, trial-design panel and scoped result replace the identical dials. Trial size, duration and endpoints can be read without relying on fine print. | Typography and motion carry the explanation. The result beat has a lot of unused visual space, and its progress animation cannot convey effect sizes. The on-screen claim is limited to the two strength tests in the cited trial. |
| GymMindset | The opener shows one dumbbell and an empty bench. A readable invitation and a second dumbbell create an actual reveal. The camera moves from wide to insert to a second angle under warm and cool practical lighting. | The friendship is implied through objects and copy. There is no character performance, and the artificial gym still reads as a sparse interior render. |
| DailyGym | A weighted anatomical mesh, soft shadows and a clear full-body stage replace the stick-figure demonstration. Four repetitions make the ascent and return visible. | The repeated straight-on view helps comparison but limits instruction. The mannequin finish and upper-arm silhouette could be refined. Movement and cue approval require a specialist. |
| Walk It Off | The tighter camera and phase guide make the smaller movement more visible. The warmer palette and quieter sound edit distinguish it from the DailyGym chart. | The facial material and empty eye sockets are conspicuous in close framing. A subtler guide and a more complete character would improve the shot. The movement is a two-sided neck-tilt study. |

Audio for the four cuts was authored separately. FormLab uses timed clicks, GymMindset uses a rising tonal motif, DailyGym marks a four-second cadence, and Walk It Off uses longer decays. A subjective listening and creative approval pass remains open.

[Independent FFprobe results](../evidence/flagship-ffprobe.jsonl) · [Measured render times and estimated electricity costs](../evidence/flagship-costs.csv) · [Original V2 creative audit](../AUDIT.md) · [FormLab primary trial](https://pubmed.ncbi.nlm.nih.gov/26605807/)

## Editable assets

Open the [MPFB-based character](plates/mara.blend), [GymMindset stage](plates/gym/gym.blend), [DailyGym movement](plates/shoulder/shoulder.blend) or [Walk It Off movement](plates/neck/neck.blend) in Blender. The rendered plates sit alongside the Blender sources. The [HyperFrames edit](../films/editor.mjs), [art direction](../films/design.css), [sound edit and composite](../films/deliver.py) and [manifests](../films/manifest.json) are editable source files. Use this directory’s `plates` folder as the plate argument to the render command in the [production guide](../README.md).

The character derives from MPFB’s CC0 core body and skin weights. Stage geometry, lighting and audio were authored locally. The final GymMindset opener was repaired with a CPU render. The insert and ending retain their CUDA plates. No licensed third-party footage or motion capture appears in these cuts.

[MPFB asset terms](https://github.com/makehumancommunity/mpfb2/blob/master/LICENSE.md) · [Shoulder geometry](../evidence/shoulder-motion.json) · [Neck geometry](../evidence/neck-motion.json)

## Unattended job evidence

Qwen3 generated three directions for a FormLab brief. LangGraph selected and rendered a new script, froze the evidence text, and ran the existing V2 scene and full-export checks. The initial thinking checkpoint exhausted its output budget during visual review. Resuming the saved job with the Instruct checkpoint completed the scene assessments. The result has an awkward hook and inherits the V2 layout. It proves generation beyond hardcoded titles and the handoff to local quality review. It requires editorial approval.

[Video](original-job/video.mp4) · [Pitch record](original-job/pitch.json) · [Manifest](original-job/manifest.json) · [Creative review](original-job/creative-quality.json) · [Technical review](original-job/quality.json)
