import { createClient } from "@supabase/supabase-js";
import { actor } from "@/lib/social/store";
import { SocialError, tiktokConfig } from "@/lib/social/tiktok";
import { encryptionKey } from "@/lib/social/security";
import { checkModel, ModelError } from "@/lib/ollama";

const schema = [
  ["creative_revisions", "id,creative_epoch,serialized_inputs"],
  ["production_jobs", "id,generation,lease_until"],
  ["production_events", "id"],
  ["production_artifacts", "id"],
] as const;

export async function GET(request: Request) {
  let owner: string;
  try {
    owner = await actor(request);
  } catch (error) {
    if (error instanceof SocialError) return Response.json({ error: error.message }, { status: error.status });
    return Response.json({ error: "Could not reach Supabase Auth. Check the configured project and network." }, { status: 503 });
  }

  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(6000)]);
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    global: { headers: { Authorization: request.headers.get("authorization")! } },
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const [relations, connections, model] = await Promise.all([
    Promise.all(schema.map(async ([table, columns]) => {
      const result = await db.from(table).select(columns).limit(1).abortSignal(signal);
      return result.error ? table : null;
    })),
    db.from("social_connections").select("platform,status").eq("owner_id", owner).abortSignal(signal),
    checkModel(signal).then(() => "Configured model is installed. Run a creative workflow to verify inference.", (failure: unknown) =>
      failure instanceof ModelError && failure.code === "MODEL_NOT_INSTALLED"
        ? "Install the configured Ollama model on the inference host."
        : "Check access to the Ollama service from the dashboard server."),
  ]);
  const unavailable = relations.filter(Boolean);
  let tiktok = "OAuth settings and credential encryption are configured. Connect an account to verify authorization.";
  try {
    tiktokConfig();
    encryptionKey();
  } catch (error) {
    tiktok = error instanceof SocialError ? error.message : "Check the TikTok callback and credential encryption settings.";
  }
  const connected = connections.data?.filter(entry => entry.status === "connected") ?? [];
  return Response.json({
    checkedAt: new Date().toISOString(),
    checks: [
      { name: "Dashboard", detail: "Dashboard server responded." },
      { name: "Authentication", detail: "Supabase verified your signed-in session." },
      { name: "Production database", detail: unavailable.length
        ? "Could not read " + unavailable.join(", ") + ". Check the Data API and apply the pending production migrations."
        : "Production tables are readable with your workspace session." },
      { name: "Ollama", detail: model },
      { name: "Server credentials", detail: process.env.SUPABASE_SERVICE_ROLE_KEY
        ? "Service-role key configured. Use an account operation to verify access."
        : "Set SUPABASE_SERVICE_ROLE_KEY on the dashboard server for privileged account operations." },
      { name: "TikTok", detail: tiktok },
      { name: "Social connections", detail: connections.error
        ? "Could not read connection status. Check the Data API and social schema."
        : connected.length + " connections marked connected. Sync an account to verify current provider access." },
      { name: "Worker, renderers and asset vault", detail: "This deployment has no worker capability checks. Review the local worker and asset vault on the rendering machine." },
    ],
  }, { headers: { "Cache-Control": "no-store" } });
}
