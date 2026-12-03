type WorkspaceEvent = {
  id: string;
  timestamp: string;
  runId: string;
  stage: string;
  type: string;
  severity: string;
  details: Record<string, unknown>;
};
export function artifactDigest(path: string): Promise<string>;
export function recordWorkspaceEvent(
  directory: string, runId: string, stage: string, type: string,
  details?: Record<string, unknown>, severity?: "info" | "warning" | "error"
): Promise<void>;
export function readWorkspaceEvents(
  directory: string, options?: { cursor?: string; stage?: string; severity?: string; limit?: number }
): Promise<{ events: WorkspaceEvent[]; nextCursor: string | null }>;
