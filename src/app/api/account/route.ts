import { NextRequest, NextResponse } from "next/server";
import { clerkClient } from "@clerk/nextjs/server";
import { ensureCurrentUser, isAuthFailure } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { anonymizeMember } from "@/lib/account-deletion";
import { safeConsumeRateLimit } from "@/lib/security/rate-limit";

export const dynamic = "force-dynamic";

/** Permanently deletes the signed-in member's account. Body: { confirm: "DELETE" } */
export async function DELETE(request: NextRequest) {
  try {
    const user = await ensureCurrentUser();
    const limit = await safeConsumeRateLimit({ request, route: "account-delete", actorId: user.clerkId, limit: 5, windowMs: 60 * 60 * 1000 });
    if (!limit.allowed) return NextResponse.json({ ok: false, error: "Too many attempts. Please try again later." }, { status: 429 });

    const body = await request.json().catch(() => null);
    if (!body || body.confirm !== "DELETE") {
      return NextResponse.json({ ok: false, error: "Confirmation is required to delete your account." }, { status: 400 });
    }

    const admin = await prisma.adminUser.findUnique({ where: { userId: user.id }, select: { id: true } });
    if (admin || process.env.ENES_OWNER_CLERK_ID?.trim() === user.clerkId) {
      return NextResponse.json({ ok: false, error: "Administrator accounts cannot be deleted here. Please contact ENES support." }, { status: 403 });
    }

    // Delete the login first. If this fails nothing has changed and the member can simply retry.
    try {
      const client = await clerkClient();
      await client.users.deleteUser(user.clerkId);
    } catch (error) {
      console.error("Account login deletion failed", error instanceof Error ? error.name : "UnknownError");
      return NextResponse.json({ ok: false, error: "Your account could not be deleted right now. Please try again." }, { status: 502 });
    }

    // The login is gone. If cleanup fails here, the Clerk user.deleted webhook finishes it.
    try {
      await anonymizeMember(user.id, user.clerkId);
    } catch (error) {
      console.error("Account data cleanup failed", error instanceof Error ? error.name : "UnknownError");
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (isAuthFailure(error)) return NextResponse.json({ ok: false, error: error.message }, { status: error.status });
    console.error("Account deletion failed", error instanceof Error ? error.name : "UnknownError");
    return NextResponse.json({ ok: false, error: "Your account could not be deleted. Please try again." }, { status: 500 });
  }
}
