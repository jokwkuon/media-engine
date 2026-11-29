import { Annotation, StateGraph, START, END } from "@langchain/langgraph";
import { execFile } from "node:child_process";
import { mkdir, readFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs, promisify } from "node:util";
import { z } from "zod";
import { brands, jobs } from "../catalog.mjs";
import { assessScene } from "./assess.mjs";
import { structured, visionModel, writeJson } from "./vision.mjs";

const { positionals: [output, brand, brief, extra], values } = parseArgs({
  allowPositionals: true, options: { resume: { type: "string" } }
});
const resumeId = values.resume;
if (!output || !Object.hasOwn(brands, brand) || !brief || extra ||
    (resumeId && !/^original-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(resumeId))) {
  throw new Error('Usage: production/creative/run original OUTPUT BRAND "CREATIVE BRIEF" [--resume ORIGINAL_ID]');
}
const playbook = brands[brand];
const root = resolve(output);
const directory = join(root, "creative-memory");
const memoryPath = join(directory, brand + ".json");
const python = process.env.MEDIA_PYTHON || "python3";
const exec = promisify(execFile);
const worker = fileURLToPath(new URL("../worker.mjs", import.meta.url));
const analyze = fileURLToPath(new URL("./analyze.py", import.meta.url));
const textModel = "qwen3:8b";
const formatVisuals = {
  experiment: ["study"], parable: ["plate", "bench", "log"],
  chart: ["curl", "raise", "heel"], mobility: ["march", "reach", "tilt"]
};
const direction = z.strictObject({
  title: z.string().min(3).max(34), premise: z.string().min(3).max(150),
  visual: z.enum(formatVisuals[playbook.format]), evidenceIndex: z.number().int(),
  relevance: z.number().int().min(1).max(5), originality: z.number().int().min(1).max(5),
  beats: z.array(z.strictObject({
    heading: z.string().min(1).max(34), caption: z.string().min(1).max(105)
  })).length(3)
});
const proposal = z.strictObject({ directions: z.array(direction).length(3) });
const sourceCatalog = jobs.filter(job => job.evidence);
const normalize = value => value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
await mkdir(directory, { recursive: true, mode: 0o700 });

async function render(job) {
  const request = join(directory, job.id + ".worker.json");
  await writeJson(request, job);
  const { stdout } = await exec(process.execPath, [worker, root, job.id, "--manifest", request], { timeout: 360000 });
  const result = stdout.trim().split("\n").map(JSON.parse).at(-1);
  if (result?.status !== "technical-pass") throw new Error("Production worker did not pass");
  return join(root, job.id, result.revision);
}

async function inspect(job, run) {
  const technical = JSON.parse(await readFile(join(run, "quality.json"), "utf8"));
  const reviews = [];
  const errors = [];
  for (const [index, scene] of job.scenes.entries()) {
    const samples = join(run, "review-" + (index + 1));
    try {
      await exec(python, [analyze, join(run, `scene-${index + 1}.mp4`), samples], { timeout: 240000 });
      reviews.push(await assessScene(join(samples, "scene-001.jpg"), scene, {
        scene: index + 1, startSeconds: index * 3, endSeconds: (index + 1) * 3
      }));
    } catch (error) {
      errors.push({ scene: index + 1, error: error.message });
    }
  }
  const assessment = {
    technicalPass: technical.technicalPass,
    creative: { status: errors.length ? "incomplete" : "pending-human-review", model: visionModel, reviews, errors },
    scientific: { status: job.evidence ? "pending-human-review" : "no-study-claim", source: job.evidence?.url },
    movement: { status: ["chart", "mobility"].includes(job.format) ? "pending-specialist-review" : "not-applicable" },
    publishing: "disabled"
  };
  await writeJson(join(run, "creative-quality.json"), assessment);
  return assessment;
}

const State = Annotation.Root({
  memory: Annotation(), research: Annotation(), directions: Annotation(), selection: Annotation(),
  job: Annotation(), run: Annotation(), assessment: Annotation()
});

const graph = new StateGraph(State)
  .addNode("retrieve", async () => {
    const memory = await readFile(memoryPath, "utf8").then(JSON.parse).catch(error => {
      if (error.code !== "ENOENT") throw error;
      return [];
    });
    const terms = new Set(normalize(brief).split(" "));
    const research = sourceCatalog.map(({ evidence, scenes }) => ({
      evidence, labels: scenes[0].labels,
      relevance: normalize(JSON.stringify(evidence)).split(" ").filter(word => terms.has(word)).length
    })).sort((a, b) => b.relevance - a.relevance);
    return { memory, research };
  })
  .addNode("resume", async ({ research }) => {
    const previous = JSON.parse(await readFile(join(directory, resumeId + ".json"), "utf8"));
    const selection = direction.parse(previous.selection);
    const job = previous.job;
    if (previous.brief !== brief || job.id !== resumeId || job.brand !== brand || job.format !== playbook.format ||
        (job.evidence && !research.some(item => JSON.stringify(item.evidence) === JSON.stringify(job.evidence)))) {
      throw new Error("Saved direction does not match the brief, brand, or approved source");
    }
    return { selection, job };
  })
  .addNode("pitch", async ({ memory, research }) => {
    const { directions } = await structured(textModel, proposal,
      `Create three distinct three-beat original vertical pitches for ${brand}. Brief: ${brief}.
Playbook: ${JSON.stringify(playbook)}. Past concepts: ${JSON.stringify(memory.slice(-30))}.
Supported visual assets: ${formatVisuals[playbook.format].join(", ")}.
Use evidenceIndex 0 for experiments. Use -1 for fiction and demonstration cues.
For experiments, use a clear question about the first research result as each title. Do not invent numbers, claims, actions the asset cannot depict, or clinical advice.
Give your own relevance and originality ratings from 1 to 5 and use short headings and captions.
Research: ${JSON.stringify(research)}`);
    return { directions };
  })
  .addNode("construct", async ({ directions, research, memory }) => {
    const used = new Set([...memory.flatMap(item => [item.title, item.premise]), ...jobs.flatMap(
      job => job.scenes.map(scene => scene.heading))].map(normalize));
    const eligible = directions.filter(item => !used.has(normalize(item.title)) &&
      !used.has(normalize(item.premise)) && !used.has(normalize(item.beats[0].heading)) &&
      (playbook.format === "experiment" ? item.evidenceIndex === 0 : item.evidenceIndex === -1));
    const selection = eligible.sort((a, b) => b.relevance + b.originality - a.relevance - a.originality)[0];
    if (!selection) throw new Error("No eligible original direction");
    const study = research[selection.evidenceIndex];
    const id = "original-" + normalize(selection.title).split(" ").join("-");
    if (id === "original-") throw new Error("Direction has no valid title slug");
    const job = {
      id, brand, format: playbook.format, style: playbook.style, subtitle: "EDITORIAL REVIEW REQUIRED",
      sound: 4, scenes: selection.beats.map((beat, index) => {
        if (!study) return { ...beat, visual: selection.visual };
        const headline = [selection.title, "How the study worked", "What the study found"][index];
        const caption = [
          study.evidence.population + " took part.",
          study.evidence.conditions,
          study.evidence.finding
        ][index];
        return { heading: headline, caption, visual: selection.visual, labels: study.labels };
      }),
      ...(study && { evidence: study.evidence })
    };
    await writeJson(join(directory, id + ".json"), { brief, directions, selection, job, model: textModel });
    return { selection, job };
  })
  .addNode("render", async ({ job }) => ({ run: await render(job) }))
  .addNode("inspect", async ({ job, run }) => ({ assessment: await inspect(job, run) }))
  .addNode("repair_copy", async ({ job, run, assessment }) => {
    if (assessment.creative.status === "incomplete") return {};
    const repairs = assessment.creative.reviews.flatMap(review => review.findings).filter(finding =>
      ["weak-hook", "poor-typography", "clipping"].includes(finding.category));
    const eligible = repairs.filter(finding => job.format === "parable" ||
      (job.format === "experiment" && finding.scene === 1 && finding.category === "weak-hook"));
    if (eligible.length === 0) return {};
    const revised = { ...job, scenes: structuredClone(job.scenes) };
    const copy = z.strictObject({ heading: z.string().min(1).max(30), caption: z.string().min(1).max(84) });
    for (const scene of new Set(eligible.map(repair => repair.scene))) {
      const current = job.scenes[scene - 1];
      const replacement = await structured(textModel, copy,
        `Rewrite this scene's short heading and caption. Preserve its event and visual. Do not add characters or events.
For research comparisons use a neutral opening question about the existing comparison labels.
Scene: ${JSON.stringify(current)}. Repair directions: ${JSON.stringify(eligible.filter(item => item.scene === scene))}`);
      if (job.format === "experiment") {
        if (replacement.heading.endsWith("?")) revised.scenes[scene - 1] = { ...current, heading: replacement.heading };
      } else {
        revised.scenes[scene - 1] = { ...current, ...replacement };
      }
    }
    if (JSON.stringify(revised) === JSON.stringify(job)) return {};
    const nextRun = await render(revised);
    const nextAssessment = await inspect(revised, nextRun);
    const before = assessment.creative.reviews.flatMap(review => review.findings).length;
    const after = nextAssessment.creative.reviews.flatMap(review => review.findings).length;
    const selected = nextAssessment.creative.status !== "incomplete" && after < before;
    await writeJson(join(run, "creative-repair.json"), { attempted: eligible, nextRun, before, after, selected });
    return selected ? { run: nextRun, assessment: nextAssessment } : {};
  })
  .addNode("remember", async ({ memory, selection, job, run, assessment }) => {
    if (!memory.some(item => item.id === job.id)) {
      await writeJson(memoryPath, [...memory, { title: selection.title, premise: selection.premise, id: job.id }]);
    }
    console.log(JSON.stringify({ id: job.id, run, publishing: "disabled", editorialReview: assessment.creative.status }));
    if (assessment.creative.status === "incomplete") process.exitCode = 1;
    return {};
  })
  .addEdge(START, "retrieve")
  .addConditionalEdges("retrieve", () => resumeId ? "resume" : "pitch", ["resume", "pitch"])
  .addEdge("resume", "render").addEdge("pitch", "construct")
  .addEdge("construct", "render").addEdge("render", "inspect")
  .addEdge("inspect", "repair_copy").addEdge("repair_copy", "remember").addEdge("remember", END);

await graph.compile().invoke({});
