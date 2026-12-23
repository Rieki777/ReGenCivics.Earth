/**
 * The guarded fetcher for village campaign documents (ADR-86, share-contract
 * section 7). The only code that dials a village.
 *
 * A server fetch of an address someone typed is the SSRF surface (OWASP A10),
 * so every rule is enforced here, on every hop, and none is left to the caller:
 *
 *  - ALLOW-LIST. A URL is fetched only when its origin is exactly the origin a
 *    hub admin linked (`allowedOrigin`). The fetcher never takes a host from a
 *    document, a header or a visitor.
 *  - https ONLY, default port, no credentials, and never an IP literal: Node
 *    skips the lookup below for a literal, so a literal could reach anything.
 *  - THE ADDRESS IS CHECKED AT CONNECT TIME. The socket's own DNS lookup is
 *    replaced by `guardedLookup`, which resolves the name and refuses the
 *    connection if ANY address is private, loopback, link-local or reserved
 *    (`isPrivateAddress`). The address that is checked is the address that is
 *    dialled, so a name that resolves somewhere public when checked and
 *    somewhere private when fetched (DNS rebinding) cannot slip between two
 *    lookups. `assertSafeExternalUrl` cannot promise that; this can.
 *  - REDIRECTS ARE FOLLOWED BY HAND, at most SHARE_FETCH_MAX_REDIRECTS, and
 *    each Location is re-checked by the same rules: it must stay https on the
 *    linked origin. A redirect anywhere else is refused, not followed.
 *  - ONE DEADLINE for the whole fetch, redirects included (10 seconds), and a
 *    body cap (256 KB) counted as the bytes arrive, so a slow or endless
 *    answer is cut off. A non-200 answer is never read at all.
 *  - Logs carry the link id at the caller, never the URL or the body.
 *
 * Pinned by server/village-share-fetch.test.ts.
 */
import https from "node:https";
import { promises as dnsPromises } from "node:dns";
import net from "node:net";
import type { ClientRequest, IncomingMessage, RequestOptions } from "node:http";
import { isPrivateAddress } from "../_core/ssrf";
import { SHARE_FETCH_MAX_BYTES, SHARE_FETCH_MAX_REDIRECTS, SHARE_FETCH_TIMEOUT_MS } from "@shared/villageShare";

export type VillageFetchFailure =
  | "not-allowed"
  | "address-refused"
  | "redirect-refused"
  | "too-many-redirects"
  | "timeout"
  | "too-large"
  | "not-json"
  | "network";

export type VillageFetchResult =
  | { kind: "json"; body: unknown }
  | { kind: "status"; status: number }
  | { kind: "failed"; reason: VillageFetchFailure };

export type Resolve = (hostname: string) => Promise<Array<{ address: string; family: number }>>;
export type RequestFn = (url: URL, options: RequestOptions, onResponse: (res: IncomingMessage) => void) => ClientRequest;

export interface VillageFetchDeps {
  resolve?: Resolve;
  request?: RequestFn;
  timeoutMs?: number;
  maxBytes?: number;
}

const defaultResolve: Resolve = (hostname) => dnsPromises.lookup(hostname, { all: true, verbatim: true });
const defaultRequest: RequestFn = (url, options, onResponse) => https.request(url, options, onResponse);

class FetchStop extends Error {
  constructor(readonly reason: VillageFetchFailure) {
    super(reason);
  }
}

/**
 * The URL, parsed, when it may be fetched for this link; null when it may not.
 * https, default port, no credentials, a named host, and exactly the linked origin.
 */
export function allowedUrl(raw: string | URL, allowedOrigin: string): URL | null {
  let u: URL;
  try {
    u = typeof raw === "string" ? new URL(raw) : new URL(raw.href);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || u.port || u.username || u.password) return null;
  if (net.isIP(u.hostname.replace(/^\[|\]$/g, ""))) return null;
  if (u.origin !== allowedOrigin) return null;
  return u;
}

/**
 * A socket lookup that refuses private addresses. Handed to the request as its
 * `lookup`, so the address checked is the address connected to. Answers both
 * the single-address and the `all: true` forms Node's connect may ask for.
 */
export function guardedLookup(resolve: Resolve) {
  return (hostname: string, options: any, callback?: any): void => {
    const cb = typeof options === "function" ? options : callback;
    const opts = typeof options === "object" && options ? options : {};
    resolve(hostname)
      .then((records) => {
        if (!records.length) throw Object.assign(new Error("no address"), { code: "ENOTFOUND" });
        if (records.some((r) => isPrivateAddress(r.address))) throw new FetchStop("address-refused");
        const family = opts.family === 4 || opts.family === 6 ? opts.family : 0;
        const usable = family ? records.filter((r) => r.family === family) : records;
        if (!usable.length) throw Object.assign(new Error("no address"), { code: "ENOTFOUND" });
        if (opts.all) cb(null, usable.map((r) => ({ address: r.address, family: r.family })));
        else cb(null, usable[0].address, usable[0].family);
      })
      .catch((err) => cb(err));
  };
}

type Hop = { status: number; location?: string; body?: string };

function oneHop(url: URL, request: RequestFn, lookup: ReturnType<typeof guardedLookup>, signal: AbortSignal, maxBytes: number): Promise<Hop> {
  return new Promise<Hop>((resolve, reject) => {
    let req: ClientRequest;
    const fail = (err: unknown) => {
      try {
        req?.destroy();
      } catch {
        /* already gone */
      }
      reject(err);
    };
    try {
      req = request(
        url,
        {
          method: "GET",
          // A fresh socket every time, so the guarded lookup runs every time.
          agent: false,
          lookup: lookup as any,
          signal,
          headers: { accept: "application/json", "user-agent": "ReGenCivicsHub/1.0 (+https://regencivics.earth)" },
        },
        (res) => {
          const status = res.statusCode ?? 0;
          if (status !== 200) {
            const location = status >= 300 && status < 400 ? res.headers.location : undefined;
            // Never read a body we will not use: a hostile server could stream forever.
            res.destroy();
            resolve({ status, location: typeof location === "string" ? location : undefined });
            return;
          }
          const declared = Number(res.headers["content-length"]);
          if (Number.isFinite(declared) && declared > maxBytes) {
            res.destroy();
            fail(new FetchStop("too-large"));
            return;
          }
          const chunks: Buffer[] = [];
          let size = 0;
          res.on("data", (chunk: Buffer) => {
            size += chunk.length;
            if (size > maxBytes) {
              res.destroy();
              fail(new FetchStop("too-large"));
              return;
            }
            chunks.push(chunk);
          });
          res.on("end", () => resolve({ status, body: Buffer.concat(chunks).toString("utf8") }));
          res.on("error", fail);
        },
      );
    } catch (err) {
      reject(err);
      return;
    }
    req.on("error", fail);
    req.end();
  });
}

/**
 * Fetch one JSON document from a linked village. Never throws: every outcome
 * is a value, so a village that misbehaves costs its own link a state change
 * and nothing else.
 */
export async function fetchVillageJson(rawUrl: string, allowedOrigin: string, deps: VillageFetchDeps = {}): Promise<VillageFetchResult> {
  const request = deps.request ?? defaultRequest;
  const lookup = guardedLookup(deps.resolve ?? defaultResolve);
  const maxBytes = deps.maxBytes ?? SHARE_FETCH_MAX_BYTES;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), deps.timeoutMs ?? SHARE_FETCH_TIMEOUT_MS);
  try {
    let url = allowedUrl(rawUrl, allowedOrigin);
    if (!url) return { kind: "failed", reason: "not-allowed" };
    for (let hop = 0; hop <= SHARE_FETCH_MAX_REDIRECTS; hop++) {
      const res = await oneHop(url, request, lookup, controller.signal, maxBytes);
      if (res.status >= 300 && res.status < 400 && res.location !== undefined) {
        let next: URL;
        try {
          next = new URL(res.location, url);
        } catch {
          return { kind: "failed", reason: "redirect-refused" };
        }
        const checked = allowedUrl(next, allowedOrigin);
        if (!checked) return { kind: "failed", reason: "redirect-refused" };
        url = checked;
        continue;
      }
      if (res.status !== 200) return { kind: "status", status: res.status };
      try {
        return { kind: "json", body: JSON.parse(res.body ?? "") };
      } catch {
        return { kind: "failed", reason: "not-json" };
      }
    }
    return { kind: "failed", reason: "too-many-redirects" };
  } catch (err: any) {
    if (err instanceof FetchStop) return { kind: "failed", reason: err.reason };
    if (controller.signal.aborted || err?.name === "AbortError" || err?.code === "ABORT_ERR") return { kind: "failed", reason: "timeout" };
    return { kind: "failed", reason: "network" };
  } finally {
    clearTimeout(timer);
  }
}
