import { z } from "zod";
import { discoveryApprovalSchema, proposalSchema } from "../../../../lib/proposal";

const approvalSchema = proposalSchema.extend({
  opportunity: discoveryApprovalSchema.optional(),
  campaign: z.string().trim().max(150).default(""),
});

export async function POST(req: Request) {
  const auth = req.headers.get("authorization");
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!base || !key) return Response.json({ error: "Supabase configuration is missing." }, { status: 503 });
  if (!auth?.startsWith("Bearer ")) return Response.json({ error: "Sign in first." }, { status: 401 });

  const parsed = approvalSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: "Invalid proposal.", details: parsed.error.issues }, { status: 400 });
  }
  const p = parsed.data;
  const headers = { apikey: key, Authorization: auth, "Content-Type": "application/json" };
  const signal = AbortSignal.any([req.signal, AbortSignal.timeout(10000)]);
  try {
    const response = await fetch(base + "/rest/v1/rpc/approve_creative_opportunity", {
      method: "POST",
      headers,
      signal,
      cache: "no-store",
      body: JSON.stringify({
        target_account: p.accountId,
        proposal_title: p.title,
        proposal_format: p.format,
        proposal_date: p.plannedDate,
        proposal_campaign: p.campaign,
        proposal_hook: p.hook,
        proposal_outline: p.outline,
        proposal_cta: p.cta,
        proposal_metric: p.metric,
        opportunity: p.opportunity ?? null,
      }),
    });
    if (response.status === 401) return Response.json({ error: "Session expired." }, { status: 401 });
    const result = await response.json();
    if (result.code === "PGRST202") return Response.json({ error: "Creative approval is unavailable until the production database migrations are applied." }, { status: 503 });
    if (response.status === 403 || result.code === "P0002") return Response.json({ error: "Account or evidence not accessible." }, { status: 404 });
    if (result.code === "22023") return Response.json({ error: "Invalid proposal." }, { status: 400 });
    if (result.code === "23505" || result.code === "40001") {
      return Response.json({ error: "The Calendar slot or research has changed. Refresh the opportunity or choose another date." }, { status: 409 });
    }
    if (!response.ok) throw Error("Approval database request failed");
    return Response.json(result, { status: result.alreadyAdded ? 200 : 201 });
  } catch {
    return Response.json({ error: "Unable to save the proposal. Check the database connection and migration status." }, { status: 502 });
  }
}
