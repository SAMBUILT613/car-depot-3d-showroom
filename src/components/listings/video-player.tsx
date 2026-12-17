"use client";
import { useEffect, useRef, useState } from "react";
import { AlertCircle, Loader2 } from "lucide-react";

type NetworkInformation = { saveData?: boolean; effectiveType?: string };

function constrainedNetwork(): boolean {
  const connection = (navigator as Navigator & { connection?: NetworkInformation }).connection;
  return Boolean(connection?.saveData) || /(^|-)2g$/.test(connection?.effectiveType ?? "");
}

/**
 * Lightweight, fast-starting video player.
 * - No video bytes are fetched until the visitor presses play (preload="none"),
 *   unless the player is near the viewport on a normal connection, when only metadata is fetched.
 * - The poster JPEG (small) is what loads with the page.
 */
export function VideoPlayer({ src, poster, title, mimeType, width, height, autoPlay = false, className = "", fit = "contain" }: {
  src: string; poster?: string | null; title: string; mimeType?: string;
  width?: number | null; height?: number | null; autoPlay?: boolean; className?: string; fit?: "contain" | "cover";
}) {
  const wrapper = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [preload, setPreload] = useState<"none" | "metadata" | "auto">(autoPlay ? "auto" : "none");
  const [waiting, setWaiting] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (autoPlay || !wrapper.current || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting) && !constrainedNetwork()) {
        setPreload((current) => (current === "none" ? "metadata" : current));
        observer.disconnect();
      }
    }, { rootMargin: "300px" });
    observer.observe(wrapper.current);
    return () => observer.disconnect();
  }, [autoPlay]);

  useEffect(() => {
    if (autoPlay) video.current?.play().catch(() => undefined);
  }, [autoPlay, src]);

  const aspect = width && height ? { aspectRatio: width + " / " + height } : undefined;
  // Without a poster, ask for the first frame so the box is not black (also helps iOS Safari).
  const source = poster ? src : src + "#t=0.1";

  if (failed) {
    return (
      <div className={"flex flex-col items-center justify-center gap-2 bg-[#04180C] p-6 text-center text-white " + className} style={aspect}>
        <AlertCircle className="h-6 w-6" aria-hidden="true" />
        <p className="text-[12px] font-bold">This video could not be played here.</p>
        <a href={src} target="_blank" rel="noopener noreferrer" className="text-[11px] font-extrabold underline">Open the video in a new tab</a>
      </div>
    );
  }

  return (
    <div ref={wrapper} className={"relative bg-black " + className} style={aspect}>
      <video
        ref={video}
        controls
        controlsList="nodownload noremoteplayback"
        onContextMenu={(event: { preventDefault(): void }) => event.preventDefault()}
        playsInline
        preload={preload}
        poster={poster || undefined}
        aria-label={title + " video"}
        onWaiting={() => setWaiting(true)}
        onPlaying={() => setWaiting(false)}
        onCanPlay={() => setWaiting(false)}
        onPause={() => setWaiting(false)}
        onError={() => setFailed(true)}
        className={"h-full w-full " + (fit === "cover" ? "object-cover" : "object-contain")}
      >
        <source src={source} type={mimeType} />
      </video>
      {waiting && <span className="pointer-events-none absolute inset-0 flex items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-white drop-shadow" aria-label="Buffering" /></span>}
    </div>
  );
}
