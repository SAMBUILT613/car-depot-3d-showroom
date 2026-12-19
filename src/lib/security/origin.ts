/**
 * Reject unsafe API requests that did not originate from this exact site origin.
 * Browser writes normally include Origin; Sec-Fetch-Site is the constrained fallback.
 */
export function isTrustedMutationOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (origin) {
    try {
      const supplied = new URL(origin);
      const target = new URL(request.url);
      return supplied.origin === target.origin
        && supplied.pathname === "/" && supplied.search === "" && supplied.hash === ""
        && supplied.username === "" && supplied.password === "";
    } catch {
      return false;
    }
  }

  // Native clients (the ENES mobile app) send no Origin and no Sec-Fetch-Site header and
  // authenticate with a Clerk bearer token. Browsers always attach Sec-Fetch-Site, and a
  // cross-site page cannot add an Authorization header without a CORS preflight, so this
  // path cannot be used for cross-site request forgery.
  const authorization = request.headers.get("authorization") || "";
  if (!request.headers.get("sec-fetch-site") && /^Bearer\s+\S{20,}$/i.test(authorization)) return true;

  // Do not accept cross-site, same-site sibling subdomains, or other requests with no
  // browser-origin signal.
  return request.headers.get("sec-fetch-site") === "same-origin";
}
