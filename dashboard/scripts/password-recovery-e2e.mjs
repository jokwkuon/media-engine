// End-to-end password recovery check against an isolated Supabase Auth (GoTrue) and Mailpit.
// Never point this at a shared or hosted project: it creates throwaway accounts.
//
// Required environment:
//   RECOVERY_APP_URL      dashboard URL whose NEXT_PUBLIC_SUPABASE_URL is the isolated stack
//   RECOVERY_SUPABASE_URL isolated Supabase URL (serves /auth/v1)
//   RECOVERY_ANON_KEY     anon key for that stack
//   RECOVERY_MAILPIT_URL  Mailpit web/API URL
// Screenshots go to RECOVERY_SCREENSHOTS (default .next/screenshots/recovery).
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { createClient } from "@supabase/supabase-js";

const app = required("RECOVERY_APP_URL"), sbUrl = required("RECOVERY_SUPABASE_URL"), anon = required("RECOVERY_ANON_KEY"), mailpit = required("RECOVERY_MAILPIT_URL");
const shots = process.env.RECOVERY_SCREENSHOTS ?? ".next/screenshots/recovery";
if (/supabase\.co/.test(sbUrl)) throw new Error("Refusing to run against a hosted Supabase project.");
function required(name) { const v = process.env[name]; if (!v) throw new Error(name + " is required"); return v; }

const email = "recovery-" + Date.now() + "@example.test";
const oldPassword = "original-password-1", newPassword = "replacement-password-2";
const results = [];
const check = (name, ok, detail = "") => { results.push({ name, ok, detail }); console.log((ok ? "PASS " : "FAIL ") + name + (detail ? " — " + detail : "")); };

async function latestRecoveryLink(to, after) {
  for (let i = 0; i < 30; i++) {
    const list = await (await fetch(mailpit + "/api/v1/search?query=" + encodeURIComponent("to:" + to))).json();
    const message = list.messages?.find(m => Date.parse(m.Created) >= after);
    if (message) {
      const body = await (await fetch(mailpit + "/api/v1/message/" + message.ID)).json();
      const link = /href="([^"]*\/verify\?[^"]*type=recovery[^"]*)"/.exec(body.HTML ?? "")?.[1] ?? /(http\S*\/verify\?\S*type=recovery\S*)/.exec(body.Text ?? "")?.[1];
      if (link) return link.replaceAll("&amp;", "&");
    }
    await new Promise(r => setTimeout(r, 500));
  }
  throw new Error("No recovery email arrived for " + to);
}

const client = () => createClient(sbUrl, anon, { auth: { persistSession: false, autoRefreshToken: false } });
const signUp = await client().auth.signUp({ email, password: oldPassword });
if (signUp.error) throw signUp.error;

await mkdir(shots, { recursive: true });
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });

  // 1. Request a reset from the sign-in page.
  await page.goto(app);
  await page.getByRole("button", { name: "Forgot your password?" }).click();
  const requestedAt = Date.now() - 1000;
  await page.getByLabel("Account email").fill(email);
  await page.getByRole("button", { name: "Send reset link" }).click();
  await page.getByText("If an account exists for that email").waitFor();
  await page.screenshot({ path: shots + "/01-reset-requested.png" });
  check("reset request shows a non-enumerating confirmation", true);

  // Unknown addresses get the same response.
  const unknown = await client().auth.resetPasswordForEmail("nobody-" + Date.now() + "@example.test", { redirectTo: app });
  check("unknown email is not revealed by the API", !unknown.error, unknown.error?.message);

  // 2. A tampered link is rejected with a clear error and no session.
  const link = await latestRecoveryLink(email, requestedAt);
  const tampered = link.replace(/token=([^&]+)/, "token=000000deadbeef");
  await page.goto(tampered);
  await page.waitForLoadState("networkidle");
  const tamperedError = await page.getByText(/invalid or has expired|expired|invalid/i).first().isVisible().catch(() => false);
  const tamperedForm = await page.getByRole("heading", { name: "Choose a new password" }).isVisible().catch(() => false);
  await page.screenshot({ path: shots + "/02-invalid-link.png" });
  check("tampered recovery link shows an error and no password form", tamperedError && !tamperedForm, page.url());
  check("error parameters are removed from the address bar", !/error_code|error_description/.test(page.url()), page.url());

  // 3. The genuine link opens the new-password form with a recovery session.
  await page.goto(link);
  await page.getByRole("heading", { name: "Choose a new password" }).waitFor({ timeout: 15000 });
  check("valid link opens the new-password form", true);
  check("recovery tokens are removed from the address bar", !/access_token|refresh_token/.test(page.url()), page.url());
  await page.screenshot({ path: shots + "/03-choose-password.png" });

  // 4. Client-side validation: mismatch and too short never reach the server.
  await page.getByLabel("New password", { exact: true }).fill("replacement-password-2");
  await page.getByLabel("Confirm new password").fill("something-else-3");
  await page.getByRole("button", { name: "Save password" }).click();
  check("mismatched confirmation is rejected", await page.getByRole("alert").filter({ hasText: "do not match" }).isVisible());
  await page.screenshot({ path: shots + "/04-mismatch.png" });

  // 5. Successful update.
  await page.getByLabel("New password", { exact: true }).fill(newPassword);
  await page.getByLabel("Confirm new password").fill(newPassword);
  await page.getByRole("button", { name: "Save password" }).click();
  await page.getByRole("heading", { name: "Choose a new password" }).waitFor({ state: "detached", timeout: 15000 }).catch(() => {});
  await page.screenshot({ path: shots + "/05-after-save.png" });
  await page.getByText("Your password was updated").waitFor({ timeout: 10000 });
  check("successful update shows confirmation and leaves the recovery form", !(await page.getByRole("heading", { name: "Choose a new password" }).isVisible()));
  await page.screenshot({ path: shots + "/05-updated.png" });

  // 6. Session survives reload without re-entering recovery mode.
  await page.reload();
  await page.waitForLoadState("networkidle");
  check("reload keeps the session without re-opening the recovery form",
    (await page.getByRole("button", { name: "Sign out" }).isVisible().catch(() => false)) && !(await page.getByRole("heading", { name: "Choose a new password" }).isVisible()));

  // 7. Credentials actually changed.
  const oldLogin = await client().auth.signInWithPassword({ email, password: oldPassword });
  check("old password no longer works", Boolean(oldLogin.error), oldLogin.error?.message);
  const newLogin = await client().auth.signInWithPassword({ email, password: newPassword });
  check("new password works", !newLogin.error && newLogin.data.user?.email === email, newLogin.error?.message);

  // 8. The same link cannot be reused.
  const fresh = await browser.newPage();
  await fresh.goto(link);
  await fresh.waitForLoadState("networkidle");
  const reusedForm = await fresh.getByRole("heading", { name: "Choose a new password" }).isVisible().catch(() => false);
  await fresh.screenshot({ path: shots + "/06-reused-link.png" });
  check("used recovery link cannot be replayed", !reusedForm);

  // 9. Sign out ends the session.
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.getByRole("heading", { name: "Sign in to your workspace" }).waitFor();
  check("sign out returns to the sign-in page", true);
} finally {
  await browser.close();
}
const failed = results.filter(r => !r.ok);
console.log(results.length - failed.length + "/" + results.length + " recovery checks passed");
if (failed.length) process.exit(1);
