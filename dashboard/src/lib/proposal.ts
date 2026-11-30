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
