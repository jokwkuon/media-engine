# Spoken-word episode template (with the Kettle mascot)

**Status:** test renders only, nothing owner-approved (2026-12-08). Fully automated: script → local voice → word timing
→ code-drawn frames → MP4. No footage, no paid calls, no third-party assets.

Implements the technique cards `spoken-word`, `slam-word` (with depth: the mascot stands in front of the word),
`open-loop`, `series-frame` and `chat-story` (`chat.html`).

| File | What it does |
|---|---|
| `kettle.js` | **Kettle**, the draft FitWithJim mascot: a kettlebell with eyes, rubber-hose limbs and a white headband with the J. Poses: idle, look, sad, strain, lift, cheer, away, text. Drawn in SVG, original, owned by FWJ. |
| `episode.html` | Spoken-word episode. `window.STYLE`: `colour` (chosen), `mono`, `riso`. Shots per script line, slam word between background and mascot. |
| `chat.html` | Chat-story episode (no voice): bubbles, typing dots, late answer card, slam "OH.", end card. |
| `progress.script.json` | "Gym truths: PROGRESS" open-loop script, one slam word per line. |
| `scripts/voice.py` | Kokoro-82M via kokoro-onnx (Apache-2.0), local. Same setup as `ads/fitwithjim/faceless`. |
| `scripts/timing.py` | Word onsets from syllable weights snapped to energy dips (no ASR). Writes `timing.json`. |
| `scripts/render-episode.mjs` / `render-chat.mjs` | Playwright frame capture at 1080×1920, 30 fps. Encode and mix with ffmpeg. |

Run (from a work dir holding the html, `kettle.js`, `script.json`):
```sh
~/.local/share/media-engine-voice/bin/python -I scripts/voice.py script.json voice2
~/.local/share/media-engine-voice/bin/python -I scripts/timing.py          # timing.json
STYLE=colour HTML=episode.html node scripts/render-episode.mjs "$PWD" frames full
ffmpeg -framerate 30 -i frames/f%05d.jpg -i mix.wav -c:v libx264 -pix_fmt yuv420p -crf 18 -c:a aac out.mp4
```

**Art direction (decided 2026-12-08, owner gave free rein):** "colour field": one saturated ground per shot
(cobalt, coral, mustard, teal, violet) inside a rounded card on black, the black mascot with white eyes, white slam
words in Inter Display Black. This deliberately breaks the FWJ brand file's black-and-white rule **for this series
only**; product proof (numbers, UI) keeps the brand rules. Mono and riso were rendered and rejected: mono loses the
grid-stopping colour, riso's pink-on-cream slam words read weaker at phone size.

**Known gaps:** placeholder chart data (labelled on screen); word timing is estimated, not aligned; integrated
loudness lands at −15 to −16 LUFS (target −14); one mascot size per shot, no walk cycles yet.
