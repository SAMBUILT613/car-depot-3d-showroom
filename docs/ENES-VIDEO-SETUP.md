# ENES — listing video support

Sellers (and ENES staff) can attach up to **2 videos** per listing, next to the existing photos
(10 photos + videos in total). Videos are MP4, WebM or MOV, up to **100 MB** and **3 minutes**.
Tune these numbers in `src/lib/media/video-shared.ts`.

## One-time setup (required)

Videos are uploaded **directly from the browser to your private R2 bucket** (they never pass
through the website server, which could not handle large files). The bucket must therefore allow
cross-origin `PUT` requests from your site.

1. Cloudflare dashboard → R2 → your **private** bucket (the one in `R2_BUCKET_NAME`) → Settings → **CORS policy** → Add.
2. Paste the JSON from `scripts/video/r2-cors.json`, replacing `https://YOUR-SITE-DOMAIN.example` with the exact
   site origin (e.g. `https://www.enesproperties.com`). For local testing also add `http://localhost:3000`.
3. Recommended: R2 → the private bucket → Settings → **Object lifecycle rules** → add a rule that deletes objects with
   prefix `uploading/` after 1 day. This clears half-finished uploads. **Do not** add such a rule for `pending/`.

No new environment variables and **no database migration** are needed; the existing `R2_*` variables are reused.
The R2 API token must be allowed to read, write and delete objects in both buckets (as it already is for photos).

## How it works

| Step | What happens |
| --- | --- |
| Pick a video | The browser checks type/size/length, reads a poster frame, and (for MP4/MOV) moves the `moov` index to the front of the file ("faststart") so playback starts before the download finishes. The rewritten file is used only if the browser decodes it with the same duration; otherwise the original is uploaded. |
| Upload | `POST /api/upload/video` returns short-lived presigned R2 URLs (video + poster). The browser `PUT`s both with progress and automatic retries. |
| Register | `POST /api/upload/video/complete` copies both objects to `pending/…`, validates the **copies** (size, real MP4/MOV/WebM signature, valid JPEG poster) and creates a `PENDING_REVIEW` `ListingMedia` row. |
| Review | `/admin/media` shows a video player (Range-streamed, scrubbable) for pending videos. Approve copies the video and its poster (`<id>.poster.jpg`) to the public bucket with a one-year immutable cache header. |
| Viewing | The listing page shows photos first, then videos. A video shows its poster, downloads **nothing** until played (metadata only when scrolled near on a normal connection; nothing on Data Saver / 2G), pauses when you swipe away, and has a full-screen viewer. `preconnect` warms the R2 connection. |

Rules kept from the photo flow: videos on a **live** listing edited by the seller are still reviewed by ENES
(`VIDEO_REVIEW_REQUIRED_FOR_SELLER_EDITS`); a listing still needs at least one approved **photo** to be published; cover images
and photo counts on cards ignore videos.

## For fastest playback for buyers

- Serve `R2_PUBLIC_URL` from a **custom domain** on Cloudflare (not `r2.dev`) so videos are cached at the edge. R2 supports Range requests.
- Ask sellers to film in H.264 (iPhone: Settings → Camera → Formats → *Most Compatible*). HEVC files upload fine but show a warning.
- The server cannot transcode (no ffmpeg on Workers). If you later want multiple bitrates/HLS, add Cloudflare Stream or a worker with ffmpeg.

## Troubleshooting

- *"The video could not be sent … (R2 CORS)"* — the CORS rule is missing or the origin does not match exactly (scheme, host, no trailing slash).
- *"Video uploads are temporarily unavailable"* — an `R2_*` variable is missing in the environment the site runs in.
- A video stays pending — approve it in `/admin/media`. A listing is published by approving its listing and at least one photo.

## Price drop, Share button, no video download

- **Price drop:** sellers/admins can enter an optional *Original price*. When it is higher than the price, cards and the listing page show it struck through with a `-X%` badge. Leave it blank for no drop. This needs a DB column, so after running the installer run:
  `npx prisma migrate deploy` (or `npx prisma migrate dev` locally) and then `npx prisma generate`.
- **Share button:** on cards and the listing page. It shares/copies the link `/listing/<id>` (the product details page), never the media files. Uses the phone's share sheet where available, otherwise copies the link.
- **No video download:** the player hides the browser download option and the right-click menu. This is a deterrent only: videos are public files, so a technical user can still fetch the URL. Real protection needs signed, expiring URLs or Cloudflare Stream.

## Next page (homepage)

The homepage "latest listings" block shows 8 listings per page with Previous / Next and page numbers, so every published listing can be reached from the homepage. The URL is `/?page=N#latest`, and the page jumps back to the listings block. A page number past the end shows the last page. Change the size with `HOME_LISTINGS_PER_PAGE` in `src/app/page.tsx`. No database change is needed. The Marketplace, Property, Cars, Home & Living and Search pages are unchanged.

## Faster, resumable video uploads

Videos are now sent to storage in 8 MB pieces, up to 4 at a time (2 on Data Saver / 2G). Each piece retries by itself, and an upload that is interrupted (signal lost, phone locked, tab closed) continues where it stopped when the person chooses the **same video file** again. While uploading, the screen is kept awake and the browser warns before leaving the page.

- **Minimised or locked phone:** desktop browsers keep uploading in a minimised window. A phone may pause a background browser; the upload then resumes from the last finished piece. It cannot be forced to run in the background.
- **No new setup:** it uses the same R2 buckets and the same CORS rule as before. No database change.
- **Clean-up:** unfinished uploads are removed by R2 after about 7 days. You can also add a lifecycle rule "Abort incomplete multipart uploads after 1 day" in the R2 bucket settings.

## Error messages

Every upload and review error now says what happened and what to do next (for example: "This listing has no approved photo yet. Open Review media, approve at least one photo, then publish again."). The wording lives in `src/lib/media/upload-messages.ts`.

## Verify / roll back

- `npm run video:verify` — source checks plus self-tests (SigV4 signer against AWS's published vector, faststart logic).
- `npm run typecheck` — full TypeScript check.
- Undo the installation: `bash correct.sh --rollback` (restores every modified file from `.video-backups/` and removes the new files).
