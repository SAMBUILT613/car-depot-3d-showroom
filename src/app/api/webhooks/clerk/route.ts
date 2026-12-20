import { NextRequest, NextResponse } from "next/server";
import { verifyWebhook } from "@clerk/nextjs/webhooks";
import { prisma } from "@/lib/db";
import { anonymizeMember } from "@/lib/account-deletion";

export const dynamic = "force-dynamic";

/** Clerk sends signed events here. Configure it in the Clerk dashboard for the user.deleted event. */
export async function POST(request: NextRequest) {
  let event;
  try {
    event = await verifyWebhook(request, {
      signingSecret: process.env.CLERK_WEBHOOK_SIGNING_SECRET || process.env.CLERK_WEBHOOK_SECRET,
    });
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid webhook signature." }, { status: 400 });
  }

  if (event.type === "user.deleted" && event.data.id) {
    const user = await prisma.user.findUnique({
      where: { clerkId: event.data.id },
      select: { id: true, clerkId: true, status: true },
    });
    if (user && user.status !== "DELETED") await anonymizeMember(user.id, user.clerkId);
  }
  return NextResponse.json({ ok: true });
}
