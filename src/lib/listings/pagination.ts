// Pure pagination helpers (no React) so they can be unit-tested.
export type Params = Record<string, string | string[] | undefined>;

/** Link to a results page, keeping every active filter and sort. Page 1 has no ?page= (clean URL). */
export function pageHref(basePath: string, params: Params, page: number, hash?: string) {
  const query = new URLSearchParams();
  for (const [key, raw] of Object.entries(params)) {
    if (key === "page") continue;
    const value = Array.isArray(raw) ? raw[0] : raw;
    if (typeof value === "string" && value !== "") query.set(key, value);
  }
  if (page > 1) query.set("page", String(page));
  const text = query.toString();
  return (text ? `${basePath}?${text}` : basePath) + (hash ? `#${hash}` : "");
}

/** 1 … 4 5 [6] 7 8 … 20 */
export function pageWindow(page: number, pageCount: number): (number | "gap")[] {
  const wanted = new Set([1, pageCount, page - 1, page, page + 1]);
  const pages = [...wanted].filter((n) => n >= 1 && n <= pageCount).sort((a, b) => a - b);
  const out: (number | "gap")[] = [];
  pages.forEach((n, i) => {
    if (i > 0 && n - pages[i - 1] > 1) out.push("gap");
    out.push(n);
  });
  return out;
}
