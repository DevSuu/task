/**
 * Extract QR token from a scanned URL (`https://qr.i4t.pro.vn/qr/<token>`, `/scan/<token>`)
 * or raw token string.
 */
export function extractQrToken(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  try {
    if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
      const url = new URL(trimmed);
      const parts = url.pathname.split("/").filter(Boolean);
      return parts[parts.length - 1] ?? trimmed;
    }
  } catch {
    // Fall back to slash split
  }
  const slashParts = trimmed.split("/").filter(Boolean);
  return slashParts[slashParts.length - 1] ?? trimmed;
}

/**
 * Append `?mobileSim=1` or `&mobileSim=1` so `DashboardLayoutClient` knows
 * it is running inside the PC iPhone simulator viewport.
 */
export function withSimParam(path: string): string {
  if (!path) return "/dashboard?mobileSim=1";
  if (path.includes("mobileSim=1")) return path;
  const separator = path.includes("?") ? "&" : "?";
  return `${path}${separator}mobileSim=1`;
}
