import { z } from "zod";

export const proposalFields = {
  title: z.string().trim().min(1).max(200).refine(value => !!normalizeTitle(value), "Title needs a letter or number"),
  format: z.enum(["short_video", "carousel", "image", "text", "article"]),
  plannedDate: z.iso.date(),
  hook: z.string().trim().min(1).max(400),
  outline: z.string().trim().min(1).max(900),
  cta: z.string().trim().min(1).max(400),
  metric: z.string().trim().min(1).max(400),
};
// Product references a proposal relies on. IDs are checked against retrieved product knowledge before acceptance.
export const productEvidenceSchema = z.strictObject({
  featureIds: z.array(z.string().regex(/^[a-z0-9][a-z0-9_-]*$/).max(80)).max(4),
  assetIds: z.array(z.string().regex(/^[a-z0-9][a-z0-9_-]*$/).max(120)).max(6),
});
export const proposalSchema = z.object({ accountId: z.uuid(), ...proposalFields, productEvidence: productEvidenceSchema.optional() });
export const discoveryApprovalSchema = z.object({
  id: z.uuid(),
  sourceId: z.uuid(),
  observedAt: z.iso.datetime({ offset: true }),
  url: z.url({ protocol: /^https$/ }).max(2000),
  views: z.number().int().nonnegative().nullable(),
  likes: z.number().int().nonnegative().nullable(),
  caption: z.string(),
  source: z.string(),
  creator: z.string(),
  rationale: z.string().trim().min(1).max(400),
  feasibility: z.string().trim().min(1).max(400),
});
export type Proposal = z.infer<typeof proposalSchema>;

export function normalizeTitle(title: string) {
  return title.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

export function modelPlanSchema(accounts: string[], count: number, withProduct = false) {
  const item = withProduct
    ? z.strictObject({ accountId: z.enum(accounts), ...proposalFields, productEvidence: productEvidenceSchema })
    : z.strictObject({ accountId: z.enum(accounts), ...proposalFields });
  return z.toJSONSchema(z.strictObject({ proposals: z.array(item).length(count) }));
}

export function decodePlan(text: string): unknown[] {
  const data: unknown = JSON.parse(text);
  if (typeof data !== "object" || !data || !("proposals" in data) || !Array.isArray(data.proposals)) {
    throw new SyntaxError("Expected a proposals array");
  }
  return data.proposals;
}
