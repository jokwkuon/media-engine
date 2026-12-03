export interface SocialTokens {
  open_id: string;
  access_token: string;
  refresh_token: string;
  expires_in: number;
  refresh_expires_in: number;
  scope: string;
}

export interface SocialProfile {
  open_id: string;
  username?: string;
  display_name?: string;
  avatar_url?: string;
  follower_count?: number;
  following_count?: number;
  likes_count?: number;
  video_count?: number;
}

export interface SocialPost {
  id: string;
  title?: string;
  video_description?: string;
  create_time: number;
  cover_image_url?: string;
  duration?: number;
  share_url?: string;
  view_count?: number;
  like_count?: number;
  comment_count?: number;
  share_count?: number;
}

export interface SocialAdapter {
  authorizationUrl(state: string): string;
  exchange(code: string): Promise<SocialTokens>;
  refresh(token: string): Promise<SocialTokens>;
  revoke(token: string): Promise<void>;
  profile(token: string, scopes: string[]): Promise<SocialProfile>;
  posts(token: string, cursor?: number): Promise<{ videos: SocialPost[]; cursor: number; has_more: boolean }>;
}

export interface SocialPublicationStatus {
  status: string;
  fail_reason?: string;
  publicly_available_post_id?: (string | number)[];
  publicaly_available_post_id?: (string | number)[];
}

export interface SocialPublishingAdapter<Creator> {
  creator(token: string): Promise<Creator>;
  initializeVideo(token: string, direct: boolean, source: unknown, settings: unknown): Promise<{ publish_id: string; upload_url: string }>;
  initializePhotos(token: string, direct: boolean, source: unknown, settings: unknown): Promise<{ publish_id: string }>;
  uploadVideo(url: string, data: Uint8Array): Promise<void>;
  status(token: string, submissionId: string): Promise<SocialPublicationStatus>;
}

export interface ProviderAvailability {
  id: "x" | "grok" | "cursor" | "reddit";
  name: string;
  purpose: string;
  state: "disabled";
  reason: string;
  credentials: "present" | "missing" | "not-checked";
}
