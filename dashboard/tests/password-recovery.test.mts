import assert from "node:assert/strict";
import test from "node:test";
import {
  MIN_PASSWORD_LENGTH, RESET_REQUESTED, readAuthRedirectError, requestPasswordReset, stripAuthParameters,
  submitNewPassword, validateNewPassword, type RecoveryAuth,
} from "../src/lib/password-recovery.ts";

function fakeAuth(overrides: Partial<{ reset: { message: string } | null; update: { message: string } | null }> = {}) {
  const calls: { reset: [string, { redirectTo: string }][]; update: { password: string }[] } = { reset: [], update: [] };
  const auth: RecoveryAuth = {
    async resetPasswordForEmail(email, options) { calls.reset.push([email, options]); return { error: overrides.reset ?? null }; },
    async updateUser(attributes) { calls.update.push(attributes); return { error: overrides.update ?? null }; },
  };
  return { auth, calls };
}

test("expired or used recovery links produce a clear message from fragment or query", () => {
  const expired = "http://localhost:3000/#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired";
  assert.match(readAuthRedirectError(expired)!, /invalid or has expired/);
  assert.equal(readAuthRedirectError("http://localhost:3000/?error=server_error&error_description=Database+error"), "Database error");
  assert.equal(readAuthRedirectError("http://localhost:3000/#access_token=abc&type=recovery"), null);
  assert.equal(readAuthRedirectError("not a url"), null);
});

test("auth parameters are removed from the address bar but other state is kept", () => {
  const cleaned = stripAuthParameters("http://localhost:3000/?tab=x&code=123#access_token=a&refresh_token=b&type=recovery");
  assert.equal(cleaned, "http://localhost:3000/?tab=x");
  assert.equal(stripAuthParameters("http://localhost:3000/#error=access_denied&error_code=otp_expired"), "http://localhost:3000/");
});

test("new passwords must meet the minimum length and match the confirmation", () => {
  assert.match(validateNewPassword("short", "short")!, new RegExp(String(MIN_PASSWORD_LENGTH)));
  assert.match(validateNewPassword("long enough 1", "long enough 2")!, /do not match/);
  assert.equal(validateNewPassword("long enough 1", "long enough 1"), null);
});

test("invalid passwords never reach the auth server", async () => {
  const { auth, calls } = fakeAuth();
  assert.deepEqual(await submitNewPassword(auth, "abc", "abc"), { ok: false, message: "Use at least 8 characters." });
  assert.equal(calls.update.length, 0);
});

test("a successful update sends only the new password", async () => {
  const { auth, calls } = fakeAuth();
  assert.deepEqual(await submitNewPassword(auth, "correct horse", "correct horse"), { ok: true });
  assert.deepEqual(calls.update, [{ password: "correct horse" }]);
});

test("server rejections (expired session, weak password) are shown, not swallowed", async () => {
  const { auth } = fakeAuth({ update: { message: "Auth session missing!" } });
  assert.deepEqual(await submitNewPassword(auth, "correct horse", "correct horse"), { ok: false, message: "Auth session missing!" });
});

test("reset requests do not reveal whether an email is registered", async () => {
  const { auth, calls } = fakeAuth();
  assert.deepEqual(await requestPasswordReset(auth, " someone@example.com ", "http://localhost:3000/"), { ok: true, message: RESET_REQUESTED });
  assert.deepEqual(calls.reset, [["someone@example.com", { redirectTo: "http://localhost:3000/" }]]);
  assert.equal((await requestPasswordReset(auth, "not-an-email", "http://localhost:3000/")).ok, false);
  assert.equal(calls.reset.length, 1);
  const limited = fakeAuth({ reset: { message: "For security purposes, you can only request this after 60 seconds." } });
  assert.deepEqual(await requestPasswordReset(limited.auth, "a@b.co", "http://x/"), { ok: false, message: "For security purposes, you can only request this after 60 seconds." });
});
