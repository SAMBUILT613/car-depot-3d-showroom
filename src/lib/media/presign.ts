// Minimal AWS Signature V4 query-string presigner (works for Cloudflare R2's S3 API).
// Uses only node:crypto so it runs on Node and on Workers with nodejs_compat.
import { createHash, createHmac } from "node:crypto";

export type PresignInput = {
  method: "GET" | "PUT" | "POST" | "DELETE";
  accountId: string;
  bucket: string;
  key: string;
  accessKeyId: string;
  secretAccessKey: string;
  expiresSeconds: number;
  /** Extra query parameters that are part of the request and therefore signed (e.g. partNumber, uploadId). */
  query?: Record<string, string>;
  /** Headers the browser MUST send unchanged (their values are signed). Lowercase names. */
  signedHeaders?: Record<string, string>;
  now?: Date;
  /** Override the host (tests / custom endpoints). Default: <account>.r2.cloudflarestorage.com */
  host?: string;
  region?: string;
  /** true = https://host/bucket/key (default). false = key only in path (bucket already in host). */
  pathStyle?: boolean;
};

const hmac = (key: string | Buffer, data: string) => createHmac("sha256", key).update(data, "utf8").digest();
const sha256Hex = (data: string) => createHash("sha256").update(data, "utf8").digest("hex");
// RFC 3986 encoding as required by SigV4.
const enc = (value: string) => encodeURIComponent(value).replace(/[!'()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());
const encPath = (path: string) => path.split("/").map(enc).join("/");

export function presignUrl(input: PresignInput): string {
  const region = input.region ?? "auto";
  const host = input.host ?? `${input.accountId}.r2.cloudflarestorage.com`;
  const now = input.now ?? new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, ""); // 20130524T000000Z
  const dateStamp = amzDate.slice(0, 8);
  const scope = `${dateStamp}/${region}/s3/aws4_request`;

  const headers: Record<string, string> = { host };
  for (const [name, value] of Object.entries(input.signedHeaders ?? {})) headers[name.toLowerCase()] = value.trim();
  const names = Object.keys(headers).sort();
  const signedHeaderNames = names.join(";");

  const query: Record<string, string> = {
    "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
    "X-Amz-Credential": `${input.accessKeyId}/${scope}`,
    "X-Amz-Date": amzDate,
    "X-Amz-Expires": String(input.expiresSeconds),
    "X-Amz-SignedHeaders": signedHeaderNames,
    ...(input.query ?? {}),
  };
  const canonicalQuery = Object.keys(query).sort().map((k) => `${enc(k)}=${enc(query[k])}`).join("&");
  const path = (input.pathStyle === false ? "/" : `/${input.bucket}/`) + input.key;
  const canonicalUri = "/" + encPath(path.replace(/^\//, ""));
  const canonicalHeaders = names.map((n) => `${n}:${headers[n]}\n`).join("");
  const canonicalRequest = [input.method, canonicalUri, canonicalQuery, canonicalHeaders, signedHeaderNames, "UNSIGNED-PAYLOAD"].join("\n");
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, sha256Hex(canonicalRequest)].join("\n");

  const kDate = hmac("AWS4" + input.secretAccessKey, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, "s3");
  const kSigning = hmac(kService, "aws4_request");
  const signature = createHmac("sha256", kSigning).update(stringToSign, "utf8").digest("hex");
  return `https://${host}${canonicalUri}?${canonicalQuery}&X-Amz-Signature=${signature}`;
}
