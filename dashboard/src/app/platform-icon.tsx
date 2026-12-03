import type { ReactNode } from "react";

const marks: Record<string, ReactNode> = {
  facebook: <path fill="currentColor" d="M14 22v-9h3l.5-3.5H14V7.3c0-1 .3-1.8 1.8-1.8H18V2.4c-.4-.1-1.7-.4-3.1-.4C11.8 2 10 3.9 10 7.1v2.4H7V13h3v9z" />,
  instagram: <g fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><path strokeLinecap="round" d="M17.5 6.5h.01" /></g>,
  tiktok: <path fill="currentColor" d="M14 2h3c.2 2.8 1.9 4.4 4.5 4.6v3.3A8 8 0 0 1 17 8.5v7.2a6.3 6.3 0 1 1-6.3-6.3h1v3.4h-1a2.9 2.9 0 1 0 3.3 2.9z" />,
  youtube: <><rect x="2" y="5" width="20" height="14" rx="4" fill="currentColor" /><path fill="var(--surface)" d="m10 8 6 4-6 4z" /></>,
  x: <path fill="currentColor" d="M3 3h5l5.1 6.7L19 3h2l-7 8.2L22 21h-5l-5.6-7.3L5 21H3l7.5-8.8zm3 1.6 12 14.8h1.1L7.2 4.6z" />,
  reddit: <g fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><path d="m12 9 1.5-5 4.4 1" /><circle cx="19" cy="5" r="1.5" /><ellipse cx="12" cy="15" rx="8" ry="5" /><path d="M4 13a2 2 0 1 0 0 4m16-4a2 2 0 1 1 0 4m-11-.1q3 2 6 0M8.5 14h.01m7 0h.01" /></g>,
  threads: <path fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" d="M19.2 8c-.9-3.2-3.3-5-7-5C7 3 4 6.4 4 12s3 9 8.2 9c4.1 0 7.1-2 7.1-5.3 0-3.2-2.9-4.8-6.5-4.8-2.9 0-4.3 1.2-4.3 2.9 0 1.5 1.2 2.5 3 2.5 2.5 0 4-1.8 4-5.2 0-2.6-1.4-4.5-3.8-4.5-1.5 0-2.5.6-3.3 1.6" />,
};

export function PlatformIcon({ platform }: { platform: string }) {
  const key = platform.toLowerCase();
  if (!Object.hasOwn(marks, key)) return null;
  const mark = marks[key];
  return <svg className="platform-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">{mark}</svg>;
}
