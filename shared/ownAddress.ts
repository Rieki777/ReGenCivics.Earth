/**
 * Whether a stored address is a link to publish as a project's own.
 *
 * An application's website and video are free text. A value becomes a link
 * only when it already is a whole http or https URL with a public host name,
 * and only when it is the project's own: an address on a file-sharing service
 * (a shared folder, a photo album, a design tool's share link) is a file
 * somebody sent with the application, and is neither a website nor a video.
 *
 * Pure, so a project's page (server/lib/project-public-facts.ts) and the
 * public project feed (server/lib/public-projects.ts) decide alike.
 */

/** The stored length of both address columns (drizzle/schema.ts). */
const MAX_URL_LENGTH = 512;

/**
 * A stored address as a link to publish, or null.
 *
 * It passes only when it already is a whole http or https URL with a public
 * host name: no missing scheme, no spaces, no sign-in part, and a dotted host
 * that ends in letters. "None", "example.org", "https://none" and
 * "http://localhost:3000" all return null.
 */
export function publicHttpUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > MAX_URL_LENGTH) return null;
  if (!/^https?:\/\//i.test(trimmed) || /\s/.test(trimmed)) return null;
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (url.username || url.password) return null;
  if (!/^(?:[a-z0-9-]+\.)+(?:[a-z]{2,}|xn--[a-z0-9-]+)$/i.test(url.hostname)) return null;
  return url.href;
}

/**
 * Hosts where people share a file, a folder, an album or a design. An address
 * there, or on a host under one, is what somebody sent, and no project's own
 * site. A site a project publishes with one of these services has a host of
 * its own (a `canva.site` or `sites.google.com` address), and passes. The short
 * addresses these services hand out are here too: `canva.link` leads to a design
 * on canva.com.
 */
export const FILE_SHARE_HOSTS: readonly string[] = [
  "drive.google.com",
  "docs.google.com",
  "photos.google.com",
  "photos.app.goo.gl",
  "canva.com",
  "canva.link",
  "dropbox.com",
  "dropboxusercontent.com",
  "onedrive.live.com",
  "1drv.ms",
  "sharepoint.com",
  "icloud.com",
  "box.com",
  "wetransfer.com",
  "we.tl",
];

/** Whether a host name is one of FILE_SHARE_HOSTS, or under one. */
export function isFileShareHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  return FILE_SHARE_HOSTS.some((share) => host === share || host.endsWith(`.${share}`));
}

/** A stored address as the project's own link to publish: publicHttpUrl, and no file-sharing host. */
export function ownHttpUrl(raw: unknown): string | null {
  const url = publicHttpUrl(raw);
  return url && !isFileShareHost(new URL(url).hostname) ? url : null;
}
