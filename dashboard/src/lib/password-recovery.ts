// Password recovery helpers shared by the sign-in page and tests. Browser and Node safe.

export const MIN_PASSWORD_LENGTH = 8;

/** The subset of the Supabase auth client the recovery flow uses. */
export type RecoveryAuth = {
  resetPasswordForEmail(email: string, options: { redirectTo: string }): Promise<{ error: { message: string } | null }>;
  updateUser(attributes: { password: string }): Promise<{ error: { message: string } | null }>;
};

/**
 * Supabase reports an invalid, used or expired recovery link by redirecting with
 * error parameters in the URL fragment (implicit flow) or query (PKCE flow).
 */
export function readAuthRedirectError(href: string): string | null {
  let url: URL;
  try { url = new URL(href); } catch { return null; }
  const params = [new URLSearchParams(url.hash.replace(/^#/, "")), url.searchParams];
  for (const p of params) {
    const code = p.get("error_code"), error = p.get("error"), description = p.get("error_description");
    if (!code && !error) continue;
    if (code === "otp_expired") return "This password reset link is invalid or has expired. Request a new one.";
    return (description || error || code || "Authentication failed").replaceAll("+", " ").slice(0, 200);
  }
  return null;
}

/** Removes auth parameters from the address bar so a reload does not replay them. */
export function stripAuthParameters(href: string): string {
  const url = new URL(href);
  const authKeys = ["error", "error_code", "error_description", "access_token", "refresh_token", "expires_at", "expires_in", "token_type", "type", "code", "provider_token", "sb"];
  for (const key of authKeys) url.searchParams.delete(key);
  const hash = new URLSearchParams(url.hash.replace(/^#/, ""));
  for (const key of authKeys) hash.delete(key);
  url.hash = hash.toString();
  return url.toString().replace(/#$/, "");
}

export function validateNewPassword(password: string, confirmation: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) return "Use at least " + MIN_PASSWORD_LENGTH + " characters.";
  if (password !== confirmation) return "The passwords do not match.";
  return null;
}

/** Same message whether or not the address has an account, so the form does not reveal registered emails. */
export const RESET_REQUESTED = "If an account exists for that email, a password reset link is on its way. Open it on this device.";

export async function requestPasswordReset(auth: RecoveryAuth, email: string, redirectTo: string): Promise<{ ok: true; message: string } | { ok: false; message: string }> {
  const address = email.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) return { ok: false, message: "Enter the email address you sign in with." };
  const { error } = await auth.resetPasswordForEmail(address, { redirectTo });
  // Rate limits and outages are reported; unknown addresses are not distinguishable from known ones.
  if (error) return { ok: false, message: error.message || "Could not send a reset link." };
  return { ok: true, message: RESET_REQUESTED };
}

export async function submitNewPassword(auth: RecoveryAuth, password: string, confirmation: string): Promise<{ ok: true } | { ok: false; message: string }> {
  const invalid = validateNewPassword(password, confirmation);
  if (invalid) return { ok: false, message: invalid };
  const { error } = await auth.updateUser({ password });
  if (error) return { ok: false, message: error.message || "Could not update your password." };
  return { ok: true };
}
