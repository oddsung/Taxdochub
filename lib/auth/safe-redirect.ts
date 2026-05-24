/**
 * Validates a post-login "next" URL to prevent open-redirect attacks.
 *
 * Accepts only same-origin paths under `/dashboard` (the only authenticated
 * area today). Anything else falls back to `/dashboard`.
 *
 * Rejects:
 *  - absolute URLs (http://evil.com/…, //evil.com/…)
 *  - protocol-relative or scheme-prefixed strings
 *  - non-/dashboard paths (e.g., /login → would loop)
 *  - paths with backslashes or control chars
 */
export function safeRedirectTarget(next: string | null | undefined): string {
  const fallback = "/dashboard";
  if (!next || typeof next !== "string") return fallback;
  if (next.length > 512) return fallback;

  // Must start with a single forward slash
  if (!next.startsWith("/")) return fallback;
  // Protocol-relative (// or /\) and backslash tricks
  if (next.startsWith("//") || next.startsWith("/\\") || next.includes("\\")) {
    return fallback;
  }
  // Control characters / whitespace anywhere
  if (/[\x00-\x1f\s]/.test(next)) return fallback;

  // Only allow the dashboard area (and its subpaths). Catches "/admin", "/api/...".
  if (next !== "/dashboard" && !next.startsWith("/dashboard/") && !next.startsWith("/dashboard?")) {
    return fallback;
  }
  return next;
}
