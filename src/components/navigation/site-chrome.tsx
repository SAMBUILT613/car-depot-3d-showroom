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
      .then((response) => (response.ok ? (response.json() as Promise<{ mobileNav?: MobileLabels }>) : null))
      .then((data) => {
        if (active && data?.mobileNav) setLabels(data.mobileNav);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);
  return labels;
}

function MobileBottomNav({ labels }: { labels: MobileLabels }) {
  const pathname = usePathname();
  const activePath = (href: string) => (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`));

  return (
    <nav
      aria-label="Primary mobile navigation"
      className="fixed inset-x-0 bottom-0 z-[80] border-t border-line-200 bg-white/92 pb-[env(safe-area-inset-bottom)] shadow-[0_-12px_32px_-18px_rgba(11,33,23,.35)] backdrop-blur-xl sm:hidden"
    >
      <div className="mx-auto grid min-h-[64px] max-w-lg grid-cols-5 items-center px-1">
        {items.map(({ href, fallback, labelKey, Icon, kind }) => {
          const active = activePath(href);
          const label = labels[labelKey]?.trim() || fallback;
          if (kind === "primary") {
            return (
              <Link
                key={href}
                href={href}
                aria-label={label}
                aria-current={active ? "page" : undefined}
                className="group flex min-h-[64px] min-w-0 flex-col items-center justify-center gap-1 text-[11px] font-extrabold text-charcoal-950"
              >
                <span className="flex h-10 w-12 items-center justify-center rounded-[14px] bg-gold-500 text-[#1A1206] shadow-[0_10px_20px_-8px_rgba(154,107,47,.85)] transition-transform duration-200 group-active:scale-95">
                  <Icon className="h-5 w-5" />
                </span>
                <span>{label}</span>
              </Link>
            );
          }
          return (
            <Link
              key={href}
              href={href}
              aria-label={label}
              aria-current={active ? "page" : undefined}
              className={`relative flex min-h-[64px] min-w-0 flex-col items-center justify-center gap-1 text-[11px] font-extrabold transition-colors ${active ? "text-forest-700" : "text-muted-600"}`}
            >
              <span
                aria-hidden="true"
                className={`absolute top-0 h-[3px] rounded-full bg-forest-700 transition-all duration-300 ${active ? "w-8 opacity-100" : "w-0 opacity-0"}`}
              />
              <Icon className={`h-[21px] w-[21px] transition-transform duration-200 ${active ? "scale-110 stroke-[2.4]" : ""}`} />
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
    <div className={hideNavigation ? "min-h-screen" : "min-h-screen pb-[calc(4.5rem+env(safe-area-inset-bottom))] sm:pb-0"}>
      {children}
      {!hideNavigation && <MobileBottomNav labels={labels} />}
    </div>
  );
}
