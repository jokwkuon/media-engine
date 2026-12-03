import type { ProviderAvailability } from "./adapter";

const configured = (environment: Record<string, string | undefined>, names: string[]) =>
  names.every(name => Boolean(environment[name]?.trim())) ? "present" : "missing";

export function providerAvailability(environment: Record<string, string | undefined> = process.env): ProviderAvailability[] {
  return [
    {
      id: "x", name: "X", purpose: "Account and conversation research", state: "disabled",
      reason: "Requires approved spending controls and explicit activation.",
      credentials: configured(environment, ["X_BEARER_TOKEN", "X_CLIENT_ID", "X_CLIENT_SECRET", "X_REDIRECT_URI"]),
    },
    {
      id: "grok", name: "Grok", purpose: "External research", state: "disabled",
      reason: "Requires approved spending controls and explicit activation.",
      credentials: configured(environment, ["XAI_API_KEY"]),
    },
    {
      id: "cursor", name: "Cursor", purpose: "Isolated creative coding", state: "disabled",
      reason: "Requires sandboxed execution, a spending limit, and reviewed code.",
      credentials: configured(environment, ["CURSOR_API_KEY"]),
    },
    {
      id: "reddit", name: "Reddit", purpose: "Community research", state: "disabled",
      reason: "Requires authorized commercial API access.",
      credentials: "not-checked",
    },
  ];
}
