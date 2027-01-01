/**
 * The church's own robots.txt and sitemap.xml.
 *
 * The church's host answered both with the hub's files until 2026-12-31, so
 * it gave 156 hub addresses as its sitemap and none of its own. Both are
 * built once, when this module loads, from constants alone: every address is
 * CORE_SITE_URL and a path from the church's list of pages
 * (server/_core/core-crawler.ts).
 *
 * What the two files keep, each point held by server/coreMachineFiles.test.ts:
 * - The sitemap lists the pages that have words for a crawler. The page a
 *   person comes to after giving and the Stewards' reconciliation page have
 *   none there, and are left out.
 * - robots.txt closes no page, and names neither of those two. It closes only
 *   the hand-off to another company's sign-in page, as the hub's file does:
 *   the reconciliation page sends a signed-out reader there by itself.
 * - Each address is the one the page itself names as its own.
 */
import { CORE_SITE_URL } from "@shared/villageOsOffer";
import { CORE_PAGES } from "../_core/core-crawler";

/** Every church page a crawler is invited to read, in the order of the church's own list. */
export function corePublicPaths(): string[] {
  return Object.keys(CORE_PAGES);
}

/** A page's address as its canonical link gives it: the site's own for the home page, and the path after it for any other. */
const addressOf = (path: string): string => (path === "/" ? CORE_SITE_URL : `${CORE_SITE_URL}${path}`);

/**
 * One group for every crawler, every page open, and the church's own sitemap.
 * The closed line goes first, for a crawler that stops at the first rule that
 * matches.
 */
export const CORE_ROBOTS: string = [
  "User-agent: *",
  "Disallow: /api/oauth/",
  "Allow: /",
  "",
  `Sitemap: ${CORE_SITE_URL}/sitemap.xml`,
  "",
].join("\n");

/** One entry for each page, with no date: no page here has a real date of change to give. */
export const CORE_SITEMAP: string = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ...corePublicPaths().map((path) => `  <url><loc>${addressOf(path)}</loc></url>`),
  "</urlset>",
  "",
].join("\n");
