export const maxVideoBytes = 32 * 1024 * 1024;
export const maxPhotoBytes = 20 * 1024 * 1024;

export function verifiedPhotoUrl(value: string, prefix: string) {
  try {
    const url = new URL(value);
    const root = new URL(prefix);
    const path = root.pathname.endsWith("/") ? root.pathname : root.pathname + "/";
    if (root.protocol !== "https:" || root.username || root.password || root.search || root.hash ||
        url.origin !== root.origin || url.username || url.password || url.hash || url.search ||
        /%|\\/.test(url.pathname) || !url.pathname.startsWith(path) || url.pathname === path) return null;
    return url.href;
  } catch { return null; }
}

export function publishingStatus(status: string) {
  switch (status) {
    case "SEND_TO_USER_INBOX": return "inbox";
    case "PUBLISH_COMPLETE": return "published";
    case "FAILED": return "failed";
    case "PROCESSING_UPLOAD":
    case "PROCESSING_DOWNLOAD": return "processing";
    default: return "unknown";
  }
}

export function sandboxPostingAllowed(environment: string, scopes: string[], mode: "direct" | "inbox") {
  return environment === "sandbox" && scopes.includes(mode === "direct" ? "video.publish" : "video.upload");
}
