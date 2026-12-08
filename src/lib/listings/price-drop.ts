// Price-drop helpers. Dependency-free so they can run on the server, in forms and in tests.
export const MAX_ORIGINAL_PRICE = 2_000_000_000;

export type PriceDrop = { originalPrice: number; percent: number; text: string; formatted: string };

/** Returns drop details only when original > price > 0; otherwise null (no badge, no strike-through). */
export function priceDrop(price: number | null | undefined, original: number | null | undefined): PriceDrop | null {
  if (typeof price !== "number" || typeof original !== "number") return null;
  if (!Number.isFinite(price) || !Number.isFinite(original)) return null;
  if (!(price > 0) || !(original > price)) return null;
  const percent = Math.max(1, Math.round(((original - price) / original) * 100));
  const formatted = "₦" + new Intl.NumberFormat("en-NG", { maximumFractionDigits: 0 }).format(original);
  return { originalPrice: original, percent, text: `-${percent}%`, formatted };
}

export type OriginalPriceResult = { ok: true; value: number | null } | { ok: false; error: string };

/** Blank means "no price drop". Otherwise a whole-naira amount greater than the current price. */
export function parseOriginalPrice(raw: unknown, price: number): OriginalPriceResult {
  if (raw === undefined || raw === null) return { ok: true, value: null };
  if (typeof raw === "string" && !raw.trim()) return { ok: true, value: null };
  const n = typeof raw === "string" ? Number(raw.trim()) : raw;
  if (typeof n !== "number" || !Number.isInteger(n) || n < 1 || n > MAX_ORIGINAL_PRICE) {
    return { ok: false, error: "Enter the original price as a whole naira amount, or leave it blank." };
  }
  if (n <= price) return { ok: false, error: "The original price must be higher than the current price." };
  return { ok: true, value: n };
}
