# Series frame

**Status:** candidate, process · **Observed in:** `ref-2026-12-08-spoken-word-shorts`

Every episode of a series shares one frame shape and one cover rule, so the profile grid reads as a set and a viewer
recognises the next episode in the feed before reading it.

| Attribute | Value |
|---|---|
| framing | one fixed card shape on the brand ground (the reference used a rounded square on black inside 9:16) |
| cover | the episode's topic as one or two words in the slam-word style, plus one picture; nothing else |
| series rule | same type, frame and sound bed across episodes; only words, pictures and colour accent change |

**Slots:** `series_id`, `cover_word`, `accent` (from brand tokens).

**Part numbering:** a series may end on "part N+1" only when that part exists (observed in `ref-2026-12-08-niche-explainer`).

**Fails when:** covers show UI that is unreadable at grid size; episodes drift in type or frame.

**Where it lives:** the brand file `tokens` (frame shape) and the job spec (`series_id`); the review checks a 3×3 grid
mock at phone scale before posting.
