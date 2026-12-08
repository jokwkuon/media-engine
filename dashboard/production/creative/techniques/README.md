# Technique cards

Reusable ways to communicate, written for **any brand**. A card never holds a brand's colours, fonts, copy or footage:
those come from `.agents/skills/media-engine-art-direction/brands/<brand>.json` (`tokens`) and from the job spec.
This follows master spec v0.2 §3.3: references and their rights are stored apart from the techniques drawn from them.

| File | What it holds |
|---|---|
| `references.json` | Where each technique was observed: source, date, what was seen, evidence state, rights. Never copied assets. |
| `*.md` | One technique each, with the creative attributes from spec §3.3, its slots, the tools that already render it, proof rules and failure modes. |

How a card is used:

1. A brief picks one or more cards (spec §3.1: every brief names at least one reusable technique).
2. The job spec fills the card's slots with the brand's verified claims and real assets.
3. A template renders it. `production/creative/templates/product-panel/` implements the product panel, hero number,
   data trail and single word layouts. HyperFrames registry items (v0.9.104) are named where they already do the motion.
4. Review uses the art-direction skill's hard rejects and phone-scale sheets; the owner approves an exact artifact.

A card becomes "proven" only after an owner-approved artifact uses it **and** a second subject or brand reuses it
(spec §6 F2). Until then every card here is `candidate`.

| Card | Status | Implemented in |
|---|---|---|
| [product-panel](product-panel.md) | candidate | template layouts `panel`, `carousel` |
| [hero-number](hero-number.md) | candidate | template layout `hero-number` |
| [data-trail](data-trail.md) | candidate | template `trail()`; motion via registry `mk-line-graph` / `chart-story` |
| [state-flip](state-flip.md) | candidate, not rendered | needs a figure or product asset per brand |
| [options-before-build](options-before-build.md) | process, candidate | approval gate (Research Batch 004 A-list) |
| [spoken-word](spoken-word.md) | candidate, test-rendered | `templates/spoken-word-episode/episode.html` |
| [slam-word](slam-word.md) | candidate | template layout `single-word` (depth layering not built) |
| [series-frame](series-frame.md) | process, candidate | brand tokens + job spec `series_id`; grid mock in review |
| [open-loop](open-loop.md) | candidate, test-rendered | script structure; answer time marked at review |
| [chat-story](chat-story.md) | candidate, test-rendered | `templates/spoken-word-episode/chat.html` + Kettle |
| [diagram-explainer](diagram-explainer.md) | candidate | drawn in code; `data-trail` / registry chart pieces |
