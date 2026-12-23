import { Header } from "@/components/layout/header";
import { Footer } from "@/components/layout/footer";
import { prisma } from "@/lib/db";
import { notFound } from "next/navigation";
import Link from "next/link";
import { MapPin, Calendar, Image as ImageIcon, ArrowLeft, BedDouble, Bath, CarFront, Ruler, Package, Tag } from "lucide-react";
import { ListingGallery } from "@/components/listings/listing-gallery";
import { ViewTracker } from "@/components/analytics/tracker";
import { ChatWidget } from "@/components/chat/chat-widget";
import { LocationMap } from "@/components/maps/location-map";
import { ReportWidget } from "@/components/shared/report-widget";
import { SaveListingButton } from "@/components/listings/save-listing-button";
import { ShareButton } from "@/components/listings/share-button";
import { priceDrop } from "@/lib/listings/price-drop";
import { formatNaira } from "@/lib/listings/browse";
import { preconnect } from "react-dom";
import { isVideoMime, videoPosterUrl } from "@/lib/media/video-shared";

export const dynamic = "force-dynamic";
export default async function ListingDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const publicBucket = process.env.R2_PUBLIC_BUCKET_NAME?.trim();
  const listing = await prisma.listing.findFirst({ where: { OR: [{ id }, { slug: id }], status: "PUBLISHED" }, include: { media: { where: { status: "APPROVED", deletedAt: null, publicUrl: { not: null }, ...(publicBucket ? { bucketName: publicBucket } : {}) }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], select: { id: true, publicUrl: true, altText: true, mimeType: true, width: true, height: true } } } });
  if (!listing) notFound();
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || "";
  const specs = listing.category === "Property"
    ? [{ label: "Purpose", value: listing.intent?.replaceAll("_", " ").toLowerCase() }, { label: "Property type", value: listing.propertyType }, { label: "Bedrooms", value: listing.bedrooms?.toString() }, { label: "Bathrooms", value: listing.bathrooms?.toString() }, { label: "Land size", value: listing.landSize }, { label: "Furnishing", value: listing.furnishing }]
    : listing.category === "Cars"
      ? [{ label: "Make", value: listing.make }, { label: "Model", value: listing.model }, { label: "Year", value: listing.vehicleYear?.toString() }, { label: "Mileage", value: listing.mileage !== null ? `${listing.mileage.toLocaleString("en-NG")} km` : null }, { label: "Transmission", value: listing.transmission }, { label: "Fuel", value: listing.fuelType }, { label: "Condition", value: listing.condition }]
      : [{ label: "Brand", value: listing.itemBrand }, { label: "Condition", value: listing.condition }, { label: "Dimensions", value: listing.itemDimensions }, { label: "Quantity", value: listing.quantity?.toString() }, { label: "Delivery", value: listing.deliveryAvailable ? "Available" : null }];
  const facts = specs.filter((spec) => spec.value);
  // Photos first, then videos. Videos carry a poster frame and load only when played.
  const playable = listing.media.filter((media) => media.publicUrl);
  const galleryItems = [...playable.filter((media) => !isVideoMime(media.mimeType)), ...playable.filter((media) => isVideoMime(media.mimeType))].map((media) => ({
    id: media.id,
    url: media.publicUrl as string,
    alt: media.altText || listing.title,
    kind: isVideoMime(media.mimeType) ? ("video" as const) : ("image" as const),
    posterUrl: isVideoMime(media.mimeType) ? videoPosterUrl(media.publicUrl) : null,
    mimeType: media.mimeType,
    width: media.width,
    height: media.height,
  }));
  const firstVideo = galleryItems.find((item) => item.kind === "video");
  if (firstVideo) { try { preconnect(new URL(firstVideo.url).origin); } catch { /* invalid URL: skip the hint */ } }

  return <div className="flex min-h-screen flex-col bg-[#F2F5F0]"><ViewTracker listingId={listing.id}/><Header/><main className="enes-container flex-1 py-6 sm:py-9"><Link href={listing.category === "Property"?"/property":listing.category === "Cars"?"/cars":listing.category === "Home & Living"?"/home-living":"/marketplace"} className="mb-5 inline-flex items-center gap-2 text-[12px] font-extrabold text-[#1F7748]"><ArrowLeft className="h-3.5 w-3.5"/> Back to {listing.category}</Link><div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_350px]"><div className="min-w-0">
    <ListingGallery title={listing.title} images={galleryItems} />
    <article className="mt-5 rounded-[16px] border border-[#D8E4D9] bg-[#FFFFFF] p-5 sm:p-7"><div className="flex flex-wrap items-start justify-between gap-4"><div className="max-w-2xl"><div className="flex flex-wrap items-center gap-2"><span className="rounded-full bg-[#E4EDE3] px-3 py-1 text-[11px] font-extrabold uppercase tracking-[.1em] text-[#1F7748]">{listing.category}</span>{listing.subCategory&&<span className="rounded-full bg-[#F2F5F0] px-3 py-1 text-[11px] font-bold text-[#5E7064]">{listing.subCategory}</span>}{listing.isFeatured&&<span className="rounded-full bg-[#FBE9E9] px-3 py-1 text-[11px] font-extrabold text-[#8A5A22]">Featured</span>}</div><h1 className="mt-4 text-[27px] font-extrabold leading-[1.08] tracking-[-.045em] text-[#0B2117] sm:text-[35px]">{listing.title}</h1><p className="mt-3 flex items-center gap-2 text-[13px] font-semibold text-[#67736B]"><MapPin className="h-4 w-4 shrink-0 text-[#A10D10]"/>{listing.area?`${listing.area}, `:""}{listing.city}, {listing.state}</p></div><p className="text-[22px] font-extrabold tracking-[-.04em] text-[#1F7748] sm:text-[27px]">{formatNaira(listing.price,listing.pricePeriod)}</p>{priceDrop(listing.price, listing.originalPrice) && <p className="mt-1 flex items-center gap-2"><s className="text-[14px] font-semibold text-[#5E7064]">{priceDrop(listing.price, listing.originalPrice)!.formatted}</s><span className="rounded-full bg-[#A10D10] px-2 py-0.5 text-[12px] font-extrabold text-white">{priceDrop(listing.price, listing.originalPrice)!.text}</span></p>}</div>
    {facts.length>0&&<div className="mt-7 grid grid-cols-2 gap-2 border-y border-[#D8E4D9] py-5 sm:grid-cols-3">{facts.map((fact)=>{const Icon=fact.label==="Bedrooms"?BedDouble:fact.label==="Bathrooms"?Bath:fact.label==="Mileage"?CarFront:fact.label==="Land size"?Ruler:fact.label==="Quantity"?Package:Tag;return <div key={fact.label} className="rounded-[10px] bg-[#F2F5F0] p-3"><Icon className="h-4 w-4 text-[#1F7748]"/><p className="mt-2 text-[11px] font-bold uppercase tracking-[.08em] text-[#7B867E]">{fact.label}</p><p className="mt-1 text-[12px] font-extrabold capitalize text-[#12301F]">{fact.value}</p></div>})}</div>}
    <div className="mt-6"><h2 className="text-[14px] font-extrabold text-[#0B2117]">Description</h2><p className="mt-3 whitespace-pre-wrap text-[13px] leading-7 text-[#5F6B64]">{listing.description}</p></div>
    {listing.latitude!==null&&listing.longitude!==null&&<div className="mt-7 border-t border-[#D8E4D9] pt-6"><h2 className="mb-3 text-[13px] font-extrabold text-[#0B2117]">Approximate area</h2><LocationMap lat={listing.latitude} lng={listing.longitude}/><p className="mt-2 text-[11px] text-[#5E7064]">The map shows an approximate location, not a private street address.</p></div>}
    <div className="mt-7 flex items-center gap-2 border-t border-[#D8E4D9] pt-5 text-[12px] text-[#5E7064]"><Calendar className="h-3.5 w-3.5"/> Published {listing.publishedAt?.toLocaleDateString("en-NG",{day:"numeric",month:"long",year:"numeric"})||listing.createdAt.toLocaleDateString("en-NG")}</div></article>
  </div><aside className="h-fit rounded-[16px] border border-[#D8E4D9] bg-[#FFFFFF] p-5 sm:p-6 lg:sticky lg:top-[125px]"><p className="text-[11px] font-extrabold uppercase tracking-[.14em] text-[#1F7748]">ENES inquiries</p><h2 className="mt-2 text-[19px] font-extrabold tracking-[-.035em] text-[#0B2117]">Ask about this listing.</h2><p className="mt-2 text-[12px] leading-5 text-[#5E7064]">ENES handles every inquiry for this listing. Send a message and our team will review it and reply to you here.</p><div className="mt-3 flex flex-wrap items-center gap-2"><SaveListingButton listingId={listing.id}/><ShareButton listingId={listing.id} title={listing.title} /></div><ChatWidget listingId={listing.id}/><div className="mt-5 border-t border-[#D8E4D9] pt-4"><ReportWidget listingId={listing.id}/></div><div className="mt-4 rounded-[10px] bg-[#F2F5F0] p-3"><p className="text-[11px] leading-5 text-[#6F7A72]">Never send money before you have independently checked the property, vehicle or item and confirmed the seller's details.</p></div></aside></div></main><Footer/></div>;
}
