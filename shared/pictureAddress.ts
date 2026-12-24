/**
 * The address of a picture from our storage at one width (ADR-95):
 *
 *   https://assets.regencivics.earth/uploads/7/me.jpg  at 256
 *   -> /img/320/uploads/7/me.jpg.webp
 *
 * It ends in .webp, so Cloudflare keeps it at its edge without a rule. The
 * browser and the server both build it here, which is what lets the page the
 * server draws (ADR-89) and the app ask for the same file.
 */

export const PICTURE_HOST = "assets.regencivics.earth";

/**
 * Every width a picture is made at. Asking for another rounds up to the next
 * one; an address with any other width does not exist. A new width here is a
 * new copy of every picture, so prefer one that is already on the list.
 */
export const PICTURE_WIDTHS = [64, 128, 240, 320, 480, 640, 720, 800, 900, 1000, 1200, 1600, 1920, 2400] as const;

/** What a picture gets when nobody says how wide it shows. */
export const DEFAULT_PICTURE_WIDTH = 1920;

const LARGEST = PICTURE_WIDTHS[PICTURE_WIDTHS.length - 1]!;

/** The next width on the list. */
export function pictureWidth(asked?: number | null): number {
  if (!asked || !Number.isFinite(asked) || asked <= 0) return DEFAULT_PICTURE_WIDTH;
  return PICTURE_WIDTHS.find((w) => w >= asked) ?? LARGEST;
}

/** Sound, film and papers live in the same storage. They are never pictures. */
const NOT_A_PICTURE = /\.(?:mp4|m4v|webm|mov|mp3|m4a|wav|ogg|pdf|pmtiles)$/i;

export function isPictureKey(key: string): boolean {
  return !NOT_A_PICTURE.test(key);
}

const WEBP = ".webp";
/** Marks a file whose own name has no picture ending, so the name reads back. */
const BARE = ".file";
const PICTURE_ENDING = /\.(?:webp|jpe?g|png|gif|avif|svg|bmp|tiff?|heic|heif|ico)$/i;

/** The stored file's name, from the last part of an address. */
function storedName(name: string): string | null {
  if (!name.endsWith(WEBP)) return null;
  const stem = name.slice(0, -WEBP.length);
  if (stem.endsWith(BARE)) return stem.slice(0, -BARE.length) || null;
  return PICTURE_ENDING.test(stem) ? stem : name;
}

/**
 * The last part of an address, from the stored file's name: the first
 * spelling that reads back as that same name. photo.webp stays, photo.jpg
 * becomes photo.jpg.webp, and a file truly called photo.jpg.webp becomes
 * photo.jpg.webp.webp, so no two files share an address.
 */
function addressName(name: string): string {
  for (const spelling of [name, name + WEBP]) {
    if (storedName(spelling) === name) return spelling;
  }
  return name + BARE + WEBP;
}

/** encodeURIComponent, and the marks that would end a CSS url(). */
function encodePart(part: string): string {
  return encodeURIComponent(part).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

/** The parts of a storage key, or null when it is not one we would have stored. */
function keyParts(key: string): string[] | null {
  if (!key || key.length > 1024) return null;
  const parts = key.split("/");
  // A control character has a code below 32, or 127; 92 is the backslash.
  const strange = (c: string) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127 || c.charCodeAt(0) === 92;
  const bad = (part: string) => !part || part === "." || part === ".." || [...part].some(strange);
  return parts.some(bad) ? null : parts;
}

/** The storage key in one of our storage URLs, or null for any other URL. */
export function storageKeyOf(url: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
  if (parsed.hostname !== PICTURE_HOST) return null;
  const parts = parsed.pathname.slice(1).split("/").map((part) => {
    try {
      return decodeURIComponent(part);
    } catch {
      return part; // a percent sign that is simply part of the name
    }
  });
  if (parts.some((part) => part.includes("/"))) return null;
  const key = parts.join("/");
  return keyParts(key) ? key : null;
}

/** Where the untouched file is. */
export function originalUrl(key: string): string {
  return `https://${PICTURE_HOST}/${key.split("/").map(encodePart).join("/")}`;
}

/** The address of a stored picture, or null when the URL is not one of ours or not a picture. */
export function pictureAddress(url: string, width?: number | null): string | null {
  const key = storageKeyOf(url);
  if (!key || !isPictureKey(key)) return null;
  const parts = key.split("/");
  parts.push(addressName(parts.pop()!));
  return `/img/${pictureWidth(width)}/${parts.map(encodePart).join("/")}`;
}

/** The storage key and width in an address (its path, still encoded), or null when there is no such address. */
export function readPictureAddress(path: string): { key: string; width: number } | null {
  const m = /^\/img\/([1-9]\d{0,3})\/(.+)$/.exec(path);
  if (!m) return null;
  const width = Number(m[1]);
  if (!(PICTURE_WIDTHS as readonly number[]).includes(width)) return null;
  let parts: string[];
  try {
    parts = m[2]!.split("/").map(decodeURIComponent);
  } catch {
    return null;
  }
  if (parts.some((part) => part.includes("/"))) return null;
  const name = storedName(parts.pop()!);
  if (!name) return null;
  const key = [...parts, name].join("/");
  return keyParts(key) && isPictureKey(key) ? { key, width } : null;
}

/**
 * The untouched file behind an address on a page: a new one, or an old
 * /api/img?url=... one, with or without the site in front. Null for anything
 * else, so a page only ever falls back to a real original.
 */
export function originalOfPicture(address: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(address, "https://regencivics.earth");
  } catch {
    return null;
  }
  if (parsed.pathname === "/api/img") {
    const key = storageKeyOf(parsed.searchParams.get("url") ?? "");
    return key ? originalUrl(key) : null;
  }
  const read = readPictureAddress(parsed.pathname);
  return read ? originalUrl(read.key) : null;
}
