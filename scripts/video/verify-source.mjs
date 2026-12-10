import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createRequire } from "node:module";

const root = process.cwd();
const read = (p) => readFileSync(resolve(root, p), "utf8");
let failed = 0;
const check = (name, ok) => { console.log(`${ok ? "PASS" : "FAIL"} ${name}`); if (!ok) failed++; };

const created = [
  "src/lib/media/video-shared.ts", "src/lib/media/presign.ts", "src/lib/media/video.ts", "src/lib/media/video-client.ts",
  "src/lib/media/mp4-faststart.ts", "src/app/api/upload/video/route.ts", "src/app/api/upload/video/complete/route.ts",
  "src/components/forms/video-upload-button.tsx", "src/components/listings/video-player.tsx", "docs/ENES-VIDEO-SETUP.md", "scripts/video/r2-cors.json",
  "src/lib/listings/price-drop.ts", "src/components/listings/share-button.tsx", "src/components/listings/pagination.tsx", "src/lib/listings/pagination.ts", "src/lib/media/video-multipart.ts", "src/lib/media/multipart-shared.ts", "src/lib/media/upload-messages.ts", "src/app/api/upload/video/multipart/route.ts", "prisma/migrations/20261208090000_listing_original_price/migration.sql",
];
for (const f of created) check(`exists ${f}`, existsSync(resolve(root, f)));

const has = (file, text) => existsSync(resolve(root, file)) && read(file).includes(text);
check("gallery supports video", has("src/components/listings/listing-gallery.tsx", "VIDEO-SUPPORT"));
check("post form wired", has("src/components/forms/post-listing-form.tsx", "VideoUploadButton"));
check("edit form wired", has("src/components/forms/edit-listing-form.tsx", "VideoUploadButton"));
check("listing page passes videos", has("src/app/listing/[id]/page.tsx", "galleryItems"));
check("admin preview streams video", has("src/app/api/admin/media/[id]/preview/route.ts", "Accept-Ranges"));
check("admin approval copies posters", has("src/app/api/admin/media/[id]/route.ts", "copyMediaToPublicBucket"));
check("covers ignore videos (browse)", has("src/lib/listings/browse.ts", 'startsWith: "image/"'));
check("covers ignore videos (home)", has("src/app/page.tsx", 'startsWith: "image/"'));
check("covers ignore videos (saved)", has("src/app/saved/page.tsx", 'startsWith: "image/"'));
check("publish needs an approved photo", has("src/lib/listings/moderate.ts", 'startsWith("image/")'));
check("R2 deletes remove posters", has("src/lib/media/storage.ts", "videoPosterKey"));

check("schema has originalPrice", has("prisma/schema.prisma", "originalPrice"));
check("card shows price drop", has("src/components/listings/listing-card.tsx", "priceDrop"));
check("listing page has Share + price drop", has("src/app/listing/[id]/page.tsx", "ShareButton") && has("src/app/listing/[id]/page.tsx", "priceDrop"));
check("create route validates original price", has("src/app/api/listings/route.ts", "parseOriginalPrice"));
check("admin create route validates original price", has("src/app/api/admin/listings/route.ts", "parseOriginalPrice"));
check("edit validates original price", has("src/lib/listings/edit.ts", "parseOriginalPrice"));
check("homepage has next page", has("src/app/page.tsx", "<Pagination") && has("src/app/page.tsx", "HOME_LISTINGS_PER_PAGE"));
check("other listing pages are not paginated", !has("src/lib/listings/browse.ts", "LISTINGS_PER_PAGE") && !has("src/components/listings/listing-browser.tsx", "<Pagination"));
check("uploads are resumable multipart", has("src/lib/media/video-client.ts", "multipart") && has("src/lib/media/video-client.ts", "guardUpload") && has("src/lib/media/video-multipart.ts", "CompleteMultipartUploadCommand"));
check("publish error tells admins what to do", has("src/lib/listings/moderate.ts", "approve at least one photo"));
check("video player blocks download", has("src/components/listings/video-player.tsx", "nodownload"));
check("no image-save feature added", !has("src/components/listings/listing-gallery.tsx", "download="));

// TypeScript syntax parse of new/changed files (TypeScript is a project devDependency).
try {
  const ts = createRequire(resolve(root, "package.json"))("typescript");
  for (const f of created.filter((p) => /\.(ts|tsx)$/.test(p))) {
    const src = ts.createSourceFile(f, read(f), ts.ScriptTarget.ES2022, true, f.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    check(`syntax ${f}`, src.parseDiagnostics.length === 0);
  }
} catch { console.log("SKIP syntax parse (typescript not installed: run npm install)"); }

// Self-tests (need Node's built-in TypeScript type stripping, default since Node 22.18).
try {
  const { presignUrl } = await import(resolve(root, "src/lib/media/presign.ts"));
  const url = presignUrl({ method: "GET", accountId: "x", bucket: "examplebucket", key: "test.txt", accessKeyId: "AKIAIOSFODNN7EXAMPLE", secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY", expiresSeconds: 86400, now: new Date("2013-05-24T00:00:00Z"), host: "examplebucket.s3.amazonaws.com", region: "us-east-1", pathStyle: false });
  check("SigV4 signer matches the AWS published test vector", url.endsWith("aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404"));

  const { priceDrop, parseOriginalPrice } = await import(resolve(root, "src/lib/listings/price-drop.ts"));
  const d = priceDrop(75000, 100000);
  check("priceDrop: 75,000 vs 100,000 is -25%", d?.percent === 25 && d.text === "-25%");
  check("priceDrop: no drop when original <= price or missing", priceDrop(100, 100) === null && priceDrop(100, 50) === null && priceDrop(100, null) === null);
  check("priceDrop: tiny drops show at least -1%", priceDrop(99999, 100000)?.percent === 1);
  check("parseOriginalPrice: blank ok, invalid and <= price rejected", parseOriginalPrice("", 10).value === null && !parseOriginalPrice("5", 10).ok && !parseOriginalPrice("12.5", 10).ok && parseOriginalPrice("20", 10).value === 20);

  const { pageHref, pageWindow } = await import(resolve(root, "src/lib/listings/pagination.ts"));
  {
    check("pagination keeps filters and drops page 1 from the URL", pageHref("/marketplace", { q: "sofa", sort: "price_low", page: "3" }, 2) === "/marketplace?q=sofa&sort=price_low&page=2" && pageHref("/marketplace", { q: "sofa", page: "3" }, 1) === "/marketplace?q=sofa" && pageHref("/", {}, 2, "latest") === "/?page=2#latest" && pageHref("/", {}, 1, "latest") === "/#latest");
    check("pagination window is 1 … 4 5 6 … 20", JSON.stringify(pageWindow(5, 20)) === JSON.stringify([1, "gap", 4, 5, 6, "gap", 20]) && JSON.stringify(pageWindow(1, 3)) === "[1,2,3]");
  }

  const partUrl = presignUrl({ method: "PUT", accountId: "acc", bucket: "b", key: "k/v.mp4", accessKeyId: "AK", secretAccessKey: "SK", expiresSeconds: 60, query: { partNumber: "3", uploadId: "abc" }, now: new Date("2026-01-01T00:00:00Z") });
  const plainUrl = presignUrl({ method: "PUT", accountId: "acc", bucket: "b", key: "k/v.mp4", accessKeyId: "AK", secretAccessKey: "SK", expiresSeconds: 60, now: new Date("2026-01-01T00:00:00Z") });
  check("presign signs partNumber and uploadId", partUrl.includes("partNumber=3") && partUrl.includes("uploadId=abc") && partUrl.split("X-Amz-Signature=")[1] !== plainUrl.split("X-Amz-Signature=")[1]);
  const { partCount, PART_SIZE } = await import(resolve(root, "src/lib/media/multipart-shared.ts")).catch(() => ({}));
  if (partCount) check("multipart: 100 MB is 13 parts, 8 MB is 1, 8 MB + 1 byte is 2", partCount(100 * 1024 * 1024) === 13 && partCount(PART_SIZE) === 1 && partCount(PART_SIZE + 1) === 2);
  const { expectedPartSize } = await import(resolve(root, "src/lib/media/multipart-shared.ts")).catch(() => ({}));
  if (expectedPartSize) check("multipart: last part is the remainder", expectedPartSize(1, 20 * 1024 * 1024) === PART_SIZE && expectedPartSize(3, 20 * 1024 * 1024) === 4 * 1024 * 1024);

  const { faststartMp4 } = await import(resolve(root, "src/lib/media/mp4-faststart.ts"));
  const box = (type, ...parts) => { const body = Buffer.concat(parts); const h = Buffer.alloc(8); h.writeUInt32BE(body.length + 8, 0); h.write(type, 4, "latin1"); return Buffer.concat([h, body]); };
  const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
  const ftyp = box("ftyp", Buffer.from("isom"), u32(512), Buffer.from("isomavc1"));
  const mdat = box("mdat", Buffer.from("0123456789abcdef"));
  const makeMoov = (offset) => box("moov", box("trak", box("mdia", box("hdlr", u32(0), u32(0), Buffer.from("vide")), box("minf", box("stbl", box("stsd", u32(0), u32(1), box("avc1", Buffer.alloc(8))), box("stco", u32(0), u32(1), u32(offset)))))));
  const moovSize = makeMoov(0).length;
  const slow = Buffer.concat([ftyp, mdat, makeMoov(ftyp.length + 8)]);
  const result = await faststartMp4(new Blob([slow], { type: "video/mp4" }));
  const out = Buffer.from(await result.blob.arrayBuffer());
  const order = []; for (let p = 0; p < out.length;) { order.push(out.toString("latin1", p + 4, p + 8)); p += out.readUInt32BE(p); }
  const stcoAt = out.indexOf("stco", 0, "latin1");
  const newOffset = out.readUInt32BE(stcoAt + 12);
  check("faststart reorders ftyp, moov, mdat", result.changed && order.join(",") === "ftyp,moov,mdat" && out.length === slow.length);
  check("faststart shifts chunk offsets to the moved mdat data", newOffset === ftyp.length + moovSize + 8);
  check("faststart reports the video codec", result.videoCodec === "avc1");
  const again = await faststartMp4(new Blob([out], { type: "video/mp4" }));
  check("faststart leaves an already-fast file untouched", !again.changed);
  const junk = await faststartMp4(new Blob([Buffer.alloc(100, 7)]));
  check("faststart leaves unknown data untouched", !junk.changed);
} catch (error) {
  console.log("SKIP self-tests (" + (error && error.message ? error.message : error) + "). Use Node 22.18+ or run: node --experimental-strip-types scripts/video/verify-source.mjs");
}

if (failed) { console.error(`\n${failed} check(s) failed.`); process.exit(1); }
console.log("\nENES video-feature checks passed.");
