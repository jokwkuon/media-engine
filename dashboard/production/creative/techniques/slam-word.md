# Slam word

**Status:** candidate · **Observed in:** `ref-2026-12-08-spoken-word-shorts` · **Template:** layout `single-word` (closest)

One keyword per sentence fills the frame width in very condensed capitals while the smaller running words continue
on top of it. Where a matte exists, the subject sits **in front of** the word (depth-layered type).

| Attribute | Value |
|---|---|
| hook family | emphasis inside a running line |
| subject | the sentence's emotional noun or verb (one word) |
| framing | word spans ≥ 85 % of safe width; subject cut-out layered over it when available |
| motion (video) | lands on the spoken onset; holds while 2–4 small words pass over it; exits on the cut |
| typography | brand display face, condensed, uppercase; soft shadow for legibility over pictures |
| payoff | the viewer can rebuild the sentence from the slam words alone |

**Slots:** `word`, `layer` (`front` or `behind`), `matte` (optional cut-out of the subject).

**Fails when:** two slam words compete; the word is filler ("REALLY"); the matte is ragged at phone size.

**Tools:** template `single-word` layout; depth layering needs a subject cut-out (not built; plain `front` works without it).
