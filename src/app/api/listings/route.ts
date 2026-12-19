import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { CONTACT_DETAILS_MESSAGE, findContactDetails } from "@/lib/listings/contact-guard";
import { ensureCurrentUser, isAuthFailure } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { safeConsumeRateLimit } from "@/lib/security/rate-limit";
import { safeRouteError, validNairaAmount, validText } from "@/lib/security/http";
import { parseOriginalPrice } from "@/lib/listings/price-drop";
import { verifyTurnstile } from "@/lib/turnstile";
import { NIGERIAN_STATES } from "@/lib/nigeria";
import { attachPendingMediaToListing } from "@/lib/media/storage";
import { MAX_LISTING_VIDEOS } from "@/lib/media/video-shared";
import { notifyActiveAdministrators } from "@/lib/notifications";

export const dynamic = "force-dynamic";

const ALLOWED_CATEGORIES = new Set(["Property", "Cars", "Home & Living", "Marketplace"]);
const PROPERTY_INTENTS = new Set(["FOR_RENT", "FOR_SALE", "LAND_FOR_SALE", "COMMERCIAL_FOR_RENT", "COMMERCIAL_FOR_SALE", "SHORT_LET"]);
const SORTS = new Set(["newest", "latest", "price_low", "price_high"]);
const CONDITIONS = new Set(["New", "Used", "Refurbished", "Foreign Used", "Nigerian Used"]);
const MAX_LIMIT = 50;
const DEFAULT_LIMIT = 20;

type SortMode = "newest" | "price_low" | "price_high";
type CursorPayload = { sort: SortMode; id: string; value: string };

function optionalText(value: unknown, maximum: number) {
  if (value === undefined || value === null || value === "") return null;
  return typeof value === "string" && value.trim().length <= maximum ? value.trim() : null;
}

function safeInteger(value: unknown, min: number, max: number) {
  if (value === undefined || value === null || value === "") return null;
  const n = Number(value);
  return Number.isSafeInteger(n) && n >= min && n <= max ? n : null;
}

function safeNumber(value: unknown, min: number, max: number) {
  if (value === undefined || value === null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
}

function parseBound(value: string | null, label: string) {
  if (!value) return { value: null as number | null };
  const parsed = safeInteger(value, 0, 2_000_000_000);
  if (parsed === null) throw new RequestError(`${label} must be a whole number between 0 and 2,000,000,000.`, 400);
  return { value: parsed };
}

function parseOptionalPositiveInt(value: string | null, label: string, maximum: number) {
  if (!value) return null;
  const parsed = safeInteger(value, 0, maximum);
  if (parsed === null) throw new RequestError(`${label} must be a whole number between 0 and ${maximum}.`, 400);
  return parsed;
}

function encodeCursor(payload: CursorPayload) {
  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
}

function decodeCursor(raw: string | null, expectedSort: SortMode): CursorPayload | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) as Partial<CursorPayload>;
    if (parsed.sort !== expectedSort || typeof parsed.id !== "string" || typeof parsed.value !== "string" || parsed.id.length > 80 || parsed.value.length > 80) throw new Error("Invalid cursor");
    return { sort: expectedSort, id: parsed.id, value: parsed.value };
  } catch {
    throw new RequestError("The pagination cursor is invalid or expired. Start the search again.", 400);
  }
}

class RequestError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "RequestError";
    this.status = status;
  }
}

function publicListingSelect() {
  return {
    id: true, slug: true, title: true, description: true, price: true, originalPrice: true, pricePeriod: true,
    category: true, subCategory: true, condition: true, intent: true, propertyType: true,
    bedrooms: true, bathrooms: true, landSize: true, furnishing: true, parkingSpaces: true,
    make: true, model: true, vehicleYear: true, mileage: true, transmission: true, fuelType: true,
    itemBrand: true, itemDimensions: true, quantity: true, deliveryAvailable: true,
    state: true, city: true, area: true, isFeatured: true, publishedAt: true, createdAt: true,
    media: {
      where: {
        status: "APPROVED", deletedAt: null, publicUrl: { not: null }, mimeType: { startsWith: "image/" },
        ...(process.env.R2_PUBLIC_BUCKET_NAME ? { bucketName: process.env.R2_PUBLIC_BUCKET_NAME } : {}),
      },
      orderBy: [{ sortOrder: "asc" as const }, { createdAt: "asc" as const }],
      take: 10,
      select: { publicUrl: true, altText: true },
    },
    _count: { select: { media: { where: { status: "APPROVED", deletedAt: null, publicUrl: { not: null }, mimeType: { startsWith: "image/" } } } } },
  } satisfies Prisma.ListingSelect;
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const rawLimit = searchParams.get("limit");
    const limit = rawLimit ? safeInteger(rawLimit, 1, MAX_LIMIT) : DEFAULT_LIMIT;
    if (limit === null) throw new RequestError(`limit must be a whole number between 1 and ${MAX_LIMIT}.`, 400);

    const rawSort = searchParams.get("sort") || "newest";
    if (!SORTS.has(rawSort)) throw new RequestError("sort must be newest, latest, price_low, or price_high.", 400);
    const sort: SortMode = rawSort === "latest" ? "newest" : rawSort as SortMode;

    const category = searchParams.get("category");
    if (category && !ALLOWED_CATEGORIES.has(category)) throw new RequestError("Unsupported listing category.", 400);
    // One intent, or several separated by commas (for example FOR_SALE,LAND_FOR_SALE).
    const intents = (searchParams.get("intent") || "").split(",").map((value) => value.trim()).filter(Boolean);
    if (intents.length > 6 || intents.some((value) => !PROPERTY_INTENTS.has(value))) throw new RequestError("Unsupported property intent.", 400);
    const state = searchParams.get("state");
    if (state && !NIGERIAN_STATES.includes(state)) throw new RequestError("Choose a valid Nigerian state.", 400);
    const condition = searchParams.get("condition");
    if (condition && !CONDITIONS.has(condition)) throw new RequestError("Unsupported listing condition.", 400);

    const q = searchParams.get("q")?.trim() || "";
    if (q.length > 100) throw new RequestError("Search text must be 100 characters or fewer.", 400);
    const minPrice = parseBound(searchParams.get("minPrice"), "minPrice").value;
    const maxPrice = parseBound(searchParams.get("maxPrice"), "maxPrice").value;
    if (minPrice !== null && maxPrice !== null && minPrice > maxPrice) throw new RequestError("minPrice cannot be greater than maxPrice.", 400);
    const bedrooms = parseOptionalPositiveInt(searchParams.get("bedrooms"), "bedrooms", 100);
    const bathrooms = searchParams.get("bathrooms") ? safeNumber(searchParams.get("bathrooms"), 0, 100) : null;
    if (searchParams.get("bathrooms") && bathrooms === null) throw new RequestError("bathrooms must be between 0 and 100.", 400);
    const minYear = parseOptionalPositiveInt(searchParams.get("minYear"), "minYear", new Date().getFullYear() + 1);
    const cursor = decodeCursor(searchParams.get("cursor"), sort);

    const where: Prisma.ListingWhereInput = {
      status: "PUBLISHED",
      publishedAt: { not: null },
      ...(category ? { category } : {}),
      ...(intents.length ? { intent: { in: intents } } : {}),
      ...(state ? { state } : {}),
      ...(condition ? { condition } : {}),
      ...(minPrice !== null || maxPrice !== null ? { price: { ...(minPrice !== null ? { gte: minPrice } : {}), ...(maxPrice !== null ? { lte: maxPrice } : {}) } } : {}),
      ...(bedrooms !== null ? { bedrooms: { gte: bedrooms } } : {}),
      ...(bathrooms !== null ? { bathrooms: { gte: bathrooms } } : {}),
      ...(minYear !== null ? { vehicleYear: { gte: minYear } } : {}),
      ...(searchParams.get("propertyType") ? { propertyType: { contains: searchParams.get("propertyType")!.trim(), mode: "insensitive" } } : {}),
      ...(searchParams.get("make") ? { make: { contains: searchParams.get("make")!.trim(), mode: "insensitive" } } : {}),
      ...(searchParams.get("model") ? { model: { contains: searchParams.get("model")!.trim(), mode: "insensitive" } } : {}),
      ...(searchParams.get("transmission") ? { transmission: { contains: searchParams.get("transmission")!.trim(), mode: "insensitive" } } : {}),
      ...(searchParams.get("subCategory") ? { subCategory: { contains: searchParams.get("subCategory")!.trim(), mode: "insensitive" } } : {}),
      ...(searchParams.get("brand") ? { itemBrand: { contains: searchParams.get("brand")!.trim(), mode: "insensitive" } } : {}),
      ...(q ? { OR: ["title", "description", "city", "state", "area", "propertyType", "subCategory", "make", "model", "itemBrand"].map((field) => ({ [field]: { contains: q, mode: "insensitive" } })) } : {}),
    };

    if (cursor) {
      let cursorWhere: Prisma.ListingWhereInput;

      if (sort === "newest") {
        const cursorDate = new Date(cursor.value);
        if (Number.isNaN(cursorDate.getTime())) throw new RequestError("The pagination cursor is invalid. Start the search again.", 400);
        cursorWhere = {
          OR: [
            { publishedAt: { lt: cursorDate } },
            { publishedAt: cursorDate, id: { lt: cursor.id } },
          ],
        };
      } else {
        const cursorPrice = Number(cursor.value);
        if (!Number.isSafeInteger(cursorPrice)) throw new RequestError("The pagination cursor is invalid. Start the search again.", 400);
        if (sort === "price_low") {
          cursorWhere = {
            OR: [
              { price: { gt: cursorPrice } },
              { price: cursorPrice, id: { gt: cursor.id } },
            ],
          };
        } else {
          cursorWhere = {
            OR: [
              { price: { lt: cursorPrice } },
              { price: cursorPrice, id: { lt: cursor.id } },
            ],
          };
        }
      }

      const existingAnd: Prisma.ListingWhereInput[] = Array.isArray(where.AND)
        ? where.AND
        : where.AND
          ? [where.AND]
          : [];
      where.AND = [...existingAnd, cursorWhere];
    }

    const orderBy: Prisma.ListingOrderByWithRelationInput[] = sort === "newest" ? [{ publishedAt: "desc" }, { id: "desc" }] : sort === "price_low" ? [{ price: "asc" }, { id: "asc" }] : [{ price: "desc" }, { id: "desc" }];
    const rows = await prisma.listing.findMany({ where, orderBy, take: limit + 1, select: publicListingSelect() });
    const hasMore = rows.length > limit;
    const items = rows.slice(0, limit);
    const last = items[items.length - 1];
    const nextCursor = hasMore && last ? encodeCursor({ sort, id: last.id, value: sort === "newest" ? (last.publishedAt as Date).toISOString() : String(last.price) }) : null;

    return NextResponse.json({ ok: true, items, pageInfo: { limit, hasMore, nextCursor, sort } }, { headers: { "Cache-Control": "public, max-age=15, stale-while-revalidate=60" } });
  } catch (error) {
    if (error instanceof RequestError) return NextResponse.json({ ok: false, error: error.message }, { status: error.status });
    return safeRouteError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await ensureCurrentUser();
    const limit = await safeConsumeRateLimit({ request, route: "listing-submit", actorId: user.clerkId, limit: 8, windowMs: 60 * 60 * 1000 });
    if (!limit.allowed) return NextResponse.json({ ok: false, error: "Too many submissions, or the service is briefly busy. Wait 2 minutes, then press Submit again. Your details are still on this page." }, { status: 429 });
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ ok: false, error: "Invalid listing details." }, { status: 400 });
    const ip = request.headers.get("cf-connecting-ip") || undefined;
    if (!(await verifyTurnstile(typeof body.turnstileToken === "string" ? body.turnstileToken : "", ip))) return NextResponse.json({ ok: false, error: "Please complete the security check and try again." }, { status: 403 });
    if (!validText(body.title, 120) || !validText(body.description, 12000) || String(body.description).trim().length < 30) return NextResponse.json({ ok: false, error: "Provide a clear title and description of at least 30 characters." }, { status: 400 });
    if (findContactDetails(body.title, body.description)) return NextResponse.json({ ok: false, error: CONTACT_DETAILS_MESSAGE }, { status: 400 });
    const price = typeof body.price === "string" && body.price.trim() ? Number(body.price) : body.price;
    if (!validNairaAmount(price)) return NextResponse.json({ ok: false, error: "Enter a valid price in naira." }, { status: 400 });
    const original = parseOriginalPrice(body.originalPrice, price as number);
    if (!original.ok) return NextResponse.json({ ok: false, error: original.error }, { status: 400 });
    if (typeof body.category !== "string" || !ALLOWED_CATEGORIES.has(body.category)) return NextResponse.json({ ok: false, error: "Choose a supported listing category." }, { status: 400 });
    if (!validText(body.state, 80) || !NIGERIAN_STATES.includes(body.state.trim()) || !validText(body.city, 100)) return NextResponse.json({ ok: false, error: "Choose a valid Nigerian state and enter a city or town." }, { status: 400 });
    if (body.category === "Property" && (!PROPERTY_INTENTS.has(body.intent) || !validText(body.propertyType, 80))) return NextResponse.json({ ok: false, error: "Choose the property purpose and property type." }, { status: 400 });
    if (body.category === "Cars" && (!validText(body.make, 80) || !validText(body.model, 80) || !["New", "Foreign Used", "Nigerian Used"].includes(body.condition))) return NextResponse.json({ ok: false, error: "Vehicle make, model and condition are required." }, { status: 400 });
    if (["Home & Living", "Marketplace"].includes(body.category) && !["New", "Used", "Refurbished"].includes(body.condition)) return NextResponse.json({ ok: false, error: "Choose the item condition." }, { status: 400 });
    if (body.category === "Marketplace" && !validText(body.subCategory, 100)) return NextResponse.json({ ok: false, error: "Choose or describe the type of item." }, { status: 400 });
    const rawPhone = typeof body.sellerPhone === "string" && body.sellerPhone.trim() ? body.sellerPhone : user.phone || "";
    const digits = rawPhone.replace(/\D/g, "");
    const publicPhone = /^0[789][01]\d{8}$/.test(digits) ? `234${digits.slice(1)}` : /^234[789][01]\d{8}$/.test(digits) ? digits : digits.length >= 10 && digits.length <= 15 && !digits.startsWith("0") ? digits : null;
    if (!publicPhone) return NextResponse.json({ ok: false, error: "Enter a valid public contact number, including a Nigerian mobile number or international country code." }, { status: 400 });
    const mediaIds = Array.isArray(body.mediaIds) ? body.mediaIds.filter((value: unknown): value is string => typeof value === "string" && value.length <= 80) : [];
    if (mediaIds.length > 10 || new Set(mediaIds).size !== mediaIds.length) return NextResponse.json({ ok: false, error: "Upload no more than 10 distinct photos and videos." }, { status: 400 });
    if (mediaIds.length) {
      const videoCount = await prisma.listingMedia.count({ where: { id: { in: mediaIds }, uploaderUserId: user.id, mimeType: { startsWith: "video/" } } });
      if (videoCount > MAX_LISTING_VIDEOS) return NextResponse.json({ ok: false, error: `Add no more than ${MAX_LISTING_VIDEOS} videos to one listing.` }, { status: 400 });
    }
    const listing = await prisma.$transaction(async (tx) => {
      const created = await tx.listing.create({ data: {
        title: body.title.trim(), description: body.description.trim(), price, originalPrice: original.value, pricePeriod: optionalText(body.pricePeriod, 40), category: body.category,
        subCategory: optionalText(body.subCategory, 100), condition: optionalText(body.condition, 60), intent: optionalText(body.intent, 40), propertyType: optionalText(body.propertyType, 80), bedrooms: safeInteger(body.bedrooms, 0, 100), bathrooms: safeNumber(body.bathrooms, 0, 100), landSize: optionalText(body.landSize, 80), furnishing: optionalText(body.furnishing, 40), parkingSpaces: safeInteger(body.parkingSpaces, 0, 1000), make: optionalText(body.make, 80), model: optionalText(body.model, 80), vehicleYear: safeInteger(body.vehicleYear, 1900, new Date().getFullYear() + 1), mileage: safeInteger(body.mileage, 0, 2_000_000_000), transmission: optionalText(body.transmission, 40), fuelType: optionalText(body.fuelType, 40), itemBrand: optionalText(body.itemBrand, 80), itemDimensions: optionalText(body.itemDimensions, 80), quantity: safeInteger(body.quantity, 1, 100000), deliveryAvailable: body.deliveryAvailable === true || body.deliveryAvailable === "true", state: body.state.trim(), city: body.city.trim(), area: optionalText(body.area, 120), sellerName: user.displayName, sellerPhone: publicPhone, sellerEmail: user.email, sellerId: user.clerkId, sellerUserId: user.id, images: [], status: "PENDING_REVIEW",
      } });
      if (mediaIds.length) await attachPendingMediaToListing({ listingId: created.id, userId: user.id, mediaIds }, tx);
      await tx.listingVersion.create({ data: { listingId: created.id, version: 1, changedByClerkId: user.clerkId, changeReason: "Initial seller submission", snapshot: { title: created.title, description: created.description, price: created.price, category: created.category, state: created.state, city: created.city, status: created.status, mediaIds } } });
      await tx.listingStatusHistory.create({ data: { listingId: created.id, fromStatus: null, toStatus: "PENDING_REVIEW", actorClerkId: user.clerkId, reason: "Seller submitted listing for ENES review." } });
      return created;
    });
    await notifyActiveAdministrators({ type: "LISTING_SUBMITTED", title: "New listing awaiting review", body: `${user.displayName} submitted “${listing.title}” for ENES review.`, data: { listingId: listing.id }, href: "/admin/listings" }).catch((error) => console.error("Administrator notification failed", error instanceof Error ? error.name : "UnknownError"));
    return NextResponse.json({ ok: true, listingId: listing.id, status: listing.status }, { status: 201 });
  } catch (error) {
    if (isAuthFailure(error)) return NextResponse.json({ ok: false, error: error.message }, { status: error.status });
    console.error("Listing submission failed", error instanceof Error ? error.name : "UnknownError");
    return NextResponse.json({ ok: false, error: "The listing could not be submitted. Please review the details and try again." }, { status: 500 });
  }
}
