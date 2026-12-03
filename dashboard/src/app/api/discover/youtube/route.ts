import { z } from "zod";
import { actor } from "@/lib/social/store";
import { SocialError } from "@/lib/social/tiktok";

const input = z.object({ query: z.string().trim().min(3).max(140) });
const videoId = z.string().regex(/^[A-Za-z0-9_-]{11}$/);
const item = z.object({
  id: z.object({ videoId }),
  snippet: z.object({
    title: z.string().max(500), channelTitle: z.string().max(500), description: z.string().max(5000),
    publishedAt: z.iso.datetime(), thumbnails: z.object({ medium: z.object({ url: z.string() }).optional() }).optional(),
  }),
});
const listing = z.object({ items: z.array(z.unknown()).max(8) });

export async function POST(request: Request) {
  try {
    await actor(request);
    const selection = input.safeParse(await request.json().catch(() => null));
    if (!selection.success) throw new SocialError("Enter a search topic between 3 and 140 characters.", 400);

    const key = process.env.YOUTUBE_API_KEY;
    if (!key) throw new SocialError("Set YOUTUBE_API_KEY on the dashboard server to search public YouTube videos.", 503);
    const endpoint = new URL("https://www.googleapis.com/youtube/v3/search");
    endpoint.search = new URLSearchParams({
      part: "snippet", type: "video", maxResults: "8", q: selection.data.query,
      fields: "items(id/videoId,snippet(title,channelTitle,description,publishedAt,thumbnails/medium/url))",
    }).toString();

    const response = await fetch(endpoint, {
      headers: { "X-Goog-Api-Key": key }, redirect: "error", cache: "no-store",
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(10000)]),
    });
    if (response.status === 429 || response.status === 403) {
      throw new SocialError("YouTube denied this search. Check the project's Data API permissions, key restrictions and search quota.", 503);
    }
    if (!response.ok) throw new SocialError("YouTube could not complete this search.", 502);
    const result = listing.safeParse(await response.json());
    if (!result.success) throw new SocialError("YouTube returned an unexpected response.", 502);

    const videos = result.data.items.flatMap(row => {
      const parsed = item.safeParse(row);
      if (!parsed.success) return [];
      const id = parsed.data.id.videoId;
      const { title, channelTitle, description, publishedAt, thumbnails } = parsed.data.snippet;
      const thumbnail = URL.parse(thumbnails?.medium?.url || "");
      const safeThumbnail = thumbnail?.origin === "https://i.ytimg.com" &&
        !thumbnail.username && !thumbnail.password && thumbnail.pathname === "/vi/" + id + "/mqdefault.jpg";
      return [{
        id, title, channelTitle, description, publishedAt,
        url: "https://www.youtube.com/watch?v=" + id,
        thumbnail: safeThumbnail ? thumbnail.href : null,
      }];
    });

    return Response.json({ videos, checkedAt: new Date().toISOString() }, { headers: { "Cache-Control": "no-store" } });
  } catch (failure) {
    return Response.json({
      error: failure instanceof SocialError ? failure.message : "Could not reach YouTube. Try the search again.",
    }, { status: failure instanceof SocialError ? failure.status : 502 });
  }
}
