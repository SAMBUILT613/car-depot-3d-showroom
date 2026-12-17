import { GetObjectCommand } from "@aws-sdk/client-s3";
import { NextResponse } from "next/server";
import { isAuthFailure, requireAdminPermission } from "@/lib/auth";
import { getR2Client } from "@/lib/media/storage";
import { prisma } from "@/lib/db";
import { MAX_LISTING_VIDEO_BYTES, MAX_POSTER_BYTES, isVideoMime, videoPosterKey } from "@/lib/media/video-shared";

export const dynamic = "force-dynamic";

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const IMAGE_MAX = 5 * 1024 * 1024;

// Private preview for ENES reviewers. Images are returned whole; videos are streamed with
// Range support (so they can be scrubbed) and `?poster=1` returns the video's preview frame.
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireAdminPermission("media:view");
    const { id } = await params;
    const wantsPoster = new URL(request.url).searchParams.get("poster") === "1";
    const media = await prisma.listingMedia.findFirst({ where: { id, status: "PENDING_REVIEW", deletedAt: null }, select: { bucketName: true, objectKey: true, mimeType: true, byteSize: true } });
    const video = media ? isVideoMime(media.mimeType) : false;
    const allowed = media && (video ? media.byteSize <= MAX_LISTING_VIDEO_BYTES : IMAGE_TYPES.includes(media.mimeType) && media.byteSize <= IMAGE_MAX);
    if (!media || !allowed) return NextResponse.json({ ok: false, error: "Pending media not found." }, { status: 404 });
    if (media.bucketName !== process.env.R2_BUCKET_NAME || !media.objectKey.startsWith("pending/")) {
      return NextResponse.json({ ok: false, error: "Media is not stored in the private pending-media area." }, { status: 409 });
    }
    const client = getR2Client();

    if (video && !wantsPoster) {
      const range = request.headers.get("range");
      let result;
      try {
        result = await client.send(new GetObjectCommand({ Bucket: media.bucketName, Key: media.objectKey, ...(range && /^bytes=\d*-\d*$/.test(range) ? { Range: range } : {}) }));
      } catch (error) {
        if (error instanceof Error && error.name === "InvalidRange") return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${media.byteSize}` } });
        throw error;
      }
      if (!result.Body) return NextResponse.json({ ok: false, error: "Video file is unavailable." }, { status: 404 });
      const headers: Record<string, string> = {
        "Content-Type": media.mimeType,
        "Accept-Ranges": "bytes",
        "Cache-Control": "private, no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; media-src 'self'; sandbox",
      };
      if (result.ContentLength !== undefined) headers["Content-Length"] = String(result.ContentLength);
      if (result.ContentRange) headers["Content-Range"] = result.ContentRange;
      return new Response(result.Body.transformToWebStream(), { status: result.ContentRange ? 206 : 200, headers });
    }

    const key = video ? videoPosterKey(media.objectKey) : media.objectKey;
    const type = video ? "image/jpeg" : media.mimeType;
    const limit = video ? MAX_POSTER_BYTES : IMAGE_MAX;
    const result = await client.send(new GetObjectCommand({ Bucket: media.bucketName, Key: key }));
    if (!result.Body) return NextResponse.json({ ok: false, error: "Image file is unavailable." }, { status: 404 });
    const bytes = await result.Body.transformToByteArray();
    if (bytes.byteLength > limit) return NextResponse.json({ ok: false, error: "Image exceeds the preview limit." }, { status: 413 });
    const responseBuffer = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(responseBuffer).set(bytes);
    return new Response(responseBuffer, { headers: {
      "Content-Type": type,
      "Content-Length": String(bytes.byteLength),
      "Cache-Control": "private, no-store, max-age=0",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; img-src 'self'; sandbox",
    } });
  } catch (error) {
    if (isAuthFailure(error)) return NextResponse.json({ ok: false, error: error.message }, { status: error.status });
    console.error("Private media preview failed", error instanceof Error ? error.name : "UnknownError");
    return NextResponse.json({ ok: false, error: "The private media preview is unavailable." }, { status: 500 });
  }
}
