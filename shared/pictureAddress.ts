/**
 * The address of a picture from our storage at one width (ADR-95):
 *
 *   https://assets.regencivics.earth/uploads/7/me.jpg  at 256
 *   -> /img/320/uploads/7/me.jpg.webp
 *
 * It ends in .webp, so Cloudflare keeps it at its edge without a rule. The
 * browser and the server both build it here, which is what lets the page the
 * server draws (ADR-89) and the app ask for the same file.
 *
 * A picture that ships with the site (client/public) has one too (ADR-98),
 * with a tilde where a stored one's name begins:
 *
 *   /images/roles/build.webp at 480 -> /img/480/~/images/roles/build.webp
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

/** Stands where a stored picture's name begins, for one of the site's own. */
const OWN = "~";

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

/** How every address in our storage begins. What a URL allows before it (spaces) is allowed here too. */
const OURS = /^\s*https?:[\\/]*assets\.regencivics\.earth/i;

/** The storage key in one of our storage URLs, or null for any other URL. */
export function storageKeyOf(url: string): string | null {
  // Most addresses asked about aren't ours, and reading one in full takes a
  // phone long enough to notice: 50 ms of every page's start (2026-12-25).
  if (!OURS.test(url)) return null;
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
  if (parts[0] === OWN) return null; // nothing is stored there, and the address would mean another picture
  parts.push(addressName(parts.pop()!));
  return `/img/${pictureWidth(width)}/${parts.map(encodePart).join("/")}`;
}

/** Photos and paintings. Not a drawing (.svg), which fits any size, nor a .gif, which would stop moving. */
const OWN_PICTURE = /[^/]\.(?:webp|jpe?g|png)$/i;

/** The address of one of the site's own pictures, from its path on the site, or null for any other address. */
export function ownPictureAddress(path: string, width: number): string | null {
  if (!path.startsWith("/") || /^\/(?:\/|img\/|api\/)/.test(path)) return null;
  const [file = "", version] = path.split(/\?(.*)/s);
  let key: string;
  try {
    key = decodeURIComponent(file.slice(1));
  } catch {
    return null;
  }
  if (!OWN_PICTURE.test(key) || !keyParts(key)) return null;
  const parts = key.split("/");
  parts.push(addressName(parts.pop()!));
  // "?v=2" says the file changed under its old name, so it stays: it makes this a new address as well.
  return `/img/${pictureWidth(width)}/${OWN}/${parts.map(encodePart).join("/")}${version ? `?${version}` : ""}`;
}

/** Where one of the site's own pictures is, untouched. */
export function ownPath(file: string): string {
  return `/${file.split("/").map(encodePart).join("/")}`;
}

/**
 * What an address (its path, still encoded) asks for: a stored picture by its
 * key, or one of the site's own by its file, at a width. Null when there is no
 * such address.
 */
export function readPictureAddress(path: string): ({ key: string } | { file: string }) & { width: number } | null {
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
  if (parts[0] === OWN) {
    const file = [...parts.slice(1), name].join("/");
    return keyParts(file) && OWN_PICTURE.test(file) ? { file, width } : null;
  }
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
  if (!read) return null;
  return "key" in read ? originalUrl(read.key) : ownPath(read.file) + parsed.search;
}

/** A picture at a width, from storage or from this site. Anything else comes back as it is (client/src/lib/utils.ts, cdnImg). */
export function sizedPicture(url: string, width?: number): string {
  return pictureAddress(url, width) ?? (width ? ownPictureAddress(url, width) : null) ?? url;
}

/**
 * How wide a picture is drawn on a phone (up to 767 pixels) and on anything
 * wider, as CSS lengths. One that is cropped to fill its box (object-cover) can
 * be drawn wider than the box: as wide as the box's height asks for.
 */
export type Drawn = { phone: string; computer: string };

/** The `sizes` of an <img>. A phone with three dots to a pixel gets two: nobody sees the third in a photo. */
export function sizesFor({ phone, computer }: Drawn): string {
  return `(max-width: 767px) and (min-resolution: 2.5dppx) calc(${phone} * 0.6), (max-width: 767px) ${phone}, ${computer}`;
}

/** From a phone's half-width card to a large screen. */
const WIDTHS_ON_OFFER = [320, 480, 800, 1200, 1600] as const;

/**
 * One of our pictures at every width a screen may need, to spread on an <img>:
 *
 *   <img {...pictureSet("/images/roles/build.webp", { phone: "100vw", computer: "380px" })} alt="" className="w-full" />
 *
 * The browser takes the file that fits. Before (2026-12-24) every screen got
 * the largest: /ship sent a phone 9 MB of pictures and /team 6.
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
  if (sizedPicture(original, 800) === original) return { src: url };
  return {
    // For a browser that doesn't read srcset.
    src: sizedPicture(original, widths[(widths.length - 1) >> 1]!),
    srcSet: widths.map((w) => `${sizedPicture(original, w)} ${w}w`).join(", "),
    sizes: sizesFor(drawn),
  };
}
