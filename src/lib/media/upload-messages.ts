// One place for every upload message. Each says what happened AND what to do next. No dependencies.
export const UPLOAD_MESSAGES = {
  TOO_LARGE: "This video is larger than 100 MB. Trim it or export it at a lower quality, then choose it again.",
  BAD_TYPE: "This file type is not supported. Choose an MP4, WebM or MOV video.",
  TOO_LONG: "This video is longer than 3 minutes. Trim it to 3 minutes or less, then choose it again.",
  UNREADABLE: "Your browser could not read this video. Re-export it as MP4 (H.264), then choose it again.",
  NO_POSTER: "We could not create a preview picture for this video. Try another file, or re-export it as MP4 (H.264).",
  OFFLINE: "You are offline. The upload is paused and will continue by itself when your internet is back. Keep this page open.",
  NETWORK_SAVED: "The connection kept dropping, so the upload paused. Your progress is saved: choose the same video again and it will continue where it stopped.",
  NETWORK_OR_CORS: "The video could not reach storage. Check your internet connection and choose the video again. If your internet is fine, ask the site admin to check the video storage (R2 CORS) setup in docs/ENES-VIDEO-SETUP.md.",
  RATE_LIMIT: "Too many attempts, or the service is briefly busy. Wait 2 minutes, then try again.",
  UNAVAILABLE: "Video uploads are temporarily unavailable. Try again in a few minutes. If it keeps happening, contact ENES support.",
  SESSION: "Your sign-in has expired. Sign in again, then add the video again.",
  EXPIRED: "This upload has expired. Choose the video again to start a fresh upload.",
  INCOMPLETE: "The upload did not finish, so the video was not saved. Check your internet connection and choose the video again.",
  SAVE_FAILED: "The video was uploaded but could not be saved. Choose it again; this usually works on the second try.",
  START_FAILED: "The video upload could not be started. Check your internet connection and try again.",
  BAD_REQUEST: "Something went wrong with this upload request. Refresh the page and try again.",
  NOT_YOURS: "This upload does not belong to your account or has expired. Choose the video again to start a new upload.",
  NOT_VALID_VIDEO: "The uploaded file is not a valid video. Export it again as MP4 (H.264) and upload it.",
  BAD_POSTER: "The preview picture for this video is not valid. Choose the video again, or re-export it as MP4 (H.264).",
} as const;

export type UploadMessageCode = keyof typeof UPLOAD_MESSAGES;
