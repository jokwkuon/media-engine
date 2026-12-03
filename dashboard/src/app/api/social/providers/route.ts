import { providerAvailability } from "@/lib/social/providers";
import { actor } from "@/lib/social/store";
import { SocialError } from "@/lib/social/tiktok";

export async function GET(request: Request) {
  try {
    await actor(request);
    return Response.json({ providers: providerAvailability() }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (error instanceof SocialError) return Response.json({ error: error.message }, { status: error.status });
    return Response.json({ error: "Provider status is unavailable." }, { status: 502 });
  }
}
