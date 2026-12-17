"use client";
import { useRef, useState } from "react";
import { Film } from "lucide-react";
import { prepareVideo, uploadPreparedVideo, type UploadStatus, type UploadedVideo } from "@/lib/media/video-client";
import { UPLOAD_MESSAGES } from "@/lib/media/upload-messages";
import { VIDEO_LIMITS_TEXT } from "@/lib/media/video-shared";

export function VideoUploadButton({ remaining, disabled, onUploaded, onBusyChange, onError }: {
  remaining: number;
  disabled?: boolean;
  onUploaded: (video: UploadedVideo) => void;
  onBusyChange?: (busy: boolean) => void;
  onError: (message: string) => void;
}) {
  const [stage, setStage] = useState<"idle" | "preparing" | "uploading">("idle");
  const [progress, setProgress] = useState(0);
  const [notice, setNotice] = useState("");
  const [status, setStatus] = useState<UploadStatus | null>(null);
  const [paused, setPaused] = useState(false);
  const abort = useRef<AbortController | null>(null);

  async function onChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (remaining < 1) { onError("This listing already has the maximum number of photos and videos. Remove one, then add the video again."); return; }
    onError(""); setNotice(""); setProgress(0); setStatus(null); setPaused(false); setStage("preparing"); onBusyChange?.(true);
    const controller = new AbortController();
    abort.current = controller;
    try {
      const prepared = await prepareVideo(file);
      if (prepared.notice) setNotice(prepared.notice);
      setStage("uploading");
      const uploaded = await uploadPreparedVideo(prepared, (value) => { setProgress(value); setStatus((current) => (current && (current.kind === "waiting-offline" || current.kind === "retrying") && navigator.onLine ? null : current)); }, controller.signal, setStatus);
      onUploaded(uploaded);
    } catch (cause) {
      if ((cause as { name?: string })?.name === "AbortError") setPaused(true);
      else onError(cause instanceof Error && cause.message ? cause.message : UPLOAD_MESSAGES.START_FAILED);
    } finally {
      abort.current = null; setStage("idle"); setStatus(null); onBusyChange?.(false);
    }
  }

  const busy = stage !== "idle";
  const percent = Math.round(progress * 100);
  const line = !status ? "" : status.kind === "waiting-offline" ? UPLOAD_MESSAGES.OFFLINE
    : status.kind === "retrying" ? "The connection is weak. Retrying automatically (attempt " + status.attempt + ")… keep this page open."
    : status.kind === "finishing" ? "Almost done. Saving your video…"
    : status.resumed ? "Continuing your earlier upload (" + status.partsDone + " of " + status.partsTotal + " parts already sent)." : "";
  return (
    <div className="mt-4 rounded-[12px] border border-dashed border-[#CFC8BB] bg-[#F0F8F4] p-4">
      <label className={"flex min-h-16 items-center justify-center gap-3 rounded-[9px] bg-white px-3 py-4 text-[12px] font-extrabold text-[#006B1D] " + (busy || disabled || remaining < 1 ? "cursor-not-allowed opacity-60" : "cursor-pointer hover:bg-[#DDF1E6]")}>
        <Film className="h-5 w-5" aria-hidden="true" />
        {stage === "preparing" ? "Preparing video…" : stage === "uploading" ? "Uploading video " + percent + "%" : paused ? "Paused. Choose the same video to continue" : "Add a video (optional)"}
        <input type="file" accept="video/mp4,video/webm,video/quicktime,.mp4,.m4v,.mov,.webm" className="sr-only" onChange={onChange} disabled={busy || disabled || remaining < 1} />
      </label>
      {stage === "uploading" && (
        <div className="mt-3">
          <div className="h-2 overflow-hidden rounded-full bg-[#D5E5DC]" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}><div className="h-full bg-[#006B1D] transition-[width]" style={{ width: percent + "%" }} /></div>
          <p className="mt-2 text-[10px] font-bold leading-5 text-[#04180C]">Keep this page open until it reaches 100%. Your screen stays on while uploading.</p>
          {line && <p role="status" className="mt-1 text-[10px] leading-5 text-[#8A5A00]">{line}</p>}
          <button type="button" onClick={() => abort.current?.abort()} className="mt-2 text-[10px] font-extrabold text-[#A10D10]">Pause upload</button>
        </div>
      )}
      <p className="mt-3 text-[10px] leading-5 text-[#7A857D]">{VIDEO_LIMITS_TEXT} · Videos are checked by ENES before they show. If an upload is interrupted, choose the same video again and it continues where it stopped.</p>
      {paused && stage === "idle" && <p role="status" className="mt-2 text-[10px] leading-5 text-[#8A5A00]">Upload paused. Choose the same video again to continue where it stopped.</p>}
      {notice && <p role="status" className="mt-2 text-[10px] leading-5 text-[#8A5A00]">{notice}</p>}
    </div>
  );
}
