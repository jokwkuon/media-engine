# Issue 13 local production sources

These scripts assemble two original review films. Place them in the ignored run directory beside the existing workstation libraries.

```sh
mkdir -p dashboard/production-output/viral-reference-benchmark/source
cp -n dashboard/production/creative/viral-benchmark/* dashboard/production-output/viral-reference-benchmark/source/
cd dashboard/production-output/viral-reference-benchmark
```

Follow [the shot plans and reproduction commands](storyboards.md). Cues and edit timing are in `manifest.json`, the original synth mix is in `edit.py`, and staging and movement are in `stage.py`. The saved `.blend` scenes and checkpoint images are generated locally. The scripts assume the existing Media Engine asset vault, Blender 4.5.3, FFmpeg, the local Python environment, and the Lato fonts. CUDA with GPU Open Image Denoise was used for the native exports. See [asset and research notes](asset-and-research.md) for rights, provenance and scientific claims.

The local run directory also holds the original reference analyses, mobile style directions, motion tests, render revisions, frame-review grids, FFprobe results, and media. Competitor footage and restricted capture sources remain local. The Rocketbox rig has a repository test designation. These exports were made for private review via the standalone renderer.
