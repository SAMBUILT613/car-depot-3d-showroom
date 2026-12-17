// Server side of ENES video uploads.
//
// Flow (the video bytes never pass through the Next.js/Worker runtime):
//   1. createVideoUploadTicket  -> short-lived presigned PUT URLs into the PRIVATE bucket (uploading/ prefix)
//   2. browser PUTs the video and its poster frame straight to R2
//   3. finalizeVideoUpload      -> copies both objects into pending/, validates the COPIES
//                                  (size, container signature, JPEG poster) and creates the pending
//                                  ListingMedia row. ENES staff then review it like any photo.
import { randomUUID } from "node:crypto";
import { CopyObjectCommand, DeleteObjectCommand, GetObjectCommand, HeadObjectCommand } from "@aws-sdk/client-s3";
import { prisma } from "@/lib/db";
import { detectImage, getImageDimensions } from "@/lib/media/image";
import { MediaStorageConfigurationError, MediaValidationError, getR2Client } from "@/lib/media/storage";
import { presignUrl } from "@/lib/media/presign";
import {
  MAX_LISTING_VIDEO_BYTES, MAX_POSTER_BYTES, MAX_VIDEO_DIMENSION, isAllowedVideoMime, isUuid,
  videoExtension, videoPosterKey,
} from "@/lib/media/video-shared";

const VIDEO_URL_SECONDS = 2 * 60 * 60; // slow mobile connections need time for large files
const POSTER_URL_SECONDS = 30 * 60;

export function detectVideo(bytes: Uint8Array, mimeType: string): boolean {
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (mimeType === "video/webm") {
    if (b.length < 16 || b[0] !== 0x1a || b[1] !== 0x45 || b[2] !== 0xdf || b[3] !== 0xa3) return false;
    return b.subarray(0, Math.min(b.length, 4096)).includes(Buffer.from("webm", "ascii"));
  }
  if (mimeType === "video/mp4" || mimeType === "video/quicktime") {
    if (b.length < 16) return false;
    const type = b.toString("latin1", 4, 8);
    if (type === "ftyp") {
      const brand = b.toString("latin1", 8, 12);
      return !brand.startsWith("3g"); // 3GP is not reliably playable in browsers
    }
    // Old QuickTime files may start directly with these atoms.
    return mimeType === "video/quicktime" && ["moov", "mdat", "wide", "free", "skip"].includes(type);
  }
  return false;
}

function storageConfig() {
  const privateBucket = process.env.R2_BUCKET_NAME?.trim();
  const publicBucket = process.env.R2_PUBLIC_BUCKET_NAME?.trim();
  const accountId = process.env.R2_ACCOUNT_ID?.trim();
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim();
  if (!privateBucket || !accountId || !accessKeyId || !secretAccessKey) throw new MediaStorageConfigurationError("R2 media storage is not configured.");
  if (publicBucket && publicBucket === privateBucket) throw new MediaStorageConfigurationError("Private pending media and public approved media must use separate R2 buckets.");
  return { privateBucket, accountId, accessKeyId, secretAccessKey };
}

const uploadingKey = (userId: string, mediaId: string, ext: string) => `uploading/${userId}/${mediaId}.${ext}`;
const pendingKey = (userId: string, mediaId: string, ext: string) => `pending/${userId}/${mediaId}.${ext}`;

export type VideoTicketInput = { userId: string; mimeType: string; byteSize: number; posterByteSize: number };

export function createVideoUploadTicket(input: VideoTicketInput) {
  if (!isAllowedVideoMime(input.mimeType)) throw new MediaValidationError("This file type is not supported. Choose an MP4, WebM or MOV video.");
  if (!Number.isInteger(input.byteSize) || input.byteSize < 1 || input.byteSize > MAX_LISTING_VIDEO_BYTES) {
    throw new MediaValidationError(`This video is larger than 100 MB. Trim it or export it at a lower quality, then choose it again.`);
  }
  if (!Number.isInteger(input.posterByteSize) || input.posterByteSize < 1 || input.posterByteSize > MAX_POSTER_BYTES) {
    throw new MediaValidationError("We could not create a preview picture for this video. Try another file, or re-export it as MP4 (H.264).");
  }
  const cfg = storageConfig();
  const mediaId = randomUUID();
  const ext = videoExtension(input.mimeType);
  const videoKey = uploadingKey(input.userId, mediaId, ext);
  const posterKey = videoPosterKey(videoKey);
  const base = { accountId: cfg.accountId, bucket: cfg.privateBucket, accessKeyId: cfg.accessKeyId, secretAccessKey: cfg.secretAccessKey, method: "PUT" as const };
  return {
    mediaId,
    video: { url: presignUrl({ ...base, key: videoKey, expiresSeconds: VIDEO_URL_SECONDS, signedHeaders: { "content-type": input.mimeType } }), headers: { "Content-Type": input.mimeType } },
    poster: { url: presignUrl({ ...base, key: posterKey, expiresSeconds: POSTER_URL_SECONDS, signedHeaders: { "content-type": "image/jpeg" } }), headers: { "Content-Type": "image/jpeg" } },
  };
}

export type FinalizeInput = {
  userId: string; mediaId: string; mimeType: string; fileName: string;
  width: number | null; height: number | null; altText?: string | null;
};

function clampDimension(value: number | null): number | null {
  return Number.isInteger(value) && (value as number) >= 16 && (value as number) <= MAX_VIDEO_DIMENSION ? (value as number) : null;
}

export async function finalizeVideoUpload(input: FinalizeInput) {
  if (!isUuid(input.mediaId)) throw new MediaValidationError("This upload does not belong to your account or has expired. Choose the video again to start a new upload.");
  if (!isAllowedVideoMime(input.mimeType)) throw new MediaValidationError("This file type is not supported. Choose an MP4, WebM or MOV video.");
  const cfg = storageConfig();
  const bucket = cfg.privateBucket;
  const client = getR2Client();
  const ext = videoExtension(input.mimeType);
  const srcVideo = uploadingKey(input.userId, input.mediaId, ext);
  const srcPoster = videoPosterKey(srcVideo);
  const dstVideo = pendingKey(input.userId, input.mediaId, ext);
  const dstPoster = videoPosterKey(dstVideo);

  const existing = await prisma.listingMedia.findUnique({ where: { id: input.mediaId }, select: { uploaderUserId: true, mimeType: true, byteSize: true, width: true, height: true } });
  if (existing) {
    if (existing.uploaderUserId !== input.userId) throw new MediaValidationError("This upload does not belong to your account or has expired. Choose the video again to start a new upload.");
    return { id: input.mediaId, width: existing.width, height: existing.height, mimeType: existing.mimeType, byteSize: existing.byteSize };
  }

  const remove = (key: string) => client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key })).catch(() => undefined);
  const cleanupAll = () => Promise.all([remove(srcVideo), remove(srcPoster), remove(dstVideo), remove(dstPoster)]);

  try {
    const [headVideo, headPoster] = await Promise.all([
      client.send(new HeadObjectCommand({ Bucket: bucket, Key: srcVideo })).catch(() => null),
      client.send(new HeadObjectCommand({ Bucket: bucket, Key: srcPoster })).catch(() => null),
    ]);
    if (!headVideo || !headPoster) throw new MediaValidationError("The upload did not finish, so the video was not saved. Check your internet connection and choose the video again.");
    const videoSize = headVideo.ContentLength ?? 0;
    const posterSize = headPoster.ContentLength ?? 0;
    if (videoSize < 1 || videoSize > MAX_LISTING_VIDEO_BYTES) throw new MediaValidationError("This video is larger than 100 MB. Trim it or export it at a lower quality, then choose it again.");
    if (posterSize < 1 || posterSize > MAX_POSTER_BYTES) throw new MediaValidationError("We could not create a preview picture for this video. Try another file, or re-export it as MP4 (H.264).");

    // Copy first, then validate the COPY: the presigned URL can only write to uploading/, so the
    // pending/ objects cannot change after validation.
    const copy = (from: string, to: string, contentType: string) => client.send(new CopyObjectCommand({
      Bucket: bucket, Key: to, CopySource: `${bucket}/${from.split("/").map(encodeURIComponent).join("/")}`,
      ContentType: contentType, MetadataDirective: "REPLACE", CacheControl: "private, no-store",
    }));
    await copy(srcVideo, dstVideo, input.mimeType);
    await copy(srcPoster, dstPoster, "image/jpeg");

    const [videoHead, videoStart, posterObject] = await Promise.all([
      client.send(new HeadObjectCommand({ Bucket: bucket, Key: dstVideo })),
      client.send(new GetObjectCommand({ Bucket: bucket, Key: dstVideo, Range: "bytes=0-4095" })),
      client.send(new GetObjectCommand({ Bucket: bucket, Key: dstPoster })),
    ]);
    const finalSize = videoHead.ContentLength ?? 0;
    if (finalSize < 1 || finalSize > MAX_LISTING_VIDEO_BYTES) throw new MediaValidationError("This video is larger than 100 MB. Trim it or export it at a lower quality, then choose it again.");
    if (!videoStart.Body || !posterObject.Body) throw new MediaValidationError("The uploaded video could not be read. Choose the video again to upload it a second time.");
    const startBytes = await videoStart.Body.transformToByteArray();
    if (!detectVideo(startBytes, input.mimeType)) throw new MediaValidationError("The uploaded file is not a valid video. Export it again as MP4 (H.264) and upload it.");
    const posterBytes = Buffer.from(await posterObject.Body.transformToByteArray());
    const poster = detectImage(posterBytes);
    const posterDims = poster ? getImageDimensions(posterBytes, poster) : null;
    if (!poster || poster.mimeType !== "image/jpeg" || !posterDims || posterDims.width < 16 || posterDims.height < 16 || posterDims.width > 4096 || posterDims.height > 4096) {
      throw new MediaValidationError("The preview picture for this video is not valid. Choose the video again, or re-export it as MP4 (H.264).");
    }

    const width = clampDimension(input.width) ?? posterDims.width;
    const height = clampDimension(input.height) ?? posterDims.height;
    try {
      await prisma.listingMedia.create({
        data: {
          id: input.mediaId, uploaderUserId: input.userId, objectKey: dstVideo, bucketName: bucket,
          originalName: input.fileName.replace(/[\\/\u0000-\u001f]/g, "_").slice(0, 180),
          mimeType: input.mimeType, byteSize: finalSize, width, height,
          altText: input.altText?.slice(0, 180) || null, status: "PENDING_REVIEW",
        },
      });
    } catch (error) {
      await cleanupAll();
      throw error;
    }
    await Promise.all([remove(srcVideo), remove(srcPoster)]);
    return { id: input.mediaId, width, height, mimeType: input.mimeType, byteSize: finalSize };
  } catch (error) {
    await cleanupAll(); // the database row is only created as the last step, so this is always safe
    throw error;
  }
}

/** Copy a pending media object (and a video's poster) to the public bucket. Returns every key written. */
export async function copyMediaToPublicBucket(input: {
  privateBucket: string; publicBucket: string; sourceKey: string; destKey: string; mimeType: string; mediaId: string;
}): Promise<string[]> {
  const client = getR2Client();
  const copy = (from: string, to: string, contentType: string) => client.send(new CopyObjectCommand({
    Bucket: input.publicBucket, Key: to,
    CopySource: `${input.privateBucket}/${from.split("/").map(encodeURIComponent).join("/")}`,
    ContentType: contentType, MetadataDirective: "REPLACE", Metadata: { "enes-media-id": input.mediaId },
    CacheControl: "public, max-age=31536000, immutable",
  }));
  const written: string[] = [];
  await client.send(new HeadObjectCommand({ Bucket: input.privateBucket, Key: input.sourceKey }));
  await copy(input.sourceKey, input.destKey, input.mimeType);
  written.push(input.destKey);
  if (input.mimeType.startsWith("video/")) {
    await client.send(new HeadObjectCommand({ Bucket: input.privateBucket, Key: videoPosterKey(input.sourceKey) }));
    await copy(videoPosterKey(input.sourceKey), videoPosterKey(input.destKey), "image/jpeg");
    written.push(videoPosterKey(input.destKey));
  }
  return written;
}
