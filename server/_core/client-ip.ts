/**
 * The visitor's address, for rate limits and failure blockers.
 *
 * Every request reaches this server through Railway's proxy, and some come
 * through Cloudflare before that. Under `trust proxy` 1 Express resolves
 * req.ip to the last X-Forwarded-For entry, which is one of a few Railway
 * machines shared by every caller. Keying a limit or a failure blocker on it
 * puts everybody on one counter, so one person's failed attempts can lock
 * everyone out.
 *
 * Railway writes X-Real-IP itself on every request and replaces whatever the
 * caller sent. Measured on 2026-12-23 with /api/address-check, through
 * Cloudflare and straight to Railway, it was the visitor every time. It is the
 * only address header read here: the others can hold a caller's own words.
 * Railway's docs name the header and don't promise the rest, so measure again
 * after changing anything in front of the site:
 *
 *   node scripts/check-visitor-address.mjs
 *
 * An IPv6 visitor is counted by network (the first four groups, a /64). One
 * home or phone holds a whole network and moves between its addresses, so a
 * single address says little about who is calling. A conference room, a school
 * or a privacy relay shares one network too, as they share one IPv4 address, so
 * a limit counted here has to leave room for a crowd.
 *
 * With no X-Real-IP (local dev, tests) req.ip is used.
 */
import { isIP } from "node:net";
import type { Request } from "express";

type IpSource = Pick<Request, "headers" | "ip"> & { socket?: { remoteAddress?: string } };

/** An IPv4 address as it is, an IPv6 one as its /64, or null for anything else. */
function countable(value: string | undefined): string | null {
  const ip = value?.trim().replace(/%.*$/, "");
  if (!ip) return null;
  const family = isIP(ip);
  if (family === 4) return ip;
  if (family !== 6) return null;

  // The URL parser gives one spelling: lowercase, no leading zeros, and the
  // longest run of zeros as "::".
  const [head, tail] = new URL(`http://[${ip}]`).hostname.slice(1, -1).split("::");
  const front = head ? head.split(":") : [];
  const back = tail ? tail.split(":") : [];
  const groups = tail === undefined ? front : [...front, ...Array(8 - front.length - back.length).fill("0"), ...back];

  // ::ffff:203.0.113.5 is an IPv4 visitor.
  if (groups.slice(0, 5).every((g) => g === "0") && groups[5] === "ffff") {
    const [high, low] = [parseInt(groups[6], 16), parseInt(groups[7], 16)];
    return `${high >> 8}.${high & 255}.${low >> 8}.${low & 255}`;
  }
  return `${groups.slice(0, 4).join(":")}::/64`;
}

export function clientIp(req: IpSource): string {
  const reported = req.headers?.["x-real-ip"];
  return (
    countable(Array.isArray(reported) ? undefined : reported) ??
    countable(req.ip) ??
    countable(req.socket?.remoteAddress) ??
    "unknown"
  );
}
