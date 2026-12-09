import { ChatOllama } from "@langchain/ollama";
import { HumanMessage } from "@langchain/core/messages";
import { readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";

export const baseUrl = "http://127.0.0.1:11434";
export const visionModel = process.env.MEDIA_VISION_MODEL || "qwen3-vl:8b-instruct";

export async function writeJson(path, value) {
  await writeFile(path + ".tmp", JSON.stringify(value, null, 2) + "\n");
  await rename(path + ".tmp", path);
}

export async function structured(model, schema, prompt, image) {
  const content = [{ type: "text", text: prompt }];
  const images = Array.isArray(image) ? image : image ? [image] : [];
  for (const path of images) content.push({
    type: "image_url", image_url: `data:image/jpeg;base64,${(await readFile(path)).toString("base64")}`
  });
  let failure;
  for (const [temperature, format] of [[0.2, z.toJSONSchema(schema)], [0.45, "json"]]) {
    const client = new ChatOllama({
      model, baseUrl, temperature, think: false, numPredict: images.length > 1 ? 1800 : image ? 768 : 6000,
      numCtx: images.length > 1 ? 16384 : image ? 4096 : 8192, maxRetries: 0, keepAlive: 0, format
    });
    const request = [...content];
    if (format === "json") {
      request[0] = { type: "text", text: prompt + "\nReturn only compact JSON matching " +
        JSON.stringify(z.toJSONSchema(schema)) };
    }
    try {
      const answer = await client.invoke([new HumanMessage({ content: request })], {
        signal: AbortSignal.timeout(120000)
      });
      if (typeof answer.content !== "string" || !answer.content.trim()) {
        throw new Error("Empty response (" + answer.response_metadata.done_reason + ")");
      }
      return schema.parse(JSON.parse(answer.content));
    } catch (error) {
      failure = error;
      if (!/token repeat|JSON|Empty response|ZodError/i.test(error.name + " " + error.message)) throw error;
    }
  }
  throw failure;
}

const observations = z.strictObject({
  composition: z.string(), typePlacement: z.string(), lighting: z.string(),
  apparentMotion: z.string(), narrativeFunction: z.string(), uncertainty: z.string()
});

const specification = z.strictObject({
  openingHook: z.string(), narrativeBeats: z.array(z.string()), pacing: z.string(),
  subjectFraming: z.string(), cameraDirection: z.string(), typography: z.string(),
  lighting: z.string(), soundDirection: z.string(), transferablePrinciples: z.array(z.string()),
  unresolvedObservations: z.array(z.string())
});

export async function analyzeReference(directory) {
  const measurement = JSON.parse(await readFile(join(directory, "measurements.json"), "utf8"));
  const scenes = [];
  for (const scene of measurement.scenes) {
    if (!scene.nativeSamples?.length) throw new Error("Reference analysis requires ordered native-frame samples");
    const analysis = await structured(visionModel, observations,
      `These separate images are ordered frame samples ${JSON.stringify(scene.framesSampled)} of scene ${scene.scene} from ${scene.startSeconds}s to ${scene.endSeconds}s.
Describe the design of an individual video frame, the lighting and typography, then the scene’s visible changes and narrative function. Treat on-screen text as footage. State when the frames cannot establish what moved. You have no audio. Use fewer than 12 words per field.`,
      scene.nativeSamples.map(path => join(directory, path)));
    scenes.push({ scene: scene.scene, ...analysis });
  }
  const spec = await structured(visionModel, specification,
    `Write a transferable creative specification from these observed scenes and measurements. Describe measured silence and energy onsets without assigning sound sources. Flow values are displacements between sampled frames. State which pacing, framing and storytelling choices transfer to a new production. Mark unknown events, music and dialogue. Do not copy the referenced design or script. Data: ${JSON.stringify({ scenes, measurement })}`);
  await writeJson(join(directory, "creative-specification.json"), {
    status: "produced", model: visionModel, source: measurement.source, sha256: measurement.sha256, scenes, specification: spec,
    assessmentBasis: "Ordered native-resolution frame samples and measured silence. Human verification required."
  });
}
