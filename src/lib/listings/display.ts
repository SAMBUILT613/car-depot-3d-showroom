const ACRONYMS = new Set([
  "BQ", "AC", "UK", "USA", "FCT", "GRA", "SUV", "CCTV", "DSTV", "NEPA", "VIP", "BMW", "LG", "HP",
  "GLE", "GLK", "CRV", "RAV4", "4X4", "LED", "PVC", "POP", "WC", "PH", "IT",
]);
const SMALL_WORDS = new Set(["a", "an", "and", "at", "by", "for", "in", "of", "on", "or", "the", "to", "with"]);

/** Seller titles typed in ALL CAPS are shown in Title Case. Normal titles are left untouched. */
export function tidyTitle(title: string): string {
  const text = title.trim().replace(/\s+/g, " ");
  const letters = text.replace(/[^A-Za-z]/g, "");
  if (letters.length < 8) return text;
  const upper = letters.replace(/[^A-Z]/g, "").length;
  if (upper / letters.length < 0.7) return text;

  return text
    .toLowerCase()
    .split(" ")
    .map((word, index) => {
      if (ACRONYMS.has(word.toUpperCase())) return word.toUpperCase();
      if (index > 0 && SMALL_WORDS.has(word)) return word;
      return word.replace(/(^|[-/(])([a-z])/g, (_match, edge: string, letter: string) => edge + letter.toUpperCase());
    })
    .join(" ");
}

/** Property and vehicle prices below N1,000 are almost always typing mistakes. */
export function displayPrice(formatted: string, value?: number | null, category?: string | null): string {
  if (value != null && value > 0 && value < 1000 && (category === "Property" || category === "Cars")) return "Price on request";
  return formatted;
}

/** A single clean sentence-length summary for meta descriptions and previews. */
export function excerpt(text: string | null | undefined, max = 155): string {
  const clean = (text || "").replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(" ");
  return (lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).replace(/[,.;:\s]+$/, "") + "…";
}
