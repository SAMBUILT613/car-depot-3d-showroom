import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { safeRouteError } from "@/lib/security/http";
import { ensureCurrentUser, isAuthFailure, type Actor } from "@/lib/auth";
import { safeConsumeRateLimit } from "@/lib/security/rate-limit";
import { applyListingEdit } from "@/lib/listings/edit";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    if (!id || id.length > 120) return NextResponse.json({ ok: false, error: "A valid listing reference is required." }, { status: 400 });
    const publicBucket = process.env.R2_PUBLIC_BUCKET_NAME?.trim();
    const item = await prisma.listing.findFirst({
      where: { OR: [{ id }, { slug: id }], status: "PUBLISHED", publishedAt: { not: null } },
      select: {
        id: true, slug: true, title: true, description: true, price: true, originalPrice: true, pricePeriod: true,
        category: true, subCategory: true, condition: true, intent: true, propertyType: true,
        bedrooms: true, bathrooms: true, landSize: true, furnishing: true, parkingSpaces: true,
        make: true, model: true, vehicleYear: true, mileage: true, transmission: true, fuelType: true,
        itemBrand: true, itemDimensions: true, quantity: true, deliveryAvailable: true,
        state: true, city: true, area: true, latitude: true, longitude: true,
        isFeatured: true, publishedAt: true, createdAt: true,
        media: {
          where: { status: "APPROVED", deletedAt: null, publicUrl: { not: null }, ...(publicBucket ? { bucketName: publicBucket } : {}) },
          orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
          take: 20,
          select: { id: true, publicUrl: true, altText: true, mimeType: true, width: true, height: true },
        },
      },
    });
    if (!item) return NextResponse.json({ ok: false, error: "This listing is not available." }, { status: 404 });
    return NextResponse.json({ ok: true, item }, { headers: { "Cache-Control": "public, max-age=30, stale-while-revalidate=120" } });
  } catch (error) {
    return safeRouteError(error);
  }
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await ensureCurrentUser();
    const limit = await safeConsumeRateLimit({ request, route: "listing-edit", actorId: user.clerkId, limit: 60, windowMs: 60 * 60 * 1000 });
    if (!limit.allowed) return NextResponse.json({ ok: false, error: "Too many edits, or the service is briefly busy. Wait 2 minutes, then save again." }, { status: 429 });
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ ok: false, error: "Invalid listing details." }, { status: 400 });
    const { id } = await params;
    const actor: Actor = { clerkId: user.clerkId, userId: user.id, adminUserId: null, isOwner: false, permissions: new Set<string>() };
    const result = await applyListingEdit({ listingId: id, kind: "seller", actor, editorName: user.displayName, body });
    if (!result.ok) return NextResponse.json({ ok: false, error: result.error }, { status: result.status });
    return NextResponse.json({ ok: true, changed: result.changed, version: result.version });
  } catch (error) {
    if (isAuthFailure(error)) return NextResponse.json({ ok: false, error: error.message }, { status: error.status });
    console.error("Listing edit failed", error instanceof Error ? error.name : "UnknownError");
    return NextResponse.json({ ok: false, error: "Your changes could not be saved. Please try again." }, { status: 500 });
  }
}

/** Sellers archive (remove from the marketplace) their own listing. The record and history are kept. */
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await ensureCurrentUser();
    const limit = await safeConsumeRateLimit({ request, route: "listing-archive", actorId: user.clerkId, limit: 30, windowMs: 60 * 60 * 1000 });
    if (!limit.allowed) return NextResponse.json({ ok: false, error: "Too many requests. Please try again shortly." }, { status: 429 });
    const { id } = await params;
    if (!id || id.length > 120) return NextResponse.json({ ok: false, error: "A valid listing reference is required." }, { status: 400 });

    const listing = await prisma.listing.findFirst({
      where: { id, OR: [{ sellerUserId: user.id }, { sellerId: user.clerkId }] },
      select: { id: true, status: true },
    });
    if (!listing) return NextResponse.json({ ok: false, error: "This listing was not found in your account." }, { status: 404 });
    if (listing.status === "ARCHIVED") return NextResponse.json({ ok: true, status: "ARCHIVED" });
    if (!["PENDING_REVIEW", "CHANGES_REQUESTED", "PUBLISHED", "REJECTED"].includes(listing.status)) {
      return NextResponse.json({ ok: false, error: "This listing can no longer be changed here. Please contact ENES." }, { status: 409 });
    }

    await prisma.$transaction([
      prisma.listing.update({ where: { id: listing.id }, data: { status: "ARCHIVED" } }),
      prisma.listingStatusHistory.create({
        data: {
          listingId: listing.id,
          fromStatus: listing.status,
          toStatus: "ARCHIVED",
          actorClerkId: user.clerkId,
          reason: "Archived by the seller",
          metadata: { source: "seller-archive" },
        },
      }),
    ]);
    return NextResponse.json({ ok: true, status: "ARCHIVED" });
  } catch (error) {
    if (isAuthFailure(error)) return NextResponse.json({ ok: false, error: error.message }, { status: error.status });
    console.error("Listing archive failed", error instanceof Error ? error.name : "UnknownError");
    return NextResponse.json({ ok: false, error: "The listing could not be archived. Please try again." }, { status: 500 });
  }
}
