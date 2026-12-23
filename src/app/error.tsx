"use client";

import Link from "next/link";
import { useEffect } from "react";
import { RotateCw } from "lucide-react";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error("Page error", error.digest ?? error.name);
  }, [error]);

  return (
    <main className="enes-container flex min-h-[70vh] flex-col items-center justify-center py-20 text-center">
      <p className="enes-kicker">Something went wrong</p>
      <h1 className="mt-3 font-display text-[clamp(32px,5vw,52px)] font-semibold leading-[1.06] tracking-[-0.03em] text-charcoal-950">
        We could not load this page.
      </h1>
      <p className="mt-4 max-w-md text-[16px] leading-7 text-muted-600">
        This is usually a weak connection. Please try again. If it keeps happening, our team can help from the support page.
      </p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <button type="button" onClick={reset} className="enes-button"><RotateCw className="h-4 w-4" /> Try again</button>
        <Link href="/" className="enes-button enes-button-outline">Back to home</Link>
        <Link href="/support" className="enes-button enes-button-outline">Get support</Link>
      </div>
    </main>
  );
}
