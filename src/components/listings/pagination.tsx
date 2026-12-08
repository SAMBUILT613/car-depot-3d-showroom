import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { pageHref, pageWindow, type Params } from "@/lib/listings/pagination";

export function Pagination({ basePath, params, page, pageCount, hash }: { basePath: string; params: Params; page: number; pageCount: number; hash?: string }) {
  if (pageCount <= 1) return null;
  const base = "inline-flex h-9 min-w-9 items-center justify-center rounded-full border px-3 text-[12px] font-bold";
  const idle = base + " border-[#D5E5DC] bg-white text-[#006B1D] hover:bg-[#DDF1E6]";
  const off = base + " border-[#E3EAE5] bg-[#F4F7F5] text-[#A5AFA9]";
  return (
    <nav aria-label="Pagination" className="mt-8 flex flex-wrap items-center justify-center gap-1.5">
      {page > 1
        ? <Link href={pageHref(basePath, params, page - 1, hash)} rel="prev" className={idle + " gap-1"}><ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />Previous</Link>
        : <span aria-disabled="true" className={off + " gap-1"}><ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />Previous</span>}
      {pageWindow(page, pageCount).map((item, i) => item === "gap"
        ? <span key={"gap" + i} className="px-1 text-[12px] text-[#78827B]" aria-hidden="true">…</span>
        : item === page
          ? <span key={item} aria-current="page" className={base + " border-[#006B1D] bg-[#006B1D] text-white"}>{item}</span>
          : <Link key={item} href={pageHref(basePath, params, item, hash)} aria-label={"Page " + item} className={idle}>{item}</Link>)}
      {page < pageCount
        ? <Link href={pageHref(basePath, params, page + 1, hash)} rel="next" className={idle + " gap-1"}>Next<ChevronRight className="h-3.5 w-3.5" aria-hidden="true" /></Link>
        : <span aria-disabled="true" className={off + " gap-1"}>Next<ChevronRight className="h-3.5 w-3.5" aria-hidden="true" /></span>}
    </nav>
  );
}
