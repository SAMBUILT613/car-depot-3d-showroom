// Resumable, parallel video uploads straight to R2 using S3 multipart upload.
// The server only creates the upload, signs each part's URL, lists what has arrived and completes it.
// The video bytes never pass through the Next.js / Worker runtime.
import { randomUUID } from "node:crypto";
import {
  AbortMultipartUploadCommand, CompleteMultipartUploadCommand, CreateMultipartUploadCommand, ListPartsCommand,
} from "@aws-sdk/client-s3";
import { MediaStorageConfigurationError, MediaValidationError, getR2Client } from "@/lib/media/storage";
import { presignUrl } from "@/lib/media/presign";
import { UPLOAD_MESSAGES } from "@/lib/media/upload-messages";
import { PART_SIZE, expectedPartSize, isUploadId, partCount } from "@/lib/media/multipart-shared";
import {
  MAX_LISTING_VIDEO_BYTES, MAX_POSTER_BYTES, isAllowedVideoMime, isUuid, videoExtension, videoPosterKey,
} from "@/lib/media/video-shared";

const PART_URL_SECONDS = 2 * 60 * 60;
const POSTER_URL_SECONDS = 30 * 60;

function config() {
  const privateBucket = process.env.R2_BUCKET_NAME?.trim();
  const publicBucket = process.env.R2_PUBLIC_BUCKET_NAME?.trim();
  const accountId = process.env.R2_ACCOUNT_ID?.trim();
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim();
  if (!privateBucket || !accountId || !accessKeyId || !secretAccessKey) throw new MediaStorageConfigurationError("R2 media storage is not configured.");
  if (publicBucket && publicBucket === privateBucket) throw new MediaStorageConfigurationError("Private pending media and public approved media must use separate R2 buckets.");
  return { privateBucket, accountId, accessKeyId, secretAccessKey };
}

// Must stay identical to the key used by finalizeVideoUpload in video.ts.
const uploadingKey = (userId: string, mediaId: string, ext: string) => `uploading/${userId}/${mediaId}.${ext}`;

export { PART_SIZE, partCount, isUploadId };

function checkSizes(mimeType: string, byteSize: number) {
  if (!isAllowedVideoMime(mimeType)) throw new MediaValidationError(UPLOAD_MESSAGES.BAD_TYPE);
  if (!Number.isInteger(byteSize) || byteSize < 1 || byteSize > MAX_LISTING_VIDEO_BYTES) throw new MediaValidationError(UPLOAD_MESSAGES.TOO_LARGE);
}

function signParts(cfg: ReturnType<typeof config>, key: string, uploadId: string, numbers: number[]) {
  return numbers.map((partNumber) => ({
    partNumber,
    url: presignUrl({
      method: "PUT", accountId: cfg.accountId, bucket: cfg.privateBucket, key, accessKeyId: cfg.accessKeyId,
      secretAccessKey: cfg.secretAccessKey, expiresSeconds: PART_URL_SECONDS,
      query: { partNumber: String(partNumber), uploadId },
    }),
  }));
}

function signPoster(cfg: ReturnType<typeof config>, videoKey: string) {
  return {
    url: presignUrl({
      method: "PUT", accountId: cfg.accountId, bucket: cfg.privateBucket, key: videoPosterKey(videoKey), accessKeyId: cfg.accessKeyId,
      secretAccessKey: cfg.secretAccessKey, expiresSeconds: POSTER_URL_SECONDS, signedHeaders: { "content-type": "image/jpeg" },
    }),
    headers: { "Content-Type": "image/jpeg" },
  };
}

async function listAllParts(bucket: string, key: string, uploadId: string) {
  const client = getR2Client();
  const parts: { partNumber: number; size: number; etag: string }[] = [];
  let marker: string | undefined;
  for (let page = 0; page < 20; page++) {
    const out = await client.send(new ListPartsCommand({ Bucket: bucket, Key: key, UploadId: uploadId, PartNumberMarker: marker, MaxParts: 1000 }));
    for (const part of out.Parts ?? []) {
      if (typeof part.PartNumber === "number" && typeof part.ETag === "string") parts.push({ partNumber: part.PartNumber, size: part.Size ?? 0, etag: part.ETag });
    }
    if (!out.IsTruncated || !out.NextPartNumberMarker) break;
    marker = String(out.NextPartNumberMarker);
  }
  return parts;
}

const isNoSuchUpload = (error: unknown) => {
  const name = (error as { name?: string })?.name;
  return name === "NoSuchUpload" || name === "NotFound" || (error as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode === 404;
};

export async function startMultipartVideoUpload(input: { userId: string; mimeType: string; byteSize: number; posterByteSize: number }) {
  checkSizes(input.mimeType, input.byteSize);
  if (!Number.isInteger(input.posterByteSize) || input.posterByteSize < 1 || input.posterByteSize > MAX_POSTER_BYTES) throw new MediaValidationError(UPLOAD_MESSAGES.NO_POSTER);
  const cfg = config();
  const mediaId = randomUUID();
  const key = uploadingKey(input.userId, mediaId, videoExtension(input.mimeType));
  const created = await getR2Client().send(new CreateMultipartUploadCommand({ Bucket: cfg.privateBucket, Key: key, ContentType: input.mimeType }));
  if (!created.UploadId) throw new Error("R2 did not return an upload id");
  const numbers = Array.from({ length: partCount(input.byteSize) }, (_, i) => i + 1);
  return { mediaId, uploadId: created.UploadId, partSize: PART_SIZE, done: [] as { partNumber: number; size: number }[], parts: signParts(cfg, key, created.UploadId, numbers), poster: signPoster(cfg, key) };
}

/** Which parts already arrived, plus fresh signed URLs for the rest (used to resume and to refresh expired URLs). */
export async function resumeMultipartVideoUpload(input: { userId: string; mediaId: string; uploadId: string; mimeType: string; byteSize: number }) {
  if (!isUuid(input.mediaId) || !isUploadId(input.uploadId)) throw new MediaValidationError(UPLOAD_MESSAGES.NOT_YOURS);
  checkSizes(input.mimeType, input.byteSize);
  const cfg = config();
  const key = uploadingKey(input.userId, input.mediaId, videoExtension(input.mimeType));
  let have;
  try { have = await listAllParts(cfg.privateBucket, key, input.uploadId); }
  catch (error) { if (isNoSuchUpload(error)) throw new MediaValidationError(UPLOAD_MESSAGES.EXPIRED); throw error; }
  const total = partCount(input.byteSize);
  const good = new Map<number, number>();
  for (const part of have) {
    const expected = expectedPartSize(part.partNumber, input.byteSize);
    if (part.partNumber >= 1 && part.partNumber <= total && part.size === expected) good.set(part.partNumber, part.size); // wrong-sized parts are simply re-sent
  }
  const missing = Array.from({ length: total }, (_, i) => i + 1).filter((n) => !good.has(n));
  return {
    mediaId: input.mediaId, uploadId: input.uploadId, partSize: PART_SIZE,
    done: [...good].map(([partNumber, size]) => ({ partNumber, size })),
    parts: signParts(cfg, key, input.uploadId, missing), poster: signPoster(cfg, key),
  };
}

export async function completeMultipartVideoUpload(input: { userId: string; mediaId: string; uploadId: string; mimeType: string; byteSize: number }) {
  if (!isUuid(input.mediaId) || !isUploadId(input.uploadId)) throw new MediaValidationError(UPLOAD_MESSAGES.NOT_YOURS);
  checkSizes(input.mimeType, input.byteSize);
  const cfg = config();
  const key = uploadingKey(input.userId, input.mediaId, videoExtension(input.mimeType));
  let have;
  try { have = await listAllParts(cfg.privateBucket, key, input.uploadId); }
  catch (error) { if (isNoSuchUpload(error)) throw new MediaValidationError(UPLOAD_MESSAGES.EXPIRED); throw error; }
  const total = partCount(input.byteSize);
  const byNumber = new Map(have.map((part) => [part.partNumber, part]));
  const ordered = [];
  for (let n = 1; n <= total; n++) {
    const part = byNumber.get(n);
    const expected = expectedPartSize(n, input.byteSize);
    if (!part || part.size !== expected) throw new MediaValidationError(UPLOAD_MESSAGES.INCOMPLETE);
    ordered.push({ PartNumber: n, ETag: part.etag });
  }
  await getR2Client().send(new CompleteMultipartUploadCommand({ Bucket: cfg.privateBucket, Key: key, UploadId: input.uploadId, MultipartUpload: { Parts: ordered } }));
  return { mediaId: input.mediaId };
}

export async function abortMultipartVideoUpload(input: { userId: string; mediaId: string; uploadId: string; mimeType: string }) {
  if (!isUuid(input.mediaId) || !isUploadId(input.uploadId) || !isAllowedVideoMime(input.mimeType)) return;
  const cfg = config();
  const key = uploadingKey(input.userId, input.mediaId, videoExtension(input.mimeType));
  await getR2Client().send(new AbortMultipartUploadCommand({ Bucket: cfg.privateBucket, Key: key, UploadId: input.uploadId })).catch(() => undefined);
}
