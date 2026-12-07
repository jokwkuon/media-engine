import { z } from "zod";

const shortList = z.array(z.string().trim().min(1).max(160)).max(8);
export const brandContextSchema = z.object({
  productFacts: shortList.default([]),
  campaignGoals: shortList.default([]),
  contentPillars: shortList.default([]),
  prohibitedClaims: shortList.default([]),
  creativeDecisions: shortList.default([]),
  // Owner positioning that has not been checked against product evidence. Never an advertising claim.
  unverifiedPositioning: shortList.default([]),
  visualIdentity: z.string().trim().max(400).default(""),
  tone: z.string().trim().max(240).default(""),
});
type BrandContext = z.infer<typeof brandContextSchema>;

// Product facts for FitWithJim come from the product library (verified features with evidence IDs), not from here.
// These lines are the owner's positioning: planning context only, never claims.
const fitWithJim = {
  productFacts: [],
  unverifiedPositioning: [
    "Hands-free voice logging of workout reps and sets",
    "Progressive overload tracking",
    "Personalized workouts",
    "Reduced phone interaction during training",
  ],
  campaignGoals: ["Waitlist signups at fitwithjim.com"],
  prohibitedClaims: ["The app is publicly available", "Features without verified product evidence",
    "Apple Watch logging", "ChatGPT integration is available", "Automatic rep counting"],
};
const workingDirections: Record<string, Partial<BrandContext>> = {
  fitwithjim: {
    ...fitWithJim,
    contentPillars: ["Logging without breaking your rest", "Progress you can see", "Workouts from a sentence"],
    visualIdentity: "Black and white only, official italic J mark, Inter Display type (working production typeface, not an owner-approved brand font); real app UI shown unaltered. Green and lime were rejected.",
    creativeDecisions: ["Show a real logging moment and its effect on the training session", "Show the product large; no HUD chips or edit labels over the UI"],
  },
  gymscience: {
    visualIdentity: "Deep navy, slate, white and cyan. Use anatomical illustrations and evidence-led editorial layouts.",
    tone: "Precise, approachable and explicit about limits of the evidence.",
    contentPillars: ["Exercise science", "Biomechanics and anatomy", "Research findings"],
    prohibitedClaims: ["Invented effect sizes", "Unqualified causal claims"],
    creativeDecisions: ["Illustrate one mechanism at a time", "Make the controlled difference visible"],
  },
  repnotes: {
    visualIdentity: "Premium editorial fitness layouts with strong typographic hierarchy and imagery tied to the training cue.",
    tone: "Concise, specific and useful as a reference during training.",
    contentPillars: ["Saveable training guides", "Technique cues", "Programming fundamentals"],
    prohibitedClaims: ["Universal training prescriptions", "Unsupported claims about results"],
    creativeDecisions: ["Build each slide around one useful takeaway", "Give the final slide a practical reference"],
  },
  dailygym: {
    visualIdentity: "Graphite, off-white and orange. Use large exercise subjects and clear photos or reviewed demonstrations.",
    tone: "Practical and direct.",
    contentPillars: ["Daily workouts", "Exercise technique", "Movement comparisons"],
    creativeDecisions: ["Show the complete movement or name the phase being demonstrated", "Use angles that reveal the cue"],
    prohibitedClaims: ["Demonstrations with unreviewed movement presented as correct technique"],
  },
  gymranked: {
    visualIdentity: "High-contrast sports editorial layouts with recognizable subjects and visible comparison criteria.",
    tone: "Opinionated, fair and transparent about tradeoffs.",
    contentPillars: ["Equipment comparisons", "Fitness rankings", "Criteria-led debates"],
    creativeDecisions: ["State the ranking criteria before the reveal", "Label editorial judgments separately from measurements"],
    prohibitedClaims: ["Fabricated test data", "Universal rankings without criteria"],
  },
};

export function resolveBrandContext(name: string, identity: unknown) {
  const key = name.toLowerCase().replace(/[^a-z0-9]/g, "");
  const baseline = Object.hasOwn(workingDirections, key) ? workingDirections[key] : {};
  const stored = typeof identity === "object" && identity !== null ? identity : {};
  const accepted = Object.fromEntries(Object.entries(brandContextSchema.shape).flatMap(([field, validator]) => {
    if (!Object.hasOwn(stored, field)) return [];
    const result = validator.safeParse((stored as Record<string, unknown>)[field]);
    return result.success ? [[field, result.data]] : [];
  }));
  return {
    ...brandContextSchema.parse({ ...baseline, ...accepted }),
    directionVersion: Object.hasOwn(workingDirections, key) ? key + "/1" : null,
    directionStatus: Object.hasOwn(workingDirections, key) ? "working direction" : "workspace identity",
  };
}
