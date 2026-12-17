// ENES video support: constants and pure helpers shared by server and browser code.
// Keep this file free of Node-only and DOM-only imports.

/** Largest accepted video file. Bigger files load slowly for buyers on mobile data. */
export const MAX_LISTING_VIDEO_BYTES = 100 * 1024 * 1024;
/** Videos allowed per listing. Photos and videos together are still capped at 10. */
export const MAX_LISTING_VIDEOS = 2;
export const MAX_LISTING_MEDIA = 10;
/** Longest accepted clip, checked in the browser before upload. */
export const MAX_VIDEO_SECONDS = 180;
export const MAX_VIDEO_DIMENSION = 4096;
/** Poster frame (JPEG) captured in the browser and shown before the video loads. */
export const MAX_POSTER_BYTES = 600 * 1024;
/** Sellers' videos on an already-live listing still wait for ENES review (photos go live immediately). */
export const VIDEO_REVIEW_REQUIRED_FOR_SELLER_EDITS = true;

export const VIDEO_MIME_TYPES = ["video/mp4", "video/webm", "video/quicktime"] as const;
export type VideoMime = (typeof VIDEO_MIME_TYPES)[number];

export function isVideoMime(mimeType: string | null | undefined): boolean {
  return typeof mimeType === "string" && mimeType.startsWith("video/");
}

export function isAllowedVideoMime(mimeType: unknown): mimeType is VideoMime {
  return typeof mimeType === "string" && (VIDEO_MIME_TYPES as readonly string[]).includes(mimeType);
}

export function videoExtension(mimeType: string): "mp4" | "webm" | "mov" {
  if (mimeType === "video/webm") return "webm";
  if (mimeType === "video/quicktime") return "mov";
  return "mp4";
}

/** Extension for any listing media object (image or video). */
export function mediaExtension(mimeType: string): string {
  if (isVideoMime(mimeType)) return videoExtension(mimeType);
  return mimeType === "image/png" ? "png" : mimeType === "image/webp" ? "webp" : "jpg";
}

const VIDEO_EXTENSION = /\.(mp4|webm|mov)$/i;

export function isVideoKey(key: string): boolean {
  return VIDEO_EXTENSION.test(key.split("?")[0]);
}

/** "a/b/id.mp4" -> "a/b/id.poster.jpg" (same rule for object keys and public URLs). */
export function videoPosterKey(videoKey: string): string {
  return videoKey.replace(VIDEO_EXTENSION, ".poster.jpg");
}

export function videoPosterUrl(videoUrl: string | null | undefined): string | null {
  if (!videoUrl || !VIDEO_EXTENSION.test(videoUrl.split("?")[0])) return null;
  return videoUrl.replace(VIDEO_EXTENSION, ".poster.jpg");
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

/** Browsers often report an empty or odd type; map by extension as a fallback. */
export function normalizeVideoMime(type: string, fileName: string): string {
  const t = (type || "").toLowerCase();
  if (t === "video/x-m4v") return "video/mp4";
  if (t) return t;
  const ext = fileName.toLowerCase().split(".").pop();
  if (ext === "mp4" || ext === "m4v") return "video/mp4";
  if (ext === "mov") return "video/quicktime";
  if (ext === "webm") return "video/webm";
  return "";
}

export const VIDEO_LIMITS_TEXT = "MP4, WebM or MOV · up to 100 MB · up to 3 minutes";
