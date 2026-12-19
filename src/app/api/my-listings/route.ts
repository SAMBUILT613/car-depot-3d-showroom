import { NextResponse } from "next/server";
import { ensureCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { safeRouteError } from "@/lib/security/http";

export const dynamic = "force-dynamic";

/** Listings owned by the signed-in member (any status except archived or removed). */
export async function GET() {
  try {
    const user = await ensureCurrentUser();
    const items = await prisma.listing.findMany({
      where: {
        OR: [{ sellerUserId: user.id }, { sellerId: user.clerkId }],
        status: { notIn: ["ARCHIVED", "REMOVED"] },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
      select: {
        id: true, slug: true, title: true, description: true, price: true, pricePeriod: true,
        category: true, subCategory: true, condition: true, intent: true, propertyType: true,
        bedrooms: true, bathrooms: true, landSize: true, furnishing: true, parkingSpaces: true,
        make: true, model: true, vehicleYear: true, mileage: true, transmission: true, fuelType: true,
        itemBrand: true, itemDimensions: true, quantity: true, deliveryAvailable: true,
        state: true, city: true, area: true, sellerPhone: true,
        status: true, rejectionReason: true, createdAt: true, updatedAt: true,
      },
    });
    return NextResponse.json({ ok: true, items }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return safeRouteError(error);
  }
}
