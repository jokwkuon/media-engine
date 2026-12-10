# Review

## Hard rejects (any one rejects, whatever the score)

Fabricated functionality · essential text unreadable at phone size · misleading evidence · wrong brand identity · private information visible · unresolved rights or missing footage permission · important element under platform UI · captions misrepresenting speech · broken audio or motion · unclear central message.

## Rubric (score 1–10; total = Σ score × weight / 10)

| Category | Weight |
|---|---:|
| Opening and attention | 15 |
| Clarity of product benefit | 15 |
| Art direction and composition | 15 |
| Typography and readability | 10 |
| Motion design and editing | 15 |
| Product proof and authenticity | 15 |
| Sound design | 5 |
| Brand consistency | 5 |
| Ending and call to action | 5 |

1–2 unacceptable · 3–4 amateur · 5–6 functional but ordinary · 7–8 strong professional potential · 9–10 exceptional. Internal bar: 80 with no category below 7. Scores are structured opinion; the owner's verdict wins.

## Phone-scale procedure

```sh
ffmpeg -i cut.mp4 -vf "fps=4,scale=150:-1,drawtext=text='%{pts\:hms}':x=3:y=3:fontsize=12:fontcolor=red,tile=11x4" -frames:v 1 sheet.png
```
Then single frames at 540 px for every text beat. Measure cadence (major state changes per 10 s) at 10 fps over 0.3 s windows; 1 fps sampling misses sub-second beats.

## Independence

A reviewer that made the work is not independent. Give a separate context only: audience, benefit, brand constraints, the cut, references, rubric. Never your own scores. If no separate context is allowed, say "non-independent second pass".

## Human comprehension (≥ 3 intended viewers, recruited by the owner)

Show once, no explanation. Ask: what does the app do · what problem does it solve · main message · what was confusing · want to learn more? Record answers verbatim. Pass: 2 of 3 get the benefit unaided, nobody misled. Never invent answers.
