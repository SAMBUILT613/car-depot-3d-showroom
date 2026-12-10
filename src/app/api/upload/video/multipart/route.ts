import { NextRequest, NextResponse } from "next/server";
import { ensureCurrentUser, isAuthFailure } from "@/lib/auth";
import { safeConsumeRateLimit } from "@/lib/security/rate-limit";
import { MediaStorageConfigurationError, MediaValidationError } from "@/lib/media/storage";
import { UPLOAD_MESSAGES } from "@/lib/media/upload-messages";
import {
  abortMultipartVideoUpload, completeMultipartVideoUpload, resumeMultipartVideoUpload, startMultipartVideoUpload,
} from "@/lib/media/video-multipart";

export const dynamic = "force-dynamic";

const fail = (error: string, status: number, code?: string) => NextResponse.json({ ok: false, error, code }, { status });

// One endpoint, four actions: start | resume | complete | abort. Every call is tied to the signed-in user.
export async function POST(request: NextRequest) {
  try {
    const user = await ensureCurrentUser();
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) return fail(UPLOAD_MESSAGES.BAD_REQUEST, 400, "BAD_REQUEST");
    const action = typeof body.action === "string" ? body.action : "";
    const mimeType = typeof body.mimeType === "string" ? body.mimeType : "";
    const byteSize = Number(body.byteSize);
    const mediaId = typeof body.mediaId === "string" ? body.mediaId : "";
    const uploadId = typeof body.uploadId === "string" ? body.uploadId : "";

    // Starting counts against the hourly video limit; resume/refresh/complete calls are cheap and get a larger allowance.
    const limit = action === "start"
      ? await safeConsumeRateLimit({ request, route: "listing-video-upload", actorId: user.clerkId, limit: 12, windowMs: 60 * 60 * 1000 })
      : await safeConsumeRateLimit({ request, route: "listing-video-multipart", actorId: user.clerkId, limit: 600, windowMs: 60 * 60 * 1000 });
    if (!limit.allowed) return fail(UPLOAD_MESSAGES.RATE_LIMIT, 429, "RATE_LIMIT");

    if (action === "start") {
      const out = await startMultipartVideoUpload({ userId: user.id, mimeType, byteSize, posterByteSize: Number(body.posterByteSize) });
      return NextResponse.json({ ok: true, ...out });
    }
    if (action === "resume") return NextResponse.json({ ok: true, ...(await resumeMultipartVideoUpload({ userId: user.id, mediaId, uploadId, mimeType, byteSize })) });
    if (action === "complete") return NextResponse.json({ ok: true, ...(await completeMultipartVideoUpload({ userId: user.id, mediaId, uploadId, mimeType, byteSize })) });
    if (action === "abort") {
      await abortMultipartVideoUpload({ userId: user.id, mediaId, uploadId, mimeType });
      return NextResponse.json({ ok: true });
    }
    return fail(UPLOAD_MESSAGES.BAD_REQUEST, 400, "BAD_REQUEST");
  } catch (error) {
    if (isAuthFailure(error)) return fail(error.status === 401 ? UPLOAD_MESSAGES.SESSION : error.message, error.status, error.status === 401 ? "SESSION" : undefined);
    if (error instanceof MediaValidationError) return fail(error.message, 400, error.message === UPLOAD_MESSAGES.EXPIRED ? "EXPIRED" : undefined);
    if (error instanceof MediaStorageConfigurationError) {
      console.error("Video storage is not configured");
      return fail(UPLOAD_MESSAGES.UNAVAILABLE, 503, "UNAVAILABLE");
    }
    console.error("Video multipart upload failed", error instanceof Error ? error.name : "UnknownError");
    return fail(UPLOAD_MESSAGES.START_FAILED, 500);
  }
}
