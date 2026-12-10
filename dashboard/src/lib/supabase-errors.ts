// Classifies Supabase/PostgREST failures so callers can tolerate only what is
// intentionally optional (a table or function not deployed yet) and surface
// authentication, network and schema problems instead of swallowing them.

export type SupabaseFailure = "missing_relation" | "auth" | "permission" | "schema" | "network" | "unknown";

export type ErrorLike = { code?: string | null; message?: string | null; details?: string | null; hint?: string | null } | null | undefined;

export function classifySupabaseError(error: ErrorLike, httpStatus?: number): SupabaseFailure {
  const code = error?.code ?? "";
  const message = (error?.message ?? "") + " " + (error?.details ?? "");
  // PGRST205: table not in schema cache. PGRST202: function not found. 42P01/42883: undefined table/function.
  if (["PGRST205", "PGRST202", "42P01", "42883"].includes(code)) return "missing_relation";
  if (/^PGRST30\d$/.test(code) || code === "28000" || httpStatus === 401 || /JWT|invalid token|revoked sync token/i.test(message)) return "auth";
  if (code === "42501" || httpStatus === 403) return "permission";
  // PGRST204: column not found. PGRST200: relationship not found. 42703: undefined column.
  if (["PGRST204", "PGRST200", "42703", "42P10"].includes(code)) return "schema";
  if (/fetch failed|Failed to fetch|NetworkError|ECONNREFUSED|ECONNRESET|ENOTFOUND|ETIMEDOUT|EAI_AGAIN|socket hang up|aborted/i.test(message) || httpStatus === 0) return "network";
  return "unknown";
}

export const failureAdvice: Record<SupabaseFailure, string> = {
  missing_relation: "not deployed in this database",
  auth: "authentication failed or the session/token expired",
  permission: "permission denied (row level security or grants)",
  schema: "schema mismatch: a column or relationship is missing",
  network: "network failure reaching Supabase",
  unknown: "unexpected Supabase error",
};

export class SupabaseRequestError extends Error {
  readonly failure: SupabaseFailure;
  readonly target: string;
  constructor(failure: SupabaseFailure, target: string, detail: string) {
    super(target + ": " + failureAdvice[failure] + (detail ? " (" + detail.slice(0, 200) + ")" : ""));
    this.name = "SupabaseRequestError";
    this.failure = failure;
    this.target = target;
  }
}
