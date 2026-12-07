# Local editorial production

From this branch's checkout, start the dashboard on loopback. Use Node 22 or newer. FFmpeg, Lato, DejaVu Sans Mono and DejaVu Serif are needed when rendering.

```sh
cd dashboard
npm ci
node production/editorial/render.mjs
MEDIA_EDITORIAL_LOCAL=1 npm run dev -- --hostname 127.0.0.1 --port 3107
```

Open [Media Engine](http://127.0.0.1:3107). The render command builds the finished masters into the ignored `production-output/editorial/masters/` directory. On the prepared workstation these files are already present. The local editorial panel is available below sign-in and under **Studio → Projects** in a signed-in workspace. Open **IRON reference notes** for the creative decisions. Each project has a finished master under **Review and export**.

To produce a fresh version, select **Approve concept**, then **Start production**. Review the render, mark it reviewed, and export the MP4 or slide ZIP. Approvals and review decisions for these two preset projects are stored in this browser. New renders are stored under `dashboard/production-output/editorial/`. The local dashboard reports render or preview failures and keeps previous renders available for retry or review.

## Finished masters

- **GymScience — Is one minute enough rest?** A 22-second 9:16 H.264/AAC MP4 with animated rest clocks, burned-in educational copy and an original synthesized score. The 3-minute group had greater squat and bench 1RM gains and a greater increase in front-thigh muscle thickness in one eight-week randomized study of 21 resistance-trained men. The try-it cue is a practical experiment. [Schoenfeld et al., 2016](https://pubmed.ncbi.nlm.nih.gov/26605807/)
- **DailyGym — Make the push-up fit your set.** Five ordered 1080 × 1350 PNG slides, available as a ZIP. The illustration compares loading qualitatively. In the studied setups, raising the hands reduced peak force at the hands and raising the feet increased it. [Ebben et al., 2011](https://pubmed.ncbi.nlm.nih.gov/21873902/)

The matched comparisons use the available IRON *Light vs Heavy* and *Mind–Muscle* reference notes from the local viral benchmark work. Each example changes one visible variable and holds framing steady. All rendered graphics, diagrams and sound are authored by the render script. The IRON clips and their audio stay out of the masters.

## Reuse the comparison video template

Copy `rest-clock.json` and supply an evidence-backed headline, comparison values and seconds, study description, findings, takeaway, action and study citation. Keep copy close to the example lengths for the vertical safe area. The composition supplies the matched timing panels, outcome cards, action frame and score.

```sh
node production/editorial/render.mjs video production-output/my-comparison path/to/my-comparison.json
```

Use `carousel` to render the DailyGym slides and ZIP, or `all` for both editorial projects. Pass a separate output directory when testing edits.

## FitWithJim

All three advertisement briefs, compositions, main and fallback manifests, finish commands and filming requirements are under [FitWithJim production](../creative/ads/fitwithjim/README.md). Use the [local intake](../creative/ads/fitwithjim/INTAKE.md) after real footage and product confirmations arrive.
