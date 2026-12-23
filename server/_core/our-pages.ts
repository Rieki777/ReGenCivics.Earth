/**
 * Does a request come from one of our own pages?
 *
 * A browser sends a signed-in person's cookie along whoever's page the request
 * started on, so a change has to come from a page of ours. The browser says
 * where a request started (Origin, or Sec-Fetch-Site), and a page can't write
 * that itself. The cookie's SameSite=Lax stops most of this already; this is
 * the second lock, and it also tells our own pages from those of another app
 * on a subdomain.
 *
 * Every address this server answers (the hub, CORE, United Planet) calls the
 * API at its own host, so "ours" means: the page's host is the host being
 * asked. No list to keep up.
 *
 * A request without either header comes from no browser page: a scheduled job,
 * a webhook, a script. Those carry no cookie and prove themselves elsewhere.
 */
type Headers = Record<string, string | string[] | undefined>;

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value)?.trim().toLowerCase();
/** A host as an address shows it: without the port everyone leaves out. */
const bare = (host: string | undefined) => host?.replace(/:(?:80|443)$/, "");

export function fromAnotherSite(headers: Headers): boolean {
  const origin = one(headers.origin);
  if (!origin) return one(headers["sec-fetch-site"]) === "cross-site";
  let page: string;
  try {
    page = bare(new URL(origin).host)!;
  } catch {
    // "null": a sandboxed frame, or a page that hides where it is.
    return true;
  }
  return page !== bare(one(headers.host)) && page !== bare(one(headers["x-forwarded-host"]));
}
