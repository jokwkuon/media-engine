# Spoken-word episode template

## Make a new episode without Claude (quick start)

1. **Setup once** (Linux/WSL): `ffmpeg`, Node 18+ with `npm i -g playwright && npx playwright install chromium`,
   the voice venv: `python3 -m venv ~/.local/share/media-engine-voice && ~/.local/share/media-engine-voice/bin/pip install kokoro-onnx soundfile numpy`,
   then download `kokoro-v1.0.onnx` and `voices-v1.0.bin` from the kokoro-onnx GitHub release `model-files-v1.0`
   into `~/.local/share/media-engine-voice/models/`. Fonts: Inter, plus Anton and Playfair Display (google/fonts on GitHub) in `~/.fonts`.
2. **Write a script** by copying `discipline-hud.script.json` (HUD look) or `quiet.script.json` (poster look):
   one line per narrated sentence, `slam` = the big word, `keys` = words to underline.
   Keep the open loop: ask in line 1, answer in the last line.
3. **Run** `./make-episode.sh hud my.script.json out.mp4` (or `quiet` / `unseen` instead of `hud`). About 3–5 minutes on a laptop.

Limits: `hud.html` and `quiet.html` animate specific beats by line number (e.g. the stat unlocks on line 8). A script with
a different story keeps the look but the beats need editing in the html: search for `st(` / `at(` (line start / word time).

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

## Update 2026-12-08 (owner): pure viral content, no app, no mascot

The owner rejected Kettle ("Kettle sucks") and set the goal as videos that go viral, not app promotion. `unseen.html`
is the current direction: "cinematic silhouette posters", all drawn in code: gradient skies, glow, god rays, rain,
starfields, layered ridges, one human silhouette per scene, grain and vignette; Anton slam words and Playfair Display
italic running words (both OFL, fetched from github.com/google/fonts; other font/image hosts are blocked in the cloud
sandbox). `scripts/piano.py` synthesises a soft Am–F–C–G piano bed (no samples). Script: `unseen.script.json`.

`quiet.html` (2026-12-08): gym-audience episode "QUIET" (the gym as the one place your mind goes quiet). Adds gym, bench, doorway and mirror scenes to the silhouette-poster set.

`hud.html` (2026-12-08): "life as a game HUD" episode (DISCIPLINE). Glowing pawn figures on black, stat panels that count
(MOTIVATION drops, a HIDDEN STAT unlocks as DISCIPLINE), crowd that cheers then leaves, day grid that fills, karaoke
captions (whole line faint, spoken words solid, keywords underlined, active keyword boxed). Something changes on screen
about every second; no cuts. Modelled on the grammar of owner-shared references (technique only, nothing copied).
`timing.json` lines need a `key` flag per word (added from the script `keys`).
