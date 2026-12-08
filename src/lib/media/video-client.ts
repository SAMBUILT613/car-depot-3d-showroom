"use client";
// Browser-side video preparation and direct-to-R2 upload for ENES listings.
import { faststartMp4 } from "@/lib/media/mp4-faststart";
import {
  MAX_LISTING_VIDEO_BYTES, MAX_POSTER_BYTES, MAX_VIDEO_SECONDS, VIDEO_LIMITS_TEXT, isAllowedVideoMime, normalizeVideoMime,
} from "@/lib/media/video-shared";

export type PreparedVideo = {
  blob: Blob; mimeType: string; fileName: string;
  width: number; height: number; duration: number;
  poster: Blob; notice: string | null;
};
export type UploadedVideo = { id: string; posterUrl: string; name: string; mimeType: string };

function waitFor(target: HTMLMediaElement, ok: string, ms: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => done(new Error("timeout")), ms);
    const done = (error?: Error) => {
      window.clearTimeout(timer);
      target.removeEventListener(ok, onOk);
      target.removeEventListener("error", onError);
      error ? reject(error) : resolve();
    };
    const onOk = () => done();
    const onError = () => done(new Error("decode"));
    target.addEventListener(ok, onOk);
    target.addEventListener("error", onError);
  });
}

async function readFrame(source: Blob, maxSeconds: number) {
  const url = URL.createObjectURL(source);
  const video = document.createElement("video");
  video.muted = true; video.playsInline = true; video.preload = "auto"; video.src = url;
  try {
    await waitFor(video, "loadeddata", 20000);
    const duration = video.duration;
    if (!Number.isFinite(duration) || duration <= 0) throw new Error("duration");
    if (duration > maxSeconds) throw new Error("too-long");
    const width = video.videoWidth, height = video.videoHeight;
    if (!width || !height) throw new Error("no-video-track");
    video.currentTime = Math.min(1, Math.max(0.05, duration * 0.1));
    await waitFor(video, "seeked", 10000);
    let scale = Math.min(1, 1280 / Math.max(width, height));
    for (const quality of [0.82, 0.7, 0.55, 0.4]) {
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(16, Math.round(width * scale)); canvas.height = Math.max(16, Math.round(height * scale));
      const context = canvas.getContext("2d");
      if (!context) throw new Error("canvas");
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      const poster = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
      if (!poster) throw new Error("canvas");
      if (poster.size <= MAX_POSTER_BYTES) return { duration, width, height, poster };
      scale *= 0.75;
    }
    throw new Error("poster-size");
  } finally {
    video.removeAttribute("src"); video.load(); URL.revokeObjectURL(url);
  }
}

/** Validates the file, makes it faststart, and captures a poster frame. Throws Error with a user-friendly message. */
export async function prepareVideo(file: File): Promise<PreparedVideo> {
  const mimeType = normalizeVideoMime(file.type, file.name);
  if (!isAllowedVideoMime(mimeType)) throw new Error(`“${file.name}” is not a supported video. Use ${VIDEO_LIMITS_TEXT}.`);
  if (file.size < 1 || file.size > MAX_LISTING_VIDEO_BYTES) throw new Error(`“${file.name}” is larger than 100 MB. Trim or compress it and try again.`);

  let blob: Blob = file.type === mimeType ? file : new Blob([file], { type: mimeType });
  let frame: Awaited<ReturnType<typeof readFrame>>;
  try {
    frame = await readFrame(blob, MAX_VIDEO_SECONDS);
  } catch (cause) {
    const reason = cause instanceof Error ? cause.message : "";
    if (reason === "too-long") throw new Error(`“${file.name}” is longer than ${MAX_VIDEO_SECONDS / 60} minutes. Please upload a shorter clip.`);
    throw new Error(`“${file.name}” could not be read by this browser. Re-export it as MP4 (H.264) and try again.`);
  }

  let notice: string | null = null;
  if (mimeType !== "video/webm") {
    const fast = await faststartMp4(blob);
    if (fast.videoCodec === "hvc1" || fast.videoCodec === "hev1") {
      notice = "This video uses HEVC (H.265). Some older phones and browsers cannot play it. For the widest compatibility, record in “Most Compatible” (H.264) mode.";
    }
    if (fast.changed) {
      // Only use the rewritten file if this browser decodes it with the same size and duration.
      try {
        const check = await readFrame(fast.blob, MAX_VIDEO_SECONDS);
        if (Math.abs(check.duration - frame.duration) < 0.5 && check.width === frame.width && check.height === frame.height) blob = fast.blob;
      } catch { /* keep the original file */ }
    }
  }
  return { blob, mimeType, fileName: file.name, width: frame.width, height: frame.height, duration: frame.duration, poster: frame.poster, notice };
}

function put(url: string, headers: Record<string, string>, body: Blob, onProgress: (loaded: number) => void, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    for (const [name, value] of Object.entries(headers)) xhr.setRequestHeader(name, value);
    xhr.upload.onprogress = (event) => { if (event.lengthComputable) onProgress(event.loaded); };
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(Object.assign(new Error("status " + xhr.status), { retry: xhr.status >= 500 })));
    xhr.onerror = () => reject(Object.assign(new Error("network"), { retry: true, network: true }));
    xhr.onabort = () => reject(new DOMException("Aborted", "AbortError"));
    if (signal) {
      if (signal.aborted) { xhr.abort(); return; }
      signal.addEventListener("abort", () => xhr.abort(), { once: true });
    }
    xhr.send(body);
  });
}

async function putWithRetry(url: string, headers: Record<string, string>, body: Blob, onProgress: (loaded: number) => void, signal?: AbortSignal) {
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try { return await put(url, headers, body, onProgress, signal); }
    catch (error) {
      lastError = error;
      if ((error as { name?: string }).name === "AbortError" || !(error as { retry?: boolean }).retry) break;
      await new Promise((resolve) => setTimeout(resolve, 1500 * (attempt + 1)));
    }
  }
  const network = (lastError as { network?: boolean })?.network;
  throw new Error(network
    ? "The video could not be sent. Check your internet connection. If it keeps failing, video uploads may not be fully set up yet (R2 CORS)."
    : "The video upload was rejected. Please try again.");
}

export async function uploadPreparedVideo(video: PreparedVideo, onProgress: (fraction: number) => void, signal?: AbortSignal): Promise<UploadedVideo> {
  const start = await fetch("/api/upload/video", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mimeType: video.mimeType, byteSize: video.blob.size, posterByteSize: video.poster.size }),
    signal,
  });
  const ticket = await start.json().catch(() => null);
  if (!start.ok || !ticket?.mediaId) throw new Error(ticket?.error || "The video upload could not be started.");

  await putWithRetry(ticket.poster.url, ticket.poster.headers, video.poster, () => undefined, signal);
  await putWithRetry(ticket.video.url, ticket.video.headers, video.blob, (loaded) => onProgress(Math.min(0.99, loaded / video.blob.size)), signal);

  const finish = await fetch("/api/upload/video/complete", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mediaId: ticket.mediaId, mimeType: video.mimeType, fileName: video.fileName, width: video.width, height: video.height }),
    signal,
  });
  const done = await finish.json().catch(() => null);
  if (!finish.ok || !done?.mediaId) throw new Error(done?.error || "The video could not be saved.");
  onProgress(1);
  return { id: done.mediaId, posterUrl: URL.createObjectURL(video.poster), name: video.fileName, mimeType: video.mimeType };
}
