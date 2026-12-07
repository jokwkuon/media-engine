// Build burned-in spoken-word captions (ASS) for one ad.
// Usage: node make-captions.mjs ADS_HANDOFF.json AD_ID MANIFEST.json SELECTIONS.json OUT.ass
// Caption start = shot start + (speechOnsetFrame - inFrame) / 30, where speechOnsetFrame is set in SELECTIONS.json
// ("speechOnsetFrame", absolute frame in the conformed clip, picked by watching the selected take).
import { readFile, writeFile } from "node:fs/promises";
const [handoff, adId, manifestPath, selectionsPath, out] = process.argv.slice(2);
if (!out) throw new Error("Usage: node make-captions.mjs ADS_HANDOFF.json AD_ID MANIFEST.json SELECTIONS.json OUT.ass");
const read = async p => JSON.parse(await readFile(p, "utf8"));
const ad = (await read(handoff)).ads.find(a => a.id === adId);
if (!ad) throw new Error("Unknown ad " + adId);
const manifest = await read(manifestPath), selections = await read(selectionsPath);
const starts = new Map(); let at = 0;
for (const shot of manifest.shots) { starts.set(shot.id, { at, shot }); at += shot.frames; }
const t = s => { const c = Math.round(s * 100); return `0:${String(Math.floor(c / 6000)).padStart(2, "0")}:${String(Math.floor(c / 100) % 60).padStart(2, "0")}.${String(c % 100).padStart(2, "0")}`; };
const lines = ad.spoken_caption_cues.map(cue => {
  const s = starts.get(cue.shot); if (!s) throw new Error("Caption cue references missing shot " + cue.shot);
  const sel = selections[s.shot.asset]; const onset = sel?.speechOnsetFrame;
  if (!Number.isInteger(onset)) throw new Error(`selections.json needs speechOnsetFrame for ${s.shot.asset}`);
  const first = s.at + (onset - s.shot.inFrame);
  const last = Math.min(s.at + s.shot.frames, first + Math.round(cue.duration_s * 30));
  if (first < s.at) throw new Error("Speech starts before the selected in-point for " + s.shot.asset);
  return `Dialogue: 0,${t(first / 30)},${t(last / 30)},Spoken,,0,0,0,,${cue.text.replace(/\n/g, "\\N")}`;
});
const header = `[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
WrapStyle: 0
[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Spoken,DejaVu Sans,60,&H00D9EFF6,&H00D9EFF6,&HB3182210,&HB3182210,-1,0,0,0,100,100,0,0,3,10,0,2,60,160,480,1
[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;
await writeFile(out, header + lines.join("\n") + "\n");
console.log(`${lines.length} caption cue(s) -> ${out}`);
