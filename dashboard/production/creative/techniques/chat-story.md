# Chat story

**Status:** candidate, test-rendered (`templates/spoken-word-episode/chat.html`) · **Observed in:** `ref-2026-12-08-open-loop-carousel`

A recurring character plus message bubbles that tell a tiny story; each slide or beat adds one bubble. Works as an
8-slide carousel or a 15–25 s video.

| Attribute | Value |
|---|---|
| hook family | a relatable text exchange ("did you train today?" / "…") |
| subject | one recurring character (illustrated, owned by the brand) and one other voice |
| framing | character cut-out at one side, message card at the other, one accent colour |
| payoff | the last bubble or slide answers the loop; the final slide is the brand mark |

**Slots:** `character` (owned asset), `bubbles[]` (sender, text, delay), `answer_slide`.

**Fails when:** the character isn't owned by the brand; bubbles imitate a real app's chrome closely (e.g. iMessage);
the story needs reading speed above 3 words/s.

**FitWithJim character:** Kettle (draft), `templates/spoken-word-episode/kettle.js`.
