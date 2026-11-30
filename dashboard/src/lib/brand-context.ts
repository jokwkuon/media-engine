import { z } from "zod";

const shortList = z.array(z.string().trim().min(1).max(160)).max(8);
export const brandContextSchema = z.object({
  productFacts: shortList.default([]),
  campaignGoals: shortList.default([]),
  contentPillars: shortList.default([]),
  prohibitedClaims: shortList.default([]),
  creativeDecisions: shortList.default([]),
  visualIdentity: z.string().trim().max(400).default(""),
  tone: z.string().trim().max(240).default(""),
});
const fitWithJim = {
  productFacts: [
    "Hands-free voice logging of workout reps and sets",
    "Progressive overload tracking",
    "Personalized workouts",
    "Reduced phone interaction during training",
  ],
  campaignGoals: ["Waitlist signups at fitwithjim.com"],
  prohibitedClaims: ["The app is publicly available", "Features outside the approved product facts"],
};
export function resolveBrandContext(name: string, identity: unknown) {
  const stored = typeof identity === "object" && identity !== null ? identity : {};
  const baseline = name === "FitWithJim" ? fitWithJim : {};
  const result = brandContextSchema.safeParse({ ...baseline, ...stored });
  return result.success ? result.data : brandContextSchema.parse(baseline);
}
