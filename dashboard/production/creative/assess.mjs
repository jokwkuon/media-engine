import { z } from "zod";
import { structured, visionModel } from "./vision.mjs";

const repairs = {
  "incorrect-label": "Replace this label with the corresponding text in the scene manifest and compare the rendered frame.",
  "poor-typography": "Increase legibility by shortening the copy, increasing the type size, or raising contrast.",
  clipping: "Reflow or move this element inside the title-safe area and rerun the layout check.",
  "distorted-character": "Inspect the mesh deformation and camera projection. Correct the affected pose and rerender.",
  "broken-movement": "Inspect consecutive frames around this pose and repair the relevant keyframes or loop seam.",
  "visual-inconsistency": "Compare this element with adjacent frames and restore the approved palette, material or layout.",
  "weak-hook": "Name the central question or action in the opening beat and support it with the first visual.",
  "repetitive-composition": "Reframe this beat to show a distinct piece of evidence or action."
};

const reviewSchema = z.strictObject({
  label: z.string(), type: z.string(), clip: z.string(), body: z.string(),
  movement: z.string(), consistency: z.string(), hook: z.string(), framing: z.string()
});
const categoryByField = {
  label: "incorrect-label", type: "poor-typography", clip: "clipping", body: "distorted-character",
  movement: "broken-movement", consistency: "visual-inconsistency", hook: "weak-hook",
  framing: "repetitive-composition"
};

export async function assessScene(path, scene, timing) {
  const expected = { heading: scene.heading, labels: scene.labels };
  const result = await structured(visionModel, reviewSchema,
    `These images are ordered samples from one scene. Fill the JSON fields with up to seven words naming a visible flaw and its location. Use an empty string for no visible flaw or uncertainty.
label=wrong words; type=illegible type; clip=cut-off content; body=distorted body; movement=broken pose transition; consistency=mismatched style; hook=unclear opening; framing=unhelpfully repeated framing.
Expected text: ${JSON.stringify(expected)}. Opening scene: ${timing.scene === 1 ? "yes" : "no"}.`, path);
  const findings = Object.entries(result).flatMap(([key, element]) => {
    if (!element.trim() || (key === "hook" && timing.scene !== 1)) return [];
    const category = categoryByField[key];
    return [{ ...timing, category, element, repair: repairs[category] }];
  });
  return { ...timing, observations: result, findings };
}
