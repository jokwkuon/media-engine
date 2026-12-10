import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { zipSync } from "fflate";

const [mode = "all", destination = "production-output/editorial/masters", template] = process.argv.slice(2);
const output = resolve(destination);
const ffmpeg = process.env.MEDIA_FFMPEG || process.env.HYPERFRAMES_FFMPEG_PATH || "ffmpeg";
const video = JSON.parse(readFileSync(template || fileURLToPath(new URL("./rest-clock.json", import.meta.url)), "utf8"));
if (!["all", "video", "carousel"].includes(mode)) throw new Error("Select all, video or carousel.");
mkdirSync(output, { recursive: true });

const esc = value => String(value).replace(/[&<>"']/g, character =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[character]);
function text(x, y, value, { size = 36, fill = "#f6f3e9", weight = 700, font = "Lato", spacing = 0, anchor = "start" } = {}) {
  return `<text x="${x}" y="${y}" fill="${fill}" font-family="${font}" font-size="${size}" font-weight="${weight}" letter-spacing="${spacing}" text-anchor="${anchor}">${esc(value)}</text>`;
}
const rect = (x, y, width, height, fill, radius = 0) =>
  `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${fill}" rx="${radius}"/>`;
function raster(width, height, elements) {
  return sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${elements}</svg>`)).png().toBuffer();
}
function lines(x, y, values, size, options = {}) {
  return values.map((value, index) => text(x, y + index * size * 1.15, value, { size, ...options })).join("");
}

const mint = "#b8ff74";
const mist = "#a6bdbc";
const tag = { size: 19, spacing: 3, fill: mint };
const grid = Array.from({ length: 25 }, (_, index) => rect(0, index * 54, 720, 1, "#182c31")).join("");
function videoFrame(scene, index, progress) {
  return raster(720, 1280, rect(0, 0, 720, 1280, "#102025") + grid +
    text(60, 170, video.eyebrow, tag) + rect(60, 199, 600, 2, "#385055") +
    scene(progress) + rect(60, 1092, 600, 2, "#385055") +
    text(60, 1136, video.citation, { fill: mist, size: 19 }) +
    rect(60, 1162, 600, 4, "#385055") + rect(60, 1162, 150 * (index + progress), 4, mint));
}
function clocks(progress) {
  return video.sides.map(({ label, value, seconds }, index) => {
    const x = 201 + index * 318;
    const color = index === 0 ? "#ffb379" : mint;
    const fraction = Math.min(1, progress * Math.max(...video.sides.map(side => side.seconds)) / seconds);
    return rect(x - 141, 550, 282, 327, "#20363a", 18) +
      text(x, 610, label, { ...tag, fill: color, anchor: "middle" }) +
      `<circle cx="${x}" cy="735" r="91" fill="none" stroke="#39575a" stroke-width="8"/>
      <circle cx="${x}" cy="735" r="91" fill="none" stroke="${color}" stroke-width="8" stroke-dasharray="${fraction * 2 * Math.PI * 91} ${2 * Math.PI * 91}" transform="rotate(-90 ${x} 735)"/>` +
      text(x, 750, value, { size: 46, font: "DejaVu Sans Mono", anchor: "middle" });
  }).join("");
}
const scenes = [
  { seconds: 5, draw: p => lines(60, 340, video.headline, 80) + clocks(p) + text(60, 970, video.context, tag) },
  { seconds: 5, draw: p => text(60, 326, "The experiment", { size: 73 }) + clocks(p) +
    lines(60, 960, video.study, 34, { fill: mist }) },
  { seconds: 6, draw: () => text(60, 326, "What changed?", { size: 74 }) +
    text(60, 435, video.winner, tag) + video.results.map(([title, detail], index) => {
      const y = 512 + index * 220;
      return rect(60, y, 600, 179, "#21383a", 16) + rect(60, y, 6, 179, mint) +
        text(87, y + 70, title, { size: 43 }) + text(87, y + 123, detail, { size: 29, fill: mist });
    }).join("") + text(60, 1024, video.resultNote, { size: 25, fill: mist }) },
  { seconds: 6, draw: () => lines(60, 349, video.takeaway, 67) +
    text(62, 749, video.actionValue, { size: 183, fill: mint, font: "DejaVu Sans Mono" }) +
    lines(60, 910, video.action, 30, { fill: mist }) }
];
async function renderVideo() {
  const work = mkdtempSync(join(tmpdir(), "media-editorial-"));
  const fps = 30;
  // Pre-render timer positions and repeat each image for three video frames.
  const framesPerSecond = 10;
  const duration = scenes.reduce((sum, scene) => sum + scene.seconds, 0);
  try {
    let number = 0;
    for (const [index, scene] of scenes.entries()) {
      const count = scene.seconds * framesPerSecond;
      const staticFrame = index >= 2 ? await videoFrame(scene.draw, index, 1) : null;
      for (let frame = 0; frame < count; frame++) {
        const buffer = staticFrame || await videoFrame(scene.draw, index, (frame + 1) / count);
        writeFileSync(join(work, `frame-${String(number++).padStart(4, "0")}.png`), buffer);
      }
    }
    // Original metronome-like bed, with a soft low hit at each cut.
    const sampleRate = 48000;
    const audio = Buffer.alloc(duration * sampleRate * 2);
    const cuts = [0, ...scenes.slice(0, -1).map((_, i) => scenes.slice(0, i + 1).reduce((n, scene) => n + scene.seconds, 0))];
    for (let i = 0; i < duration * sampleRate; i++) {
      const t = i / sampleRate;
      const phase = t % 0.5;
      const hit = t - cuts.findLast(cut => cut <= t);
      const edge = Math.min(1, t * 12, (duration - t) * 3);
      const tone = 0.16 * Math.sin(2 * Math.PI * 63 * hit) * Math.exp(-10 * hit) +
        0.075 * Math.sin(2 * Math.PI * 480 * phase) * Math.exp(-31 * phase) +
        0.026 * (Math.sin(2 * Math.PI * 110 * t) + Math.sin(2 * Math.PI * 165 * t));
      audio.writeInt16LE(Math.round(tone * edge * 32767), i * 2);
    }
    writeFileSync(join(work, "score.pcm"), audio);
    execFileSync(ffmpeg, ["-hide_banner", "-loglevel", "error", "-y", "-framerate", String(framesPerSecond),
      "-i", join(work, "frame-%04d.png"), "-f", "s16le", "-ar", String(sampleRate), "-ac", "1", "-i", join(work, "score.pcm"),
      "-vf", `fps=${fps},format=yuv420p`, "-c:v", "libx264", "-threads", "4", "-crf", "16", "-preset", "fast",
      "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", join(output, "gymscience-rest-clock.mp4")], { stdio: "inherit" });
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

const ink = "#29291f";
const paper = "#f7f3dd";
const orange = "#e35e35";
const slides = [
  { title: ["Make the push-up", "fit your set."], note: ["Change the height of your support", "to adjust the challenge."], label: "THREE SETUPS", style: "floor" },
  { title: ["Hands higher.", "Lighter press."], note: ["Put your hands on a stable surface.", "Try this first if floor reps are a grind."], label: "HANDS ELEVATED", style: "hands" },
  { title: ["Back to", "the floor."], note: ["Keep chest and hips moving together.", "Lower the support when you're ready."], label: "FLOOR", style: "floor" },
  { title: ["Feet higher.", "More hand load."], note: ["Try a low, stable step for your feet.", "Keep the same controlled rep."], label: "FEET ELEVATED", style: "feet" },
  { title: ["Pick a setup.", "Repeat it."], note: ["Use a version you can control.", "Track reps at the same height next time."], label: "NEXT SESSION", style: "all" }
];
function figure(style, scale = 1, x = 0, y = 0) {
  const hands = style === "hands" ? 103 : 0;
  const feet = style === "feet" ? 103 : 0;
  const shoulder = 495 - hands;
  const toe = 650 - feet;
  return `<g transform="translate(${x} ${y}) scale(${scale})">
    ${rect(110, 654, 860, 3, ink)}
    ${hands ? rect(697, 552, 189, 103, orange, 6) : ""}
    ${feet ? rect(153, 552, 189, 103, orange, 6) : ""}
    <path d="M265 ${toe} L292 ${toe - 42} L516 ${(toe + shoulder) / 2 - 4} L744 ${shoulder}
      M744 ${shoulder} L775 ${shoulder + 155} h40" stroke="${ink}" stroke-width="23" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
    <circle cx="782" cy="${shoulder - 34}" r="34" fill="${ink}"/>
    <circle cx="744" cy="${shoulder}" r="14" fill="${orange}"/>
    <path d="M311 ${toe - 65} L717 ${shoulder - 38}" fill="none" stroke="${orange}" stroke-width="4" stroke-dasharray="10 12"/>
    </g>`;
}
async function renderCarousel() {
  const assets = {};
  for (const [index, slide] of slides.entries()) {
    const image = await raster(1080, 1350, rect(0, 0, 1080, 1350, paper) +
      text(76, 112, "DAILYGYM / MOVEMENT GUIDE", { fill: ink, size: 28, spacing: 4 }) +
      text(1004, 112, `0${index + 1} / 05`, { fill: ink, anchor: "end", size: 24 }) +
      rect(76, 143, 928, 2, ink) +
      lines(76, 288, slide.title, 101, { fill: ink, font: "DejaVu Serif" }) +
      rect(76, 509, 928, 447, "#ede6c9", 18) +
      (slide.style === "all"
        ? ["hands", "floor", "feet"].map((style, i) => figure(style, 0.31, 76 + i * 309, 509)).join("")
        : figure(slide.style, 1, 0, 235)) +
      text(104, 561, slide.label, { fill: ink, size: 27, spacing: 3 }) +
      lines(76, 1051, slide.note, 38, { fill: ink }) +
      rect(76, 1214, 928, 2, ink) +
      text(76, 1265, "Load comparison: Ebben et al. · 2011 · PMID 21873902", { fill: ink, size: 24 }));
    const name = `dailygym-push-up-0${index + 1}.png`;
    writeFileSync(join(output, name), image);
    assets[name] = image;
  }
  writeFileSync(join(output, "dailygym-push-up.zip"), zipSync(assets, { level: 0 }));
}
if (mode !== "carousel") await renderVideo();
if (mode !== "video") await renderCarousel();
