import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { sizedPicture } from "@shared/pictureAddress";

export { pictureSet, type Drawn } from "@shared/pictureAddress";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * A picture from our storage at the width it shows, as WebP that Cloudflare
 * keeps (ADR-95). Give the width in screen dots: about twice the CSS width.
 * It rounds up to the next width on the list, and is 1920 without one.
 * One of the site's own pictures ("/images/...") comes at the width too, when
 * one is given (ADR-98). Anything else (another site, a video) comes back as
 * it is.
 */
export function cdnImg(url: string, widthPx?: number): string {
  return sizedPicture(url, widthPx);
}

/**
 * The same for a picture that may be missing: avatars, banners, anything a
 * person uploaded. An avatar needs about twice its CSS size.
 */
export function resolveAssetUrl(url: string | null | undefined, widthPx = 1200): string {
  return url ? cdnImg(url, widthPx) : "";
}

/**
 * Compact a number for display in small boxes. 1,234 -> "1.2K",
 * 1,500,000 -> "1.5M", 0..999 stays literal. Keeps one decimal when
 * abbreviated, drops trailing zeroes so 1000 reads as "1K" not "1.0K".
 * Negative numbers are preserved with the sign prefix.
 */
export function formatCompactNumber(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "0";
  const abs = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  if (abs < 1_000) return `${sign}${Math.round(abs)}`;
  const trim = (v: number) => {
    const fixed = v.toFixed(1);
    return fixed.endsWith(".0") ? fixed.slice(0, -2) : fixed;
  };
  if (abs < 1_000_000) return `${sign}${trim(abs / 1_000)}K`;
  if (abs < 1_000_000_000) return `${sign}${trim(abs / 1_000_000)}M`;
  return `${sign}${trim(abs / 1_000_000_000)}B`;
}

/**
 * Exact human-readable form with thousands separators. 1234567 -> "1,234,567".
 * Used inside the token detail dialog to show precise counts.
 */
export function formatExactNumber(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "0";
  return Math.round(n).toLocaleString("en-US");
}
