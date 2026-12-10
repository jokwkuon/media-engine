# Spoken word

**Status:** candidate, not rendered · **Observed in:** `ref-2026-12-08-spoken-word-shorts`

A short second-person reflection, narrated, shown **one word at a time** in time with the voice. Pictures hold for
3–4 s while the words change about three times a second, so the motion comes from the type, not the edit.

| Attribute | Value |
|---|---|
| hook family | second-person question about a shared feeling ("Isn't it strange how you…"), on screen by 0.25 s |
| subject | one universal feeling the brand's audience has; the product only as the last proof beat |
| framing | one word centred, inside the safe area; a slow still or clip behind (push-in is enough) |
| motion (video) | each word cuts in on its spoken onset, ~3 words/s; shots hold 3–4 s; no transition effects |
| typography | small text face for running words (brand `body`/italic), plus one [slam word](slam-word.md) per sentence |
| payoff | the last line resolves the feeling; one real product beat; brand end card, no ask beyond the brand rules |
| length | 30–45 s |

**Slots:** `script` (sentences, one keyword marked per sentence), `voice` (TTS voice id), `shots[]` (still or clip + hold), `proof` (one real screen or number), `cover_word`.

**Timing:** word onsets come from the TTS engine's own timestamps for the known script. No speech recognition
(owner decision 2026-12-07: Whisper PoC parked).

**Proof rules:** the reflection must not claim product results. The proof beat obeys the brand's claim rules
(real recording or cited number). Generated pictures must be ours or licensed; never other studios' footage.

**Fails when:** the feeling is about the product rather than the viewer; words lag the voice; more than one slam
word per sentence; a shot changes as often as the words.

**Tools:** TTS with word timestamps (to choose); template `single-word` layout for the slam beats; stills with
push-in (spend approval needed for AI stills).
