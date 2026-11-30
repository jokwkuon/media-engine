import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { z } from "zod";
import { askModel, checkModel, modelName } from "../src/lib/ollama.ts";

const exec = promisify(execFile);
const endpoint = "http://127.0.0.1:11434";
process.env.OLLAMA_BASE_URL = endpoint;
const signal = AbortSignal.timeout(120000);
const memory = async () => {
  const result = await exec("nvidia-smi", ["--id=0", "--query-gpu=memory.used,power.draw", "--format=csv,noheader,nounits"],
    { timeout: 2500 });
  const [mib, watts] = result.stdout.trim().split(",").map(Number);
  if (!Number.isFinite(mib)) throw new Error("GPU memory reading unavailable");
  return { mib, watts: Number.isFinite(watts) ? watts : null };
};
const schema = z.strictObject({ arms: z.array(z.number().int()).length(2), unit: z.literal("minutes"),
  population: z.literal("trained men") });
await checkModel(signal);
const list = await fetch(endpoint + "/api/tags", { signal });
const { models } = await list.json();
const model = models.find(model => [modelName(), modelName() + ":latest"].includes(model.name));
const baseline = await memory();
if (baseline.mib > 4096) throw new Error("GPU too occupied for this benchmark");
for (let i = 0; i < 3; i++) {
  const start = performance.now();
  const samples = [];
  let stopped = false;
  const sample = async () => {
    while (!stopped) {
      samples.push(await memory());
      await new Promise(resolve => setTimeout(resolve, 125));
    }
  };
  const sampling = sample().catch(error => { samples.push({ error: error.message }); });
  let result;
  try {
    const answer = await askModel("Extract the two rest conditions in ascending order and the participant group. Return only JSON.",
      { data: "A study assigned trained men to rest 3 minutes or 1 minute between sets." }, signal, z.toJSONSchema(schema));
    const parsed = schema.parse(JSON.parse(answer));
    result = { exact: parsed.arms[0] === 1 && parsed.arms[1] === 3, output: parsed };
  } catch (error) {
    result = { exact: false, error: error.message, oomIndicated: /out of memory/i.test(error.message) };
  } finally {
    stopped = true;
  }
  const seconds = (performance.now() - start) / 1000;
  await sampling;
  console.log(JSON.stringify({ model: model.name, digest: model.digest, diskBytes: model.size, run: i + 1,
    seconds, baselineGpuMib: baseline.mib, peakGpuMib: samples.length && !samples.some(s => s.error) ?
      Math.max(...samples.map(s => s.mib)) : null, samples: samples.length, ...result }));
  if (!result.exact) process.exitCode = 1;
}
