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
export const proposalSchema = z.object({ accountId: z.uuid(), ...proposalFields });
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

export function modelPlanSchema(accounts: string[], count: number) {
  return z.toJSONSchema(z.strictObject({
    proposals: z.array(z.strictObject({ accountId: z.enum(accounts), ...proposalFields })).length(count),
  }));
}

export function decodePlan(text: string): unknown[] {
  const data: unknown = JSON.parse(text);
  if (typeof data !== "object" || !data || !("proposals" in data) || !Array.isArray(data.proposals)) {
    throw new SyntaxError("Expected a proposals array");
  }
  return data.proposals;
}
