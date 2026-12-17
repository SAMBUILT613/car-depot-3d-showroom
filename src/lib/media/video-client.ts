"use client";
// Browser-side video preparation and resumable, parallel direct-to-R2 upload for ENES listings.
import { faststartMp4 } from "@/lib/media/mp4-faststart";
import { UPLOAD_MESSAGES, type UploadMessageCode } from "@/lib/media/upload-messages";
import {
  MAX_LISTING_VIDEO_BYTES, MAX_POSTER_BYTES, MAX_VIDEO_SECONDS, isAllowedVideoMime, normalizeVideoMime,
} from "@/lib/media/video-shared";

export type PreparedVideo = {
  blob: Blob; mimeType: string; fileName: string;
  width: number; height: number; duration: number;
  poster: Blob; notice: string | null;
  /** Identifies the chosen file so an interrupted upload can continue when the same file is chosen again. */
  resumeKey: string;
};
export type UploadedVideo = { id: string; posterUrl: string; name: string; mimeType: string };
export type UploadStatus =
  | { kind: "uploading"; resumed: boolean; partsDone: number; partsTotal: number }
  | { kind: "waiting-offline" }
  | { kind: "retrying"; attempt: number }
  | { kind: "finishing" };

/** An Error whose message already says what happened and what to do next. */
export class UploadError extends Error {
  code: UploadMessageCode | "OTHER";
  constructor(code: UploadMessageCode | "OTHER", message?: string) {
    super(message ?? (code === "OTHER" ? UPLOAD_MESSAGES.START_FAILED : UPLOAD_MESSAGES[code]));
    this.code = code;
  }
}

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

/** Validates the file, makes it faststart, and captures a poster frame. Throws UploadError with a message that says what to do. */
export async function prepareVideo(file: File): Promise<PreparedVideo> {
  const mimeType = normalizeVideoMime(file.type, file.name);
  if (!isAllowedVideoMime(mimeType)) throw new UploadError("BAD_TYPE", `“${file.name}”: ${UPLOAD_MESSAGES.BAD_TYPE}`);
  if (file.size < 1 || file.size > MAX_LISTING_VIDEO_BYTES) throw new UploadError("TOO_LARGE", `“${file.name}”: ${UPLOAD_MESSAGES.TOO_LARGE}`);

  let blob: Blob = file.type === mimeType ? file : new Blob([file], { type: mimeType });
  let frame: Awaited<ReturnType<typeof readFrame>>;
  try {
    frame = await readFrame(blob, MAX_VIDEO_SECONDS);
  } catch (cause) {
    const reason = cause instanceof Error ? cause.message : "";
    if (reason === "too-long") throw new UploadError("TOO_LONG", `“${file.name}”: ${UPLOAD_MESSAGES.TOO_LONG}`);
    if (reason === "poster-size" || reason === "canvas") throw new UploadError("NO_POSTER");
    throw new UploadError("UNREADABLE", `“${file.name}”: ${UPLOAD_MESSAGES.UNREADABLE}`);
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
  return {
    blob, mimeType, fileName: file.name, width: frame.width, height: frame.height, duration: frame.duration, poster: frame.poster, notice,
    resumeKey: `${file.name}|${file.size}|${file.lastModified}`,
  };
}

// ---------- resumable upload ----------

const STORE_PREFIX = "enes-video-upload:";
const STORE_MAX_AGE_MS = 24 * 60 * 60 * 1000;
type Saved = { mediaId: string; uploadId: string; byteSize: number; mimeType: string; savedAt: number };

const readSaved = (video: PreparedVideo): Saved | null => {
  try {
    const raw = window.localStorage.getItem(STORE_PREFIX + video.resumeKey);
    if (!raw) return null;
    const saved = JSON.parse(raw) as Saved;
    if (saved && saved.byteSize === video.blob.size && saved.mimeType === video.mimeType && Date.now() - saved.savedAt < STORE_MAX_AGE_MS && typeof saved.uploadId === "string" && typeof saved.mediaId === "string") return saved;
    window.localStorage.removeItem(STORE_PREFIX + video.resumeKey);
  } catch { /* storage unavailable: uploads still work, they just cannot resume after a reload */ }
  return null;
};
const writeSaved = (video: PreparedVideo, saved: Saved) => { try { window.localStorage.setItem(STORE_PREFIX + video.resumeKey, JSON.stringify(saved)); } catch { /* ignore */ } };
const clearSaved = (video: PreparedVideo) => { try { window.localStorage.removeItem(STORE_PREFIX + video.resumeKey); } catch { /* ignore */ } };

type PartUrl = { partNumber: number; url: string };
type Ticket = { mediaId: string; uploadId: string; partSize: number; done: { partNumber: number; size: number }[]; parts: PartUrl[]; poster: { url: string; headers: Record<string, string> } };

const sleep = (ms: number, signal?: AbortSignal) => new Promise<void>((resolve, reject) => {
  const timer = window.setTimeout(resolve, ms);
  signal?.addEventListener("abort", () => { window.clearTimeout(timer); reject(new DOMException("Aborted", "AbortError")); }, { once: true });
});

function waitUntilOnline(signal?: AbortSignal): Promise<void> {
  if (navigator.onLine) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const done = () => { window.removeEventListener("online", done); resolve(); };
    window.addEventListener("online", done);
    signal?.addEventListener("abort", () => { window.removeEventListener("online", done); reject(new DOMException("Aborted", "AbortError")); }, { once: true });
  });
}

async function api(body: Record<string, unknown>, signal?: AbortSignal) {
  let response: Response;
  try {
    response = await fetch("/api/upload/video/multipart", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal });
  } catch (cause) {
    if ((cause as { name?: string })?.name === "AbortError") throw cause;
    throw new UploadError(navigator.onLine ? "START_FAILED" : "OFFLINE");
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.ok) {
    const code = typeof data?.code === "string" ? data.code : "";
    throw new UploadError(code in UPLOAD_MESSAGES ? (code as UploadMessageCode) : "OTHER", typeof data?.error === "string" ? data.error : undefined);
  }
  return data;
}

/** Sends one blob with PUT and progress. Rejects with {status} for HTTP errors or {network:true} when the request never completed. */
function put(url: string, headers: Record<string, string>, body: Blob, onProgress: (loaded: number) => void, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    for (const [name, value] of Object.entries(headers)) xhr.setRequestHeader(name, value);
    xhr.upload.onprogress = (event) => { if (event.lengthComputable) onProgress(event.loaded); };
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject({ status: xhr.status }));
    xhr.onerror = () => reject({ network: true });
    xhr.ontimeout = () => reject({ network: true });
    xhr.onabort = () => reject(new DOMException("Aborted", "AbortError"));
    if (signal) {
      if (signal.aborted) { reject(new DOMException("Aborted", "AbortError")); return; }
      signal.addEventListener("abort", () => xhr.abort(), { once: true });
    }
    xhr.send(body);
  });
}

/** Keeps the screen awake and warns before leaving the page while an upload is running. Returns a cleanup function. */
export function guardUpload(): () => void {
  let lock: { release(): Promise<void> } | null = null;
  let active = true;
  const wake = async () => {
    try {
      const wakeLock = (navigator as unknown as { wakeLock?: { request(type: "screen"): Promise<{ release(): Promise<void> }> } }).wakeLock;
      if (active && wakeLock && document.visibilityState === "visible") lock = await wakeLock.request("screen");
    } catch { /* not supported, or refused (battery saver): the upload still works */ }
  };
  const onVisible = () => { if (document.visibilityState === "visible") void wake(); };
  const onLeave = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
  void wake();
  document.addEventListener("visibilitychange", onVisible);
  window.addEventListener("beforeunload", onLeave);
  return () => {
    active = false;
    document.removeEventListener("visibilitychange", onVisible);
    window.removeEventListener("beforeunload", onLeave);
    void lock?.release().catch(() => undefined);
  };
}

const RETRY_DELAYS = [1000, 2000, 4000, 8000, 15000];

export async function uploadPreparedVideo(
  video: PreparedVideo,
  onProgress: (fraction: number) => void,
  signal?: AbortSignal,
  onStatus?: (status: UploadStatus) => void,
): Promise<UploadedVideo> {
  const release = guardUpload();
  try {
    const base = { mimeType: video.mimeType, byteSize: video.blob.size };

    // 1. Continue a saved upload for this same file, or start a new one.
    let ticket: Ticket | null = null;
    let resumed = false;
    const saved = readSaved(video);
    if (saved) {
      try { ticket = await api({ action: "resume", mediaId: saved.mediaId, uploadId: saved.uploadId, ...base }, signal) as Ticket; resumed = true; }
      catch (error) {
        if ((error as { name?: string })?.name === "AbortError") throw error;
        clearSaved(video); // expired or unknown: start over
      }
    }
    if (!ticket) ticket = await api({ action: "start", posterByteSize: video.poster.size, ...base }, signal) as Ticket;
    writeSaved(video, { mediaId: ticket.mediaId, uploadId: ticket.uploadId, byteSize: video.blob.size, mimeType: video.mimeType, savedAt: Date.now() });

    const partSize = ticket.partSize;
    const total = Math.ceil(video.blob.size / partSize);
    const sizeOf = (n: number) => Math.min(partSize, video.blob.size - (n - 1) * partSize);
    const done = new Set(ticket.done.map((part) => part.partNumber));
    let urls = new Map(ticket.parts.map((part) => [part.partNumber, part.url]));
    let doneBytes = [...done].reduce((sum, n) => sum + sizeOf(n), 0);
    const inFlight = new Map<number, number>();
    let anyPartSent = done.size > 0;
    const report = () => {
      let live = 0; for (const loaded of inFlight.values()) live += loaded;
      onProgress(Math.min(0.99, (doneBytes + live) / video.blob.size));
    };
    const status = (s: UploadStatus) => onStatus?.(s);
    status({ kind: "uploading", resumed, partsDone: done.size, partsTotal: total });
    report();

    // The small preview picture goes first so a failure shows up early.
    await sendWithRetries(() => put(ticket!.poster.url, ticket!.poster.headers, video.poster, () => undefined, signal), signal, () => anyPartSent, status);

    // 2. Upload the missing parts, several at a time.
    const connection = (navigator as unknown as { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    const concurrency = connection?.saveData || connection?.effectiveType === "2g" || connection?.effectiveType === "slow-2g" ? 2 : 4;
    const queue = [...urls.keys()].filter((n) => !done.has(n)).sort((a, b) => a - b);
    let refreshing: Promise<void> | null = null;
    const refreshUrls = () => (refreshing ??= (async () => {
      try {
        const fresh = await api({ action: "resume", mediaId: ticket!.mediaId, uploadId: ticket!.uploadId, ...base }, signal) as Ticket;
        urls = new Map(fresh.parts.map((part) => [part.partNumber, part.url]));
      } finally { refreshing = null; }
    })());

    const worker = async () => {
      for (;;) {
        const n = queue.shift();
        if (n === undefined) return;
        const slice = video.blob.slice((n - 1) * partSize, (n - 1) * partSize + sizeOf(n)); // no type: no Content-Type header is sent
        await sendWithRetries(
          async () => {
            let url = urls.get(n);
            if (!url) { await refreshUrls(); url = urls.get(n); }
            if (!url) throw { status: 403 };
            try { await put(url, {}, slice, (loaded) => { inFlight.set(n, loaded); report(); }, signal); }
            catch (error) { inFlight.delete(n); throw error; }
          },
          signal, () => anyPartSent, status, async () => { await refreshUrls(); },
        );
        inFlight.delete(n); done.add(n); doneBytes += sizeOf(n); anyPartSent = true; report();
        status({ kind: "uploading", resumed, partsDone: done.size, partsTotal: total });
      }
    };
    await Promise.all(Array.from({ length: Math.min(concurrency, queue.length) }, worker));

    // 3. Join the parts, then register the video for review.
    status({ kind: "finishing" });
    await api({ action: "complete", mediaId: ticket.mediaId, uploadId: ticket.uploadId, ...base }, signal);
    let finish: Response;
    try {
      finish = await fetch("/api/upload/video/complete", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mediaId: ticket.mediaId, mimeType: video.mimeType, fileName: video.fileName, width: video.width, height: video.height }),
        signal,
      });
    } catch (cause) {
      if ((cause as { name?: string })?.name === "AbortError") throw cause;
      throw new UploadError("SAVE_FAILED");
    }
    const result = await finish.json().catch(() => null);
    if (!finish.ok || !result?.mediaId) throw new UploadError("OTHER", typeof result?.error === "string" ? result.error : UPLOAD_MESSAGES.SAVE_FAILED);
    clearSaved(video);
    onProgress(1);
    return { id: result.mediaId, posterUrl: URL.createObjectURL(video.poster), name: video.fileName, mimeType: video.mimeType };
  } finally {
    release();
  }
}

/** Runs one request with retries. Offline time is waited out (not counted). Expired URLs (403) are refreshed once per attempt. */
async function sendWithRetries(
  run: () => Promise<void>, signal: AbortSignal | undefined, anySent: () => boolean,
  status: (s: UploadStatus) => void, onExpired?: () => Promise<void>,
) {
  let attempt = 0;
  for (;;) {
    try {
      if (!navigator.onLine) status({ kind: "waiting-offline" });
      await waitUntilOnline(signal);
      return await run();
    } catch (error) {
      if ((error as { name?: string })?.name === "AbortError") throw error;
      if (error instanceof UploadError) throw error;
      const e = error as { status?: number; network?: boolean };
      if (!navigator.onLine) { status({ kind: "waiting-offline" }); continue; } // paused; resumes by itself, attempt not counted
      if (e.status === 403 && onExpired && attempt < 2) { attempt++; await onExpired(); continue; }
      if (e.status !== undefined && e.status < 500 && e.status !== 408 && e.status !== 429 && e.status !== 403) throw new UploadError("INCOMPLETE");
      if (attempt >= RETRY_DELAYS.length) throw new UploadError(anySent() ? "NETWORK_SAVED" : "NETWORK_OR_CORS");
      status({ kind: "retrying", attempt: attempt + 1 });
      await sleep(RETRY_DELAYS[attempt] + Math.random() * 400, signal);
      attempt++;
    }
  }
}
