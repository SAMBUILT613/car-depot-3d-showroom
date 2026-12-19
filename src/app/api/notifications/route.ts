import { NextRequest, NextResponse } from "next/server";
import { ensureCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { safeRouteError } from "@/lib/security/http";

export const dynamic = "force-dynamic";

/** The signed-in member's most recent notifications. */
export async function GET() {
  try {
    const user = await ensureCurrentUser();
    const items = await prisma.notification.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: { id: true, type: true, title: true, body: true, readAt: true, createdAt: true },
    });
    return NextResponse.json({ ok: true, items }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return safeRouteError(error);
  }
}

/** Mark one notification as read. Body: { id: string } */
export async function PATCH(request: NextRequest) {
  try {
    const user = await ensureCurrentUser();
    const body = await request.json().catch(() => null);
    if (!body || typeof body.id !== "string" || body.id.length === 0 || body.id.length > 80) {
      return NextResponse.json({ ok: false, error: "A notification reference is required." }, { status: 400 });
    }
    const readAt = new Date();
    await prisma.notification.updateMany({
      where: { id: body.id, userId: user.id, readAt: null },
      data: { readAt },
    });
    return NextResponse.json({ ok: true, readAt: readAt.toISOString() });
  } catch (error) {
    return safeRouteError(error);
  }
}
