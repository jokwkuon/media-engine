import { z } from "zod";

export const modes = ["Conversations", "Communities", "Product feedback"] as const;
export type CommunityMode = typeof modes[number];

export const communitySource = z.object({
  id: z.uuid(), platform: z.enum(["x", "reddit"]), title: z.string(),
  creator: z.string().nullable(), description: z.string(), source_url: z.url({ protocol: /^https$/ }),
  observed_at: z.iso.datetime({ offset: true }),
});
export type CommunitySource = z.infer<typeof communitySource>;

export const communitySuggestion = z.object({
  title: z.string().trim().min(1).max(160),
  category: z.enum(["reply", "discussion", "tracking", "competitor", "feature", "usability", "pricing"]),
  evidence: z.array(z.string()).min(1).max(6),
  insight: z.string().trim().min(1).max(500),
  draft: z.string().trim().max(1200),
  pricingQuote: z.string().trim().max(250),
});
export type CommunitySuggestion = z.infer<typeof communitySuggestion>;

export function conversationLink(input: string) {
  try {
    const url = new URL(input);
    if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
    if (["www.x.com", "x.com", "twitter.com", "www.twitter.com"].includes(url.hostname)) {
      const match = url.pathname.match(/^\/([a-z0-9_]+)\/status\/(\d+)(?:\/|$)/i);
      if (match) return { platform: "x", url: "https://x.com/" + match[1].toLowerCase() + "/status/" + match[2], creator: match[1] };
    }
    if (["reddit.com", "www.reddit.com", "old.reddit.com"].includes(url.hostname)) {
      const match = url.pathname.match(/^\/r\/([a-z0-9_]+)\/comments\/([a-z0-9]+)(?:\/[^/]+(?:\/([a-z0-9]+))?)?(?:\/|$)/i);
      if (match) return { platform: "reddit", url: "https://www.reddit.com/r/" + match[1].toLowerCase() + "/comments/" + match[2] + (match[3] ? "/_/" + match[3] : ""), creator: null };
    }
    return null;
  } catch {
    return null;
  }
}
