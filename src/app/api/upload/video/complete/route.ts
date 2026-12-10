import { NextRequest, NextResponse } from "next/server";
import { ensureCurrentUser, isAuthFailure } from "@/lib/auth";
import { safeConsumeRateLimit } from "@/lib/security/rate-limit";
import { MediaStorageConfigurationError, MediaValidationError } from "@/lib/media/storage";
import { finalizeVideoUpload } from "@/lib/media/video";

export const dynamic = "force-dynamic";

// Step 2 of 2: verify the uploaded objects and register the video as pending media.
export async function POST(request: NextRequest) {
  try {
    const user = await ensureCurrentUser();
    const limit = await safeConsumeRateLimit({ request, route: "listing-video-complete", actorId: user.clerkId, limit: 30, windowMs: 60 * 60 * 1000 });
    if (!limit.allowed) return NextResponse.json({ ok: false, error: "Too many attempts, or the service is briefly busy. Wait 2 minutes, then try again." }, { status: 429 });
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ ok: false, error: "Something went wrong with this request. Refresh the page and try again." }, { status: 400 });
    const media = await finalizeVideoUpload({
      userId: user.id,
      mediaId: typeof body.mediaId === "string" ? body.mediaId : "",
      mimeType: typeof body.mimeType === "string" ? body.mimeType : "",
      fileName: typeof body.fileName === "string" ? body.fileName : "video",
      width: Number.isFinite(Number(body.width)) ? Math.round(Number(body.width)) : null,
      height: Number.isFinite(Number(body.height)) ? Math.round(Number(body.height)) : null,
      altText: typeof body.altText === "string" ? body.altText : null,
    });
    return NextResponse.json({ ok: true, mediaId: media.id, width: media.width, height: media.height, mimeType: media.mimeType }, { status: 201 });
  } catch (error) {
    if (isAuthFailure(error)) return NextResponse.json({ ok: false, error: error.message }, { status: error.status });
    if (error instanceof MediaValidationError) return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
    if (error instanceof MediaStorageConfigurationError) {
      console.error("Video storage is not configured");
      return NextResponse.json({ ok: false, error: "Video uploads are temporarily unavailable. Try again in a few minutes. If it keeps happening, contact ENES support." }, { status: 503 });
    }
    console.error("Video upload completion failed", error instanceof Error ? error.name : "UnknownError");
    return NextResponse.json({ ok: false, error: "The video was uploaded but could not be saved. Choose it again; this usually works on the second try." }, { status: 500 });
  }
}
