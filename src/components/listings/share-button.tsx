"use client";

import { useState } from "react";
import { Share2, Check } from "lucide-react";

/** Shares a link to the listing detail page (never the media files). */
export function ShareButton({ listingId, title, compact = false, className = "" }: { listingId: string; title?: string; compact?: boolean; className?: string }) {
  const [copied, setCopied] = useState(false);

  async function share() {
    const url = new URL("/listing/" + encodeURIComponent(listingId), window.location.origin).toString();
    try {
      if (typeof navigator.share === "function") {
        await navigator.share({ title: title || "ENES listing", url });
        return;
      }
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === "AbortError") return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt("Copy this link", url);
    }
  }

  return (
    <button type="button" onClick={share} aria-label={copied ? "Link copied" : "Share this listing"} className={(compact ? "h-8 w-8 justify-center rounded-full border border-[#D5E5DC] text-[#006B1D] hover:bg-[#DDF1E6] " : "gap-2 rounded-full border border-[#D5E5DC] px-4 py-2 text-[12px] font-bold text-[#006B1D] hover:bg-[#DDF1E6] ") + "inline-flex items-center " + className}>
      {copied ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <Share2 className="h-3.5 w-3.5" aria-hidden="true" />}
      {compact ? null : <span>{copied ? "Link copied" : "Share"}</span>}
    </button>
  );
}
