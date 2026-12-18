"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bookmark, Home, ListPlus, MessageSquare, UserRound } from "lucide-react";
import type { ReactNode } from "react";
import { useEffect, useState } from "react";

const items = [
  { href: "/", labelKey: "homeLabel", fallback: "Home", Icon: Home, kind: "regular" },
  { href: "/saved", labelKey: "savedLabel", fallback: "Saved", Icon: Bookmark, kind: "regular" },
  { href: "/post", labelKey: "listLabel", fallback: "List", Icon: ListPlus, kind: "primary" },
  { href: "/messages", labelKey: "messagesLabel", fallback: "Messages", Icon: MessageSquare, kind: "regular" },
  { href: "/dashboard", labelKey: "profileLabel", fallback: "Profile", Icon: UserRound, kind: "regular" },
] as const;

type MobileLabels = Partial<Record<(typeof items)[number]["labelKey"], string>>;

function useMobileLabels(): MobileLabels {
  const [labels, setLabels] = useState<MobileLabels>({});
  useEffect(() => {
    let active = true;
    fetch("/api/site-content/navigation", { cache: "no-store" })
      .then((response) => response.ok ? response.json() as Promise<{ mobileNav?: MobileLabels }> : null)
      .then((data) => { if (active && data?.mobileNav) setLabels(data.mobileNav); })
      .catch(() => undefined);
    return () => { active = false; };
  }, []);
  return labels;
}

function MobileBottomNav({ labels }: { labels: MobileLabels }) {
  const pathname = usePathname();
  const activePath = (href: string) => href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);

  return (
    <nav aria-label="Primary mobile navigation" className="fixed inset-x-0 bottom-0 z-[80] border-t border-[#D5E5DC] bg-[#FFFFFF]/96 pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_24px_rgba(4,24,12,.07)] backdrop-blur-xl sm:hidden"
      style={{ position: "fixed", left: 0, right: 0, bottom: 0, display: "block", width: "100%", zIndex: 80 }}>
      <div className="enes-mobile-nav-grid mx-auto min-h-[62px] max-w-lg px-1"
        style={{ display: "grid", gridTemplateColumns: "repeat(5, minmax(0, 1fr))", alignItems: "center", width: "100%", minHeight: 62 }}>
        {items.map(({ href, fallback, labelKey, Icon, kind }) => {
          const active = activePath(href);
          const label = labels[labelKey]?.trim() || fallback;
          if (kind === "primary") {
            return (
              <Link key={href} href={href} aria-label={label} aria-current={active ? "page" : undefined} className="flex min-h-[60px] flex-col items-center justify-center gap-1 text-[9px] font-extrabold text-[#04180C]"
                style={{ minWidth: 0, width: "100%" }}>
                <span className="flex h-9 w-10 items-center justify-center rounded-[13px] bg-[#A10D10] text-white shadow-[0_5px_12px_rgba(161,13,16,.22)]"><Icon className="h-[18px] w-[18px]" /></span>
                <span>{label}</span>
              </Link>
            );
          }
          return (
            <Link key={href} href={href} aria-label={label} aria-current={active ? "page" : undefined} className={`flex min-h-[60px] flex-col items-center justify-center gap-1 text-[9px] font-extrabold transition ${active ? "text-[#006B1D]" : "text-[#77827B] hover:text-[#04180C]"}`}
              style={{ minWidth: 0, width: "100%" }}>
              <Icon className={`h-[18px] w-[18px] ${active ? "stroke-[2.5]" : ""}`} />
              <span>{label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

export function SiteChrome({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const labels = useMobileLabels();
  const hideNavigation = pathname.startsWith("/admin") || pathname.startsWith("/sign-in") || pathname.startsWith("/sign-up");
  return (
    <div className={hideNavigation ? "min-h-screen" : "min-h-screen pb-[calc(4.25rem+env(safe-area-inset-bottom))] sm:pb-0"}>
      {children}
      {!hideNavigation && <MobileBottomNav labels={labels} />}
    </div>
  );
}
