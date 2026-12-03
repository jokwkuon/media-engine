import assert from "node:assert/strict";
import test from "node:test";
import { providerAvailability } from "../src/lib/social/providers.ts";

test("credential availability keeps external providers disabled and never returns values", () => {
  const environment = {
    X_BEARER_TOKEN: "private-x-token",
    X_CLIENT_ID: "private-x-id",
    X_CLIENT_SECRET: "private-x-secret",
    X_REDIRECT_URI: "private-redirect",
    XAI_API_KEY: "private-xai",
    CURSOR_API_KEY: " ",
    PAID_APIS_ENABLED: "true",
  };
  const providers = providerAvailability(environment);
  assert.deepEqual(providers.map(provider => [provider.id, provider.state, provider.credentials]), [
    ["x", "disabled", "present"],
    ["grok", "disabled", "present"],
    ["cursor", "disabled", "missing"],
    ["reddit", "disabled", "not-checked"],
  ]);
  assert.doesNotMatch(JSON.stringify(providers), /private-/);
});
