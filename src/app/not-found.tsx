import Link from "next/link";
import { Compass, Home, Search } from "lucide-react";
import { Header } from "@/components/layout/header";
import { Footer } from "@/components/layout/footer";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col bg-oat-100">
      <Header />
      <main className="enes-container flex flex-1 flex-col items-center justify-center py-20 text-center">
        <span className="enes-rise flex h-16 w-16 items-center justify-center rounded-2xl bg-charcoal-950 text-gold-500 shadow-[0_18px_40px_-18px_rgba(11,33,23,.6)]">
          <Compass className="h-8 w-8" />
        </span>
        <p className="enes-kicker enes-rise enes-rise-1 mt-6">Error 404</p>
        <h1 className="enes-rise enes-rise-2 mt-3 font-display text-[clamp(36px,6vw,62px)] font-semibold leading-[1.04] tracking-[-0.03em] text-charcoal-950">
          This page has moved on.
        </h1>
        <p className="enes-rise enes-rise-3 mt-4 max-w-md text-[16px] leading-7 text-muted-600">
          The listing may have been sold, removed, or the link is incomplete. Let&rsquo;s get you back to something worth a look.
        </p>
        <div className="enes-rise enes-rise-4 mt-8 flex flex-wrap justify-center gap-3">
          <Link href="/" className="enes-button"><Home className="h-4 w-4" /> Back to home</Link>
          <Link href="/search" className="enes-button enes-button-outline"><Search className="h-4 w-4" /> Search listings</Link>
        </div>
      </main>
      <Footer />
    </div>
  );
}
