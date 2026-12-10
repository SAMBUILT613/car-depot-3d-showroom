import { NextRequest, NextResponse } from "next/server";
import { ensureCurrentUser, isAuthFailure } from "@/lib/auth";
import { safeConsumeRateLimit } from "@/lib/security/rate-limit";
import { MediaStorageConfigurationError, MediaValidationError } from "@/lib/media/storage";
import { createVideoUploadTicket } from "@/lib/media/video";

export const dynamic = "force-dynamic";

// Step 1 of 2: hand the browser short-lived presigned URLs so the video goes straight to R2.
export async function POST(request: NextRequest) {
  try {
    const user = await ensureCurrentUser();
    const limit = await safeConsumeRateLimit({ request, route: "listing-video-upload", actorId: user.clerkId, limit: 12, windowMs: 60 * 60 * 1000 });
    if (!limit.allowed) return NextResponse.json({ ok: false, error: "Too many attempts, or the service is briefly busy. Wait 2 minutes, then try again." }, { status: 429 });
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ ok: false, error: "Something went wrong with this upload request. Refresh the page and try again." }, { status: 400 });
    const ticket = createVideoUploadTicket({
      userId: user.id,
      mimeType: typeof body.mimeType === "string" ? body.mimeType : "",
      byteSize: Number(body.byteSize),
      posterByteSize: Number(body.posterByteSize),
    });
    return NextResponse.json({ ok: true, ...ticket });
  } catch (error) {
    if (isAuthFailure(error)) return NextResponse.json({ ok: false, error: error.message }, { status: error.status });
    if (error instanceof MediaValidationError) return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
    if (error instanceof MediaStorageConfigurationError) {
      console.error("Video storage is not configured");
      return NextResponse.json({ ok: false, error: "Video uploads are temporarily unavailable. Try again in a few minutes. If it keeps happening, contact ENES support." }, { status: 503 });
    }
    console.error("Video upload ticket failed", error instanceof Error ? error.name : "UnknownError");
    return NextResponse.json({ ok: false, error: "The video upload could not be started. Check your internet connection and try again." }, { status: 500 });
  }
}
