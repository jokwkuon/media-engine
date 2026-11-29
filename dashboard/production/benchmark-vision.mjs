import { ChatOllama } from "@langchain/ollama";
import { HumanMessage } from "@langchain/core/messages";
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { promisify } from "node:util";
import { z } from "zod";

const name = process.argv[2];
if (!["qwen3-vl:4b", "qwen3-vl:8b"].includes(name)) throw new Error("Select qwen3-vl:4b or qwen3-vl:8b");
const baseUrl = "http://127.0.0.1:11434";
const tags = await fetch(baseUrl + "/api/tags", { signal: AbortSignal.timeout(5000) });
if (!tags.ok) throw new Error("Cannot read local Ollama tags");
const model = (await tags.json()).models.find(entry => entry.name === name);
if (!model) throw new Error(`${name} is not installed`);
const exec = promisify(execFile);
const memory = async () => {
  const { stdout } = await exec("nvidia-smi", ["--id=0", "--query-gpu=memory.used", "--format=csv,noheader,nounits"],
    { timeout: 2500 });
  const used = Number(stdout.trim());
  if (!Number.isFinite(used) || used <= 0) throw new Error("Invalid VRAM sample");
  return used;
};
const response = z.strictObject({ headline: z.string(), leftLabel: z.string(), rightLabel: z.string() });
const ollama = new ChatOllama({ model: name, baseUrl, temperature: 0, think: false,
  numPredict: 768, numCtx: 4096, maxRetries: 0, keepAlive: "45s", format: z.toJSONSchema(response) });
const baseline = await memory();
if (baseline > 4000) throw new Error(`GPU busy (${baseline} MiB)`);
const expected = { headline: "One more minute?", leftLabel: "1 MIN REST", rightLabel: "3 MIN REST" };
const fixture = process.argv[3];
const image = await readFile(fixture);
for (let i = 0; i < 3; i++) {
  const budget = new AbortController();
  let stop = false;
  const samples = [];
  const sampling = (async () => {
    while (!stop) {
      try {
        const used = await memory();
        samples.push(used);
        if (used > 11500) budget.abort(new Error("VRAM budget exceeded"));
      } catch (error) {
        budget.abort(error);
      }
      await new Promise(resolve => setTimeout(resolve, 160));
    }
  })();
  const start = performance.now();
  let result;
  let diagnostic;
  try {
    const answer = await ollama.invoke([new HumanMessage({ content: [
      { type: "text", text: "Transcribe the large headline, the label below the left dial, and the label below the right dial. Preserve casing and punctuation." },
      { type: "image_url", image_url: `data:image/jpeg;base64,${image.toString("base64")}` }
    ] })], { signal: AbortSignal.any([budget.signal, AbortSignal.timeout(60000)]) });
    diagnostic = { doneReason: answer.response_metadata.done_reason, outputTokens: answer.usage_metadata?.output_tokens };
    const output = response.parse(JSON.parse(answer.content));
    result = { output, exact: Object.entries(expected).every(([key, value]) => output[key] === value) };
  } catch (error) {
    result = { exact: false, oomIndicated: /out of memory|CUDA error/i.test(error.message),
      error: budget.signal.reason?.message ?? error.message, diagnostic };
  } finally {
    stop = true;
  }
  const seconds = (performance.now() - start) / 1000;
  await sampling;
  console.log(JSON.stringify({ model: name, digest: model.digest, diskBytes: model.size,
    run: i + 1, seconds, peakGpuMib: Math.max(baseline, ...samples), baselineGpuMib: baseline,
    expected, ...result }));
  if (budget.signal.aborted || result.oomIndicated) break;
}
const unload = await fetch(baseUrl + "/api/generate", { method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ model: name, keep_alive: 0 }), signal: AbortSignal.timeout(5000) });
if (!unload.ok) throw new Error("Ollama did not release the benchmark checkpoint");
