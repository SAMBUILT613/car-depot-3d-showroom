import Link from "next/link";
import { ArrowRight, BadgeCheck, Building2, Compass, KeyRound, MapPin, Search, ShieldCheck, Sparkles } from "lucide-react";
import { Header } from "@/components/layout/header";
import { Footer } from "@/components/layout/footer";
import { ListingCard } from "@/components/listings/listing-card";
import { Pagination } from "@/components/listings/pagination";
import { prisma } from "@/lib/db";
import { formatNaira } from "@/lib/listings/browse";
import { getPublishedSiteContent } from "@/lib/site-content";

export const dynamic = "force-dynamic";
const PAGE_SIZE = 8;

function cardData(item: any, reviewLabel: string, featuredLabel: string, photoMissingLabel: string) {
  return {
    id: item.id,
    title: item.title,
    price: formatNaira(item.price, item.pricePeriod),
    priceValue: item.price,
    originalPriceValue: item.originalPrice,
    location: [item.city, item.state].filter(Boolean).join(", "),
    category: item.category,
    subCategory: item.subCategory,
    intent: item.intent,
    condition: item.condition,
    propertyType: item.propertyType,
    bedrooms: item.bedrooms,
    bathrooms: item.bathrooms,
    parkingSpaces: item.parkingSpaces,
    make: item.make,
    model: item.model,
    vehicleYear: item.vehicleYear,
    imageUrl: item.media[0]?.publicUrl,
    imageAlt: item.media[0]?.altText,
    photoCount: item._count.media,
    isFeatured: item.isFeatured,
    reviewLabel,
    featuredLabel,
    photoMissingLabel,
  };
}

export default async function HomePage({ searchParams }: { searchParams?: Promise<Record<string, string | string[] | undefined>> }) {
  const query = (await searchParams) ?? {};
  const content = await getPublishedSiteContent();
  const home = content.homepage;
  const mediaWhere = { status: "APPROVED", deletedAt: null, publicUrl: { not: null }, mimeType: { startsWith: "image/" } };
  const rawPage = Number.parseInt(String(Array.isArray(query.page) ? query.page[0] : query.page ?? "1"), 10);
  const page = Number.isSafeInteger(rawPage) && rawPage > 0 ? rawPage : 1;
  const propertyWhere = { status: "PUBLISHED" as const, category: "Property" };
  const [propertyCount, featuredListings, latestListings] = await Promise.all([
    prisma.listing.count({ where: propertyWhere }),
    prisma.listing.findMany({ where: { ...propertyWhere, isFeatured: true }, orderBy: { publishedAt: "desc" }, take: 4, include: { media: { where: mediaWhere, orderBy: { sortOrder: "asc" }, take: 1, select: { publicUrl: true, altText: true } }, _count: { select: { media: { where: mediaWhere } } } } }),
    prisma.listing.findMany({ where: propertyWhere, orderBy: [{ publishedAt: "desc" }, { id: "asc" }], skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE, include: { media: { where: mediaWhere, orderBy: { sortOrder: "asc" }, take: 1, select: { publicUrl: true, altText: true } }, _count: { select: { media: { where: mediaWhere } } } } }),
  ]);
  const reviewLabel = "ENES reviewed";
  const featuredLabel = "Selected home";
  const photoMissingLabel = "Photo coming soon";
  const pageCount = Math.max(1, Math.ceil(propertyCount / PAGE_SIZE));

  return (
    <div className="enes-redesign min-h-screen bg-[#F2F5F0] text-[#10251A]">
      <Header />
      <main>
        <section className="relative overflow-hidden bg-[#0B2117] text-white">
          {home.heroImageUrl && <img src={home.heroImageUrl} alt="" aria-hidden="true" className="absolute inset-0 h-full w-full object-cover opacity-25" />}
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_78%_12%,rgba(83,151,103,.34),transparent_34%),linear-gradient(115deg,#0B2117_0%,#0B2117DD_48%,#0B211780_100%)]" />
          <div className="enes-container relative grid gap-12 py-16 sm:py-24 lg:grid-cols-[1.05fr_.95fr] lg:items-end lg:gap-20">
            <div className="max-w-2xl">
              <div className="mb-6 flex items-center gap-2 text-[10px] font-black uppercase tracking-[.2em] text-[#B8D7BA]"><Sparkles className="h-3.5 w-3.5" /> Property, with more certainty</div>
              <h1 className="max-w-[720px] text-[clamp(42px,6vw,78px)] font-black leading-[.96] tracking-[-.065em]">Find a place that feels <span className="text-[#B8D7BA]">right.</span></h1>
              <p className="mt-6 max-w-xl text-[15px] leading-7 text-white/70 sm:text-[17px]">ENES helps you discover property across Nigeria with clearer information, human support, and a better way to decide what comes next.</p>
              <div className="mt-8 flex flex-wrap gap-3"><Link href="/search?category=Property" className="enes-button bg-[#C9975A] text-[#10251A] hover:bg-[#D9B47D]">Explore property <ArrowRight className="h-4 w-4" /></Link><Link href="/property-request/new" className="inline-flex min-h-12 items-center gap-2 rounded-[10px] border border-white/25 px-5 text-[13px] font-extrabold text-white hover:bg-white/10">Tell us what you need</Link></div>
              <div className="mt-10 flex flex-wrap gap-x-6 gap-y-3 text-[11px] font-bold text-white/65"><span className="inline-flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-[#B8D7BA]" /> Review-led listings</span><span className="inline-flex items-center gap-2"><MapPin className="h-4 w-4 text-[#B8D7BA]" /> Nigeria-wide discovery</span></div>
            </div>
            <div className="rounded-[20px] border border-white/15 bg-white/[.1] p-5 shadow-2xl backdrop-blur-md sm:p-7">
              <p className="text-[10px] font-black uppercase tracking-[.18em] text-[#B8D7BA]">Start with your intent</p>
              <h2 className="mt-2 text-[25px] font-black tracking-[-.04em]">What are you looking for?</h2>
              <div className="mt-5 grid grid-cols-2 gap-2"><Link href="/search?category=Property&intent=FOR_RENT" className="rounded-[12px] border border-white/15 bg-white/[.08] p-4 text-[12px] font-extrabold hover:bg-white/[.16]">A home to rent <ArrowRight className="mt-3 h-4 w-4 text-[#B8D7BA]" /></Link><Link href="/search?category=Property&intent=FOR_SALE" className="rounded-[12px] border border-white/15 bg-white/[.08] p-4 text-[12px] font-extrabold hover:bg-white/[.16]">A home to buy <ArrowRight className="mt-3 h-4 w-4 text-[#B8D7BA]" /></Link><Link href="/search?category=Property&intent=LAND_FOR_SALE" className="rounded-[12px] border border-white/15 bg-white/[.08] p-4 text-[12px] font-extrabold hover:bg-white/[.16]">Land or investment <ArrowRight className="mt-3 h-4 w-4 text-[#B8D7BA]" /></Link><Link href="/search?category=Property&intent=SHORT_LET" className="rounded-[12px] border border-white/15 bg-white/[.08] p-4 text-[12px] font-extrabold hover:bg-white/[.16]">A short let <ArrowRight className="mt-3 h-4 w-4 text-[#B8D7BA]" /></Link></div>
              <form action="/search" method="GET" className="mt-5 flex gap-2 rounded-[11px] bg-white p-2"><input type="hidden" name="category" value="Property" /><Search className="ml-2 mt-3 h-4 w-4 shrink-0 text-[#557060]" /><input name="q" placeholder="Search area, city or property type" className="min-w-0 flex-1 bg-transparent px-1 text-[12px] text-[#10251A] outline-none" /><button className="rounded-[8px] bg-[#0B2117] px-4 text-[11px] font-black text-white">Search</button></form>
            </div>
          </div>
        </section>

        <section className="border-b border-[#DCE5DB] bg-white"><div className="enes-container grid divide-y divide-[#DCE5DB] sm:grid-cols-3 sm:divide-x sm:divide-y-0"><div className="flex gap-3 py-5 sm:px-6 sm:first:pl-0"><BadgeCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#2F8B59]" /><div><p className="text-[12px] font-black">Know what you are seeing</p><p className="mt-1 text-[11px] leading-5 text-[#66756A]">Clearer listing details and visible review signals.</p></div></div><div className="flex gap-3 py-5 sm:px-6"><Compass className="mt-0.5 h-5 w-5 shrink-0 text-[#2F8B59]" /><div><p className="text-[12px] font-black">Search with local context</p><p className="mt-1 text-[11px] leading-5 text-[#66756A]">Move from city to neighbourhood with less friction.</p></div></div><div className="flex gap-3 py-5 sm:px-6 sm:last:pr-0"><KeyRound className="mt-0.5 h-5 w-5 shrink-0 text-[#2F8B59]" /><div><p className="text-[12px] font-black">Move with support</p><p className="mt-1 text-[11px] leading-5 text-[#66756A]">Ask questions and keep your next step in one place.</p></div></div></div></section>

        {featuredListings.length > 0 && <section className="enes-container py-14 sm:py-20"><div className="mb-7 flex items-end justify-between gap-5"><div><p className="enes-kicker">A considered start</p><h2 className="enes-section-title mt-2">Homes worth a closer look</h2><p className="mt-2 max-w-lg text-[12px] leading-6 text-[#66756A]">A small selection of property listings with the information you need to decide whether to take the next step.</p></div><Link href="/search?category=Property" className="hidden items-center gap-1 text-[11px] font-black text-[#1F7748] sm:flex">View all property <ArrowRight className="h-3.5 w-3.5" /></Link></div><div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">{featuredListings.map((item) => <ListingCard key={item.id} {...cardData(item, reviewLabel, featuredLabel, photoMissingLabel)} />)}</div></section>}

        <section className="bg-[#E4EDE3] py-14 sm:py-20"><div className="enes-container grid gap-10 lg:grid-cols-[.75fr_1.25fr] lg:items-center"><div><p className="enes-kicker">Find your fit</p><h2 className="enes-section-title mt-2">Property search should feel personal.</h2><p className="mt-4 max-w-md text-[12px] leading-6 text-[#5F7063]">Start from the decision you are trying to make—not from an endless wall of listings.</p></div><div className="grid grid-cols-2 gap-3 sm:grid-cols-4"><Link href="/search?category=Property&intent=FOR_RENT" className="group rounded-[14px] bg-white p-5 transition hover:-translate-y-1"><Building2 className="h-5 w-5 text-[#2F8B59]" /><p className="mt-12 text-[12px] font-black">Rent a home</p><ArrowRight className="mt-3 h-4 w-4 text-[#8AA191] transition group-hover:translate-x-1" /></Link><Link href="/search?category=Property&intent=FOR_SALE" className="group rounded-[14px] bg-white p-5 transition hover:-translate-y-1"><KeyRound className="h-5 w-5 text-[#2F8B59]" /><p className="mt-12 text-[12px] font-black">Buy a home</p><ArrowRight className="mt-3 h-4 w-4 text-[#8AA191] transition group-hover:translate-x-1" /></Link><Link href="/search?category=Property&intent=LAND_FOR_SALE" className="group rounded-[14px] bg-white p-5 transition hover:-translate-y-1"><Compass className="h-5 w-5 text-[#2F8B59]" /><p className="mt-12 text-[12px] font-black">Find land</p><ArrowRight className="mt-3 h-4 w-4 text-[#8AA191] transition group-hover:translate-x-1" /></Link><Link href="/property-request/new" className="group rounded-[14px] bg-[#0B2117] p-5 text-white transition hover:-translate-y-1"><Sparkles className="h-5 w-5 text-[#B8D7BA]" /><p className="mt-12 text-[12px] font-black">Request a place</p><ArrowRight className="mt-3 h-4 w-4 text-[#B8D7BA] transition group-hover:translate-x-1" /></Link></div></div></section>

        <section className="enes-container py-14 sm:py-20"><div className="mb-7 flex items-end justify-between gap-5"><div><p className="enes-kicker">Fresh on ENES</p><h2 className="enes-section-title mt-2">New property listings</h2></div><Link href="/search?category=Property" className="text-[11px] font-black text-[#1F7748]">Browse property <ArrowRight className="ml-1 inline h-3.5 w-3.5" /></Link></div>{latestListings.length ? <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">{latestListings.map((item) => <ListingCard key={item.id} {...cardData(item, reviewLabel, featuredLabel, photoMissingLabel)} />)}</div> : <div className="rounded-[16px] border border-dashed border-[#C6D6C8] bg-white px-6 py-14 text-center"><h3 className="text-[18px] font-black">Your next place could start here.</h3><p className="mx-auto mt-2 max-w-md text-[12px] leading-6 text-[#66756A]">There are no published property listings yet. Tell us what you are looking for and ENES can help you start.</p><Link href="/property-request/new" className="enes-button mt-5">Make a property request <ArrowRight className="h-4 w-4" /></Link></div>}<Pagination basePath="/" params={query} page={page} pageCount={pageCount} hash="latest" /></section>

        <section className="bg-[#0B2117] py-14 text-white sm:py-20"><div className="enes-container grid gap-8 lg:grid-cols-[1fr_auto] lg:items-center"><div><p className="text-[10px] font-black uppercase tracking-[.2em] text-[#B8D7BA]">A better next step</p><h2 className="mt-3 max-w-2xl text-[30px] font-black leading-tight tracking-[-.045em] sm:text-[42px]">Do not know exactly what you need yet?</h2><p className="mt-3 max-w-xl text-[12px] leading-6 text-white/65">Share your budget, preferred area, and what matters to you. We will help turn the search into a clearer shortlist.</p></div><Link href="/property-request/new" className="enes-button w-fit bg-[#C9975A] text-[#10251A] hover:bg-[#D9B47D]">Start a property request <ArrowRight className="h-4 w-4" /></Link></div></section>
      </main>
      <Footer />
    </div>
  );
}
