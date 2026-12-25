import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { originalOfPicture, ownPictureAddress, pictureAddress } from "@shared/pictureAddress";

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
  return pictureAddress(url, widthPx) ?? (widthPx ? ownPictureAddress(url, widthPx) : null) ?? url;
}

/**
 * How wide a picture is drawn on a phone (up to 767 pixels) and on anything
 * wider, as CSS lengths. One that is cropped to fill its box (object-cover) can
 * be drawn wider than the box: as wide as the box's height asks for.
 */
export type Drawn = { phone: string; computer: string };

/** From a phone's half-width card to a large screen. */
const WIDTHS_ON_OFFER = [320, 480, 800, 1200, 1600] as const;

/**
 * One of our pictures at every width a screen may need, to spread on an <img>:
 *
 *   <img {...pictureSet("/images/roles/build.webp", { phone: "100vw", computer: "380px" })} alt="" className="w-full" />
 *
 * The browser takes the file that fits. Before (2026-12-24) every screen got
 * the largest: /ship sent a phone 9 MB of pictures and /team 6. A phone with
 * three dots to a pixel gets two; nobody sees the third in a photo.
 *
 * Give the <img> its width in CSS: with a srcset, a picture left to its own
 * size may show smaller than it is. Somebody else's picture comes back as it is.
 */
export function pictureSet(
  url: string,
  drawn: Drawn,
  widths: readonly number[] = WIDTHS_ON_OFFER,
): { src: string; srcSet?: string; sizes?: string } {
  const original = originalOfPicture(url) ?? url;
  if (cdnImg(original, 800) === original) return { src: url };
  return {
    // For a browser that doesn't read srcset.
    src: cdnImg(original, widths[(widths.length - 1) >> 1]!),
    srcSet: widths.map((w) => `${cdnImg(original, w)} ${w}w`).join(", "),
    sizes: `(max-width: 767px) and (min-resolution: 2.5dppx) calc(${drawn.phone} * 0.6), (max-width: 767px) ${drawn.phone}, ${drawn.computer}`,
  };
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
