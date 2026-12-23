import Link from "next/link";
import { ArrowUpRight, BadgeCheck, BedDouble, Bath, Camera, CarFront, Image as ImageIcon, MapPin } from "lucide-react";
import { SaveListingButton } from "@/components/listings/save-listing-button";
import { ShareButton } from "@/components/listings/share-button";
import { priceDrop } from "@/lib/listings/price-drop";

export type ListingCardProps = {
  id: string; title: string; price: string; priceValue?: number | null; originalPriceValue?: number | null; location: string;
  imageUrl?: string | null; imageAlt?: string | null; photoCount?: number | null; category?: string; subCategory?: string | null;
  intent?: string | null; condition?: string | null; propertyType?: string | null; bedrooms?: number | null; bathrooms?: number | null;
  parkingSpaces?: number | null; make?: string | null; model?: string | null; vehicleYear?: number | null; isFeatured?: boolean;
  showSave?: boolean; initiallySaved?: boolean; reviewLabel?: string; featuredLabel?: string; photoMissingLabel?: string;
};

function intentLabel(intent?: string | null) {
  const labels: Record<string, string> = { FOR_RENT: "For rent", FOR_SALE: "For sale", LAND_FOR_SALE: "Land for sale", COMMERCIAL_FOR_RENT: "Commercial rent", COMMERCIAL_FOR_SALE: "Commercial sale", SHORT_LET: "Short let" };
  return intent ? labels[intent] || intent.replaceAll("_", " ").toLowerCase() : null;
}

export function ListingCard(props: ListingCardProps) {
  const { id, title, price, location, imageUrl, imageAlt, photoCount, category, subCategory, intent, condition, propertyType, bedrooms, bathrooms, parkingSpaces, make, model, vehicleYear, isFeatured, showSave = true, initiallySaved = false, reviewLabel = "ENES reviewed", featuredLabel = "Selected", photoMissingLabel = "Photo coming soon" } = props;
  const detail = category === "Property" ? [bedrooms ? `${bedrooms} bed${bedrooms === 1 ? "" : "s"}` : null, bathrooms ? `${bathrooms} bath${bathrooms === 1 ? "" : "s"}` : null, parkingSpaces ? `${parkingSpaces} parking` : null, !bedrooms && !bathrooms && !parkingSpaces ? propertyType : null].filter(Boolean).join(" · ") : category === "Cars" ? [make, model, vehicleYear].filter(Boolean).join(" · ") : [subCategory, condition].filter(Boolean).join(" · ");
  const tag = intentLabel(intent) || condition || subCategory || category;
  const drop = priceDrop(props.priceValue, props.originalPriceValue);
  const href = `/listing/${encodeURIComponent(id)}`;

  return (
    <article className="group flex min-w-0 flex-col overflow-hidden rounded-[16px] border border-[#D8E4D9] bg-white transition duration-200 hover:-translate-y-1 hover:border-[#9CBEA3] hover:shadow-[0_18px_38px_rgba(11,33,23,.10)]">
      <Link href={href} aria-label={`View ${title}`} className="relative block aspect-[4/3] overflow-hidden bg-[#DCE9DE]">
        {imageUrl ? <img src={imageUrl} alt={imageAlt || title} loading="lazy" className="h-full w-full object-cover transition duration-700 group-hover:scale-[1.045]" /> : <div className="flex h-full flex-col items-center justify-center gap-2 bg-[#E8EEE6] text-[#748477]"><span className="flex h-11 w-11 items-center justify-center rounded-full border border-[#C8D8CA] bg-white/70"><ImageIcon className="h-5 w-5" /></span><span className="text-[11px] font-black uppercase tracking-[.12em]">{photoMissingLabel}</span></div>}
        <span className="absolute left-3 top-3 max-w-[68%] truncate rounded-[6px] bg-[#0B2117E8] px-2.5 py-1.5 text-[11px] font-black uppercase tracking-[.06em] text-white">{tag || "Property"}</span>
        {isFeatured && <span className="absolute right-3 top-3 rounded-[6px] bg-[#C9975A] px-2.5 py-1.5 text-[11px] font-black uppercase tracking-[.06em] text-[#10251A]">{featuredLabel}</span>}
        <span className="absolute bottom-3 left-3 inline-flex items-center gap-1 rounded-[6px] bg-white/95 px-2.5 py-1.5 text-[11px] font-black text-[#1F7748]"><BadgeCheck className="h-3 w-3" /> {reviewLabel}</span>
        {photoCount && photoCount > 1 ? <span className="absolute bottom-3 right-3 inline-flex items-center gap-1 rounded-[6px] bg-[#0B2117D9] px-2 py-1.5 text-[11px] font-bold text-white"><Camera className="h-3 w-3" /> {photoCount}</span> : null}
      </Link>
      <div className="flex min-h-[166px] flex-1 flex-col p-4">
        <Link href={href} className="block min-w-0 rounded-sm focus-visible:outline-offset-4"><p className="text-[18px] font-black leading-tight tracking-[-.035em] text-[#1F7748]">{price}</p>{drop && <p className="mt-1 flex flex-wrap items-center gap-1.5"><s className="text-[12px] font-semibold text-[#89958B]" aria-label={`Was ${drop.formatted}`}>{drop.formatted}</s><span className="rounded-[5px] bg-[#E5F0E5] px-1.5 py-0.5 text-[11px] font-black text-[#1F7748]">{drop.text}</span></p>}<h3 className="mt-2 line-clamp-2 min-h-[38px] text-[13px] font-extrabold leading-[1.45] text-[#10251A]">{title}</h3>{detail && <p className="mt-1 flex min-h-4 items-center gap-1 truncate text-[12px] font-semibold text-[#6B7D70]">{category === "Property" && bedrooms ? <BedDouble className="h-3 w-3 shrink-0" /> : null}{category === "Property" && bathrooms ? <Bath className="h-3 w-3 shrink-0" /> : null}{category === "Cars" ? <CarFront className="h-3 w-3 shrink-0" /> : null}<span className="truncate">{detail}</span></p>}</Link>
        <div className="mt-auto flex min-w-0 items-center justify-between gap-1 pt-4"><span className="flex min-w-0 items-center gap-1 truncate text-[12px] font-semibold text-[#718175]"><MapPin className="h-3 w-3 shrink-0 text-[#C9975A]" />{location || "Nigeria"}</span><div className="flex shrink-0 items-center gap-1.5"><ShareButton listingId={id} title={title} compact />{showSave && <SaveListingButton listingId={id} compact initiallySaved={initiallySaved} />}<Link href={href} aria-label={`Open ${title}`} className="flex h-8 w-8 items-center justify-center rounded-full border border-[#D8E4D9] text-[#1F7748] hover:bg-[#E5F0E5]"><ArrowUpRight className="h-3.5 w-3.5" /></Link></div></div>
      </div>
    </article>
  );
}
