import { z } from "zod";
import { shotSchema, validateScene } from "./manifest.mjs";

const status = z.enum(["pass", "fail", "uncertain", "not-applicable"]);
const severity = z.enum(["minor", "major", "critical"]);
export const categories = ["framing", "lighting", "movement", "contact", "deformation", "layout", "continuity"];
const finding = z.strictObject({
  status, severity,
  expected: z.string().min(1), observed: z.string().min(1),
  firstFrame: z.number().int().nonnegative(), lastFrame: z.number().int().nonnegative(),
  asset: z.string().min(1), repairTarget: z.string().min(1)
});
const reviewSchema = z.strictObject({
  findings: z.array(finding.extend({ category: z.enum(categories) })).length(categories.length)
});

export function orderedReviewSchema(frames) {
  const index = z.number().int().min(0).max(frames - 1);
  const localFinding = finding.extend({ firstFrame: index, lastFrame: index });
  return z.strictObject(Object.fromEntries(categories.map(category => [category, localFinding])));
}

export function validateReview(input, frames) {
  const review = reviewSchema.parse(input);
  if (new Set(review.findings.map(item => item.category)).size !== categories.length ||
      review.findings.some(item => item.lastFrame < item.firstFrame || item.lastFrame >= frames)) {
    throw new Error("Review must cover each category with valid frame ranges");
  }
  return review;
}

export function reviewGate(reviews) {
  return reviews.length > 0 && reviews.every(review => review.findings.every(item =>
    item.status === "pass" || item.status === "not-applicable"));
}

export function improves(before, after) {
  const cost = ({ status, severity }) => {
    const weight = { minor: 1, major: 4, critical: 16 }[severity];
    return status === "fail" ? 2 * weight : status === "uncertain" ? weight : 0;
  };
  const previous = new Map(before.findings.map(item => [item.category, item]));
  if (after.findings.length !== previous.size ||
      after.findings.some(item => !previous.has(item.category) ||
        (item.status === "fail" && item.severity === "critical") ||
        (item.status === "not-applicable" && previous.get(item.category).status !== "not-applicable") ||
        cost(item) > cost(previous.get(item.category)))) return false;
  return after.findings.some(item => cost(item) < cost(previous.get(item.category)));
}

const blender = shotSchema.options[0].shape;
const operations = {
  camera: blender.camera, lighting: blender.lighting, environment: blender.environment,
  materials: blender.materialPreset, animation: blender.actors, layout: blender.overlays,
  equipment: blender.props, phases: blender.phases, sound: blender.sound, shot: shotSchema
};
export const repairSchema = z.array(z.discriminatedUnion("operation", Object.entries(operations).map(
  ([operation, value]) => z.strictObject({ operation: z.literal(operation), shotId: z.string(), value })
))).min(1).max(12);

export function repairScene(scene, operations, registry, use, evidence) {
  const result = structuredClone(scene);
  for (const repair of repairSchema.parse(operations)) {
    const index = result.shots.findIndex(shot => shot.id === repair.shotId);
    if (index === -1) throw new Error("Repair shot does not exist");
    if (repair.operation === "shot") {
      if (repair.value.id !== repair.shotId) throw new Error("Repair cannot change shot identity");
      result.shots[index] = repair.value;
    } else {
      const field = { materials: "materialPreset", animation: "actors", layout: "overlays", equipment: "props" }[repair.operation];
      result.shots[index][field || repair.operation] = repair.value;
    }
  }
  return validateScene(result, registry, use, evidence);
}
