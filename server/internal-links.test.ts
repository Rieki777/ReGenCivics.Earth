/**
 * Every address the site writes for its own pages leads to one. A member's
 * forum page linked its posts to /community/p/<id>, an address no route ever
 * had, so each one opened "not found" (the member walk, 2026-12-23). The first
 * version read only links written as links, in the client. Campaigns found in
 * the search, the ship quest's threads and the button in a role's invitation
 * letter are put together elsewhere and led nowhere too (the review of the same
 * day), so this reads the server and shared code as well.
 *
 * Two readings: href, to, navigate and setLocation with a string or a template,
 * and every template that is an address with something filled in, whatever it
 * is for. What fills a ${...} is taken to be there.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { matchesAppRoute } from "../shared/appRoutes";
import { redirectFor } from "../shared/redirects";
import { isUpBasePath } from "../shared/upRoutes";

const ROOT = join(__dirname, "..");
const PLACES = ["client/src", "server", "shared"];
const LINK = /(?:\bhref=|\bto=|\bhref:\s*|\bnavigate\(|\bsetLocation\()\{?(["'`])(\/[^"'`\n]*)\1/g;
/** `/campaign/${id}`, also behind an origin: `${APP_URL}/campaign/${id}`. */
const ADDRESS = /`(?:\$\{[^}`]*\})?(\/[a-z][^`\s]*)`/g;

/**
 * The /embed page and its widgets, read from the handlers in
 * server/routes/embed.ts. Any other address under /embed answers 404. An
 * address under /.well-known is known here by a file placed at that path in
 * client/public, which the check below finds.
 */
const WIDGETS = [...readFileSync(join(ROOT, "server", "routes", "embed.ts"), "utf8").matchAll(/\bapp\.get\(\s*"(\/embed[^"]*)"/g)].map(
  (m) => new RegExp(`^${m[1]!.replace(/:[A-Za-z]+/g, "[^/]+")}$`),
);

/** Answered by the server or a file, or an app of its own with its own routes. */
const elsewhere = (path: string) =>
  path.startsWith("/api/") || path.startsWith("//") || isUpBasePath(path) || existsSync(join(ROOT, "client", "public", path)) || WIDGETS.some((widget) => widget.test(path)) || /\.(xml|txt|ics|pdf|json|png|webp|jpg|svg)$/.test(path);

/** Templates that look like one of our pages and are something else. */
const NOT_OURS = [
  /^server\/lib\/github-governance\.ts: \/repos\//, // GitHub's API
  /^shared\/villageOsOffer\.ts: \/(releases|blob)\//, // the Village OS repository
  /^client\/src\/pages\/ship\/ShipCrewListAction\.tsx: \/ship\/crew-list\/\$\{mode\}$/, // confirm or unsubscribe, both pages
];
/** Files the server answers with, never pages. */
const isFile = (path: string) => /^\/(storage|img|images|fonts|assets)\//.test(path);

describe("links inside the site", () => {
  it("all lead to a page", () => {
    const lost = PLACES.flatMap((place) => readdirSync(join(ROOT, place), { recursive: true }).map((f) => `${place}/${String(f).split("\\").join("/")}`))
      // United Planet and the church have routes of their own.
      .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f) && !/(\/pages\/(up|core)\/|\/components\/core\/|\/up[A-Z]\w*\.ts$|\/(up|core)-crawler\.ts$)/.test(f))
      .flatMap((f) => {
        const text = readFileSync(join(ROOT, f), "utf8");
        const links = [...text.matchAll(LINK)].map((m) => m[2]!);
        const addresses = [...text.matchAll(ADDRESS)].map((m) => m[1]!).filter((path) => path.includes("${"));
        return [...new Set([...links, ...addresses])].flatMap((written) => {
          const path = written.replace(/\$\{[^}]*\}/g, "1").replace(/[?#].*$/, "").replace(/(.)\/$/, "$1");
          const found = elsewhere(path) || isFile(path) || matchesAppRoute(path) || redirectFor(path) || NOT_OURS.some((known) => known.test(`${f}: ${written}`));
          return found ? [] : [`${f}: ${written}`];
        });
      });
    expect(lost).toEqual([]);
  }, 60_000);
});
