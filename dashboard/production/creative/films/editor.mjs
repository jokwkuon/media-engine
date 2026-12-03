const mast = brand => `<div class="mast">${brand}</div>`;
const track = '<div class="track"><div class="fill"></div></div>';
const timeband = (start, end) => `<div class="timeband" aria-hidden="true">
  <div class="fill"></div><span>${start}</span><span>${end}</span></div>`;
const lab = [
  `${mast("FormLab")}<h1>How long<br>between sets?</h1>
  <div class="lanes"><div class="lane"><b>1 MIN</b>${track}</div><div class="lane"><b>3 MIN</b>${track}</div></div>
  ${timeband("SET ENDS", "NEXT SET")}
  <div class="bottom"><p>Two rest intervals. One training study.</p></div>`,
  `${mast("FormLab")}<h1>Eight weeks,<br>two groups</h1>
  <div class="stats"><div class="stat"><b>21</b><span>trained men</span></div><div class="stat"><b>8</b><span>weeks</span></div></div>
  ${timeband("WEEK 1", "WEEK 8")}
  <div class="bottom"><p>Participants were assigned one or three minutes of rest between sets.</p></div>`,
  `${mast("FormLab")}<div class="eyebrow">Bench press + squat</div>
  <div class="result"><h2>Longer rest,<br>greater strength gains.</h2></div>
  ${timeband("1RM SQUAT", "1RM BENCH PRESS")}
  <div class="bottom"><p>In this trial, the 3-minute group gained more maximal strength on both lifts.</p>
  <div class="citation">Schoenfeld et al. · 2016<br>DOI 10.1519/JSC.0000000000001272</div></div>`
];

const moveCue = {
  dailygym: [
    ["Start low.", "Let your arms rest at your sides."],
    ["Lift out to the sides.", "Go only as high as comfortable."],
    ["Keep the elbows soft.", "Let your wrists follow your elbows."],
    ["Lower with control.", "Return to the same starting position."]
  ],
  "walk-it-off": [
    ["A small tilt", "Face forward and let your arms rest."],
    ["Relax your shoulders.", "Keep both shoulders low."],
    ["Tip to one side.", "Move within a comfortable range."],
    ["Center. Switch sides.", "Keep the movement easy."]
  ]
};

export function composition(id, film, displayFont, platform) {
  const move = id === "dailygym" || id === "walk-it-off";
  const gym = id === "gymmindset";
  const theme = id === "formlab" ? "lab" : gym ? "gym" : id === "dailygym" ? "move" : "move walk";
  const sections = film.scenes.map((scene, index) => {
    const duration = scene.end - scene.start;
    const contents = id === "formlab" ? lab[index] : gym ?
      `<img src="assets/${film.media[index]}" alt="" data-layout-allow-overflow>${mast(film.brand)}
      <div class="bottom"><h2>${scene.heading}</h2></div>` :
      `${mast(film.brand)}<h1>${id === "dailygym" ? "The side raise" : "A desk break<br>for your neck"}</h1>
      <div class="picture" data-layout-allow-overflow></div>
      <div class="lower"><h2>${moveCue[id][index][0]}</h2><p>${moveCue[id][index][1]}</p>${id === "walk-it-off"
        ? '<div class="phase"><div class="fill"></div><span>Center</span><span>Side 1</span><span>Center</span><span>Side 2</span></div>'
        : track}</div>`;
    return `<section id="scene-${index + 1}" class="clip ${theme}" data-start="${scene.start}" data-duration="${duration}" data-track-index="1">${contents}</section>`;
  });
  const timings = film.scenes.map(s => [s.start, s.end - s.start]);
  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<title>${film.title}</title>
<link rel="stylesheet" href="design.css">
<style>
:root {--platform-safe-bottom:${platform === "tiktok" ? "275px" : "250px"}}
.bottom {bottom:var(--platform-safe-bottom)}
${displayFont === "serif" ? ".gym h2,.walk h1,.walk h2{font-weight:normal}" : ""}
</style>
<main id="root" data-composition-id="root" data-width="1080" data-height="1920" data-start="0" data-duration="${film.duration}" data-fps="30">
${sections.join("\n")}
<audio class="clip" id="mix" src="assets/mix.wav" data-start="0" data-duration="${film.duration}" data-track-index="3"></audio>
</main>
<script src="assets/gsap.min.js"></script>
<script>
const timeline = gsap.timeline({paused:true});
${JSON.stringify(timings)}.forEach(([time,length],index) => {
  const scene = document.querySelector("#scene-" + (index+1));
  const headline = scene.querySelector("h1,h2");
  timeline.from(headline,{y:18,opacity:.38,duration:.38,ease:"power2.out"},time);
  if (index) timeline.from(scene,{opacity:.22,duration:.14},time);
  const fill = [...scene.querySelectorAll(".fill")];
  fill.forEach((line,i) => timeline.fromTo(line,{scaleX:0},{scaleX:1,duration:${move ? "4" : "line.closest('.timeband') ? length : i ? 4.8 : 1.6"},ease:"none"},time+.05));
  const plate = scene.querySelector(".gym img");
  if (plate) timeline.fromTo(plate,{scale:1.025},{scale:1.125,duration:length,ease:"power1.inOut"},time);
  const stats = [...scene.querySelectorAll(".stat")];
  stats.forEach((panel,i) => timeline.from(panel,{y:25,opacity:.2,duration:.62},time+.15*i));
  const result = scene.querySelector(".result");
  if (result) timeline.from(result,{x:-30,duration:.7,ease:"power2.out"},time);
});
timeline.to({}, {duration:.01}, ${film.duration}-.01);
window.__timelines = {root:timeline};
</script>
</html>`;
}
