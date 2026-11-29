import { z } from "zod";
import { structured, visionModel } from "./vision.mjs";

export const categories = [
  "incorrect-label", "poor-typography", "clipping", "distorted-character",
  "broken-movement", "visual-inconsistency", "weak-hook", "repetitive-composition"
];

const reviewSchema = z.strictObject({
  observations: z.string(),
  defects: z.array(z.strictObject({
    category: z.enum(categories), element: z.string(), reason: z.string(), repair: z.string()
  }))
});

export async function assessScene(path, scene, timing) {
  const result = await structured(visionModel, reviewSchema,
    `Review the supplied ordered scene frames for the supported defect categories. Report only defects visible in the samples.
Expected heading and labels are ${JSON.stringify({ heading: scene.heading, labels: scene.labels })}.
Give an actionable repair and identify the element. Do not infer unseen motion, unheard audio, research accuracy, or results from labels.
Use weak-hook only for the opening scene. At most two findings. Keep each value brief. Scene timing: ${JSON.stringify(timing)}.`, path);
  return { ...timing, observations: result.observations, findings: result.defects.map(finding => ({ ...timing, ...finding })) };
}
