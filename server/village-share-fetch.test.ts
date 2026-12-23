/**
 * The guarded fetcher for village documents (ADR-87, share-contract section 7,
 * OWASP A10). Every rule is checked here: the allow-listed origin, https only,
 * no IP literal, private addresses refused at connect time, every redirect
 * re-checked, one deadline, a body cap, and a non-200 answer never read.
 *
 * Most cases drive a fake transport so nothing leaves the machine. Two drive
 * Node's real https.request with a resolver that answers a private address, to
 * prove the refusal happens inside the socket's own lookup, before any connect.
 */
import { describe, expect, it } from "vitest";
import { EventEmitter } from "node:events";
import { Readable } from "node:stream";
import { isPrivateAddress } from "./_core/ssrf";
import { allowedUrl, fetchVillageJson, guardedLookup, type RequestFn } from "./lib/village-share-fetch";

const ORIGIN = "https://village.example";
const URL_OK = `${ORIGIN}/api/public/crowdpool/founding/share.json`;

type Route = { status: number; headers?: Record<string, string>; body?: Buffer[] | string; hang?: boolean };

/** A fake village transport. Records each URL asked for and whether a body was destroyed unread. */
function fake(routes: Record<string, Route>) {
  const asked: string[] = [];
  let destroyedUnread = 0;
  const request: RequestFn = ((url: URL, opts: any, onResponse: (res: any) => void) => {
    asked.push(url.href);
    const req = new EventEmitter() as any;
    req.destroy = () => {};
    opts.signal?.addEventListener("abort", () => req.emit("error", Object.assign(new Error("aborted"), { name: "AbortError" })));
    req.end = () => {
      const r = routes[url.href];
      if (!r) return setImmediate(() => req.emit("error", Object.assign(new Error("refused"), { code: "ECONNREFUSED" })));
      if (r.hang) return;
      const chunks = typeof r.body === "string" ? [Buffer.from(r.body)] : r.body ?? [];
      const res = Readable.from(chunks) as any;
      res.statusCode = r.status;
      res.headers = r.headers ?? {};
      const destroy = res.destroy.bind(res);
      res.destroy = (...a: any[]) => {
        if (r.status !== 200) destroyedUnread++;
        return destroy(...a);
      };
      setImmediate(() => onResponse(res));
    };
    return req;
  }) as any;
  return { request, asked, destroyedUnread: () => destroyedUnread };
}

describe("which URLs may be fetched", () => {
  it("only https on the linked origin, default port, no credentials, never an IP literal", () => {
    expect(allowedUrl(URL_OK, ORIGIN)?.href).toBe(URL_OK);
    for (const bad of [
      "http://village.example/x",
      "https://village.example:8443/x",
      "https://me:pw@village.example/x",
      "https://other.example/x",
      "https://village.example.evil.test/x",
      "https://127.0.0.1/x",
      "https://[::1]/x",
      "https://2130706433/x",
      "file:///etc/passwd",
      "not a url",
    ]) {
      expect(allowedUrl(bad, ORIGIN), bad).toBeNull();
    }
    // An IP-literal origin is refused even when it is the "linked" one.
    expect(allowedUrl("https://10.0.0.5/x", "https://10.0.0.5")).toBeNull();
  });
});

describe("private addresses", () => {
  it("refuses loopback, private, link-local, CGNAT and their IPv6 forms, hex-mapped included", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1", "::ffff:7f00:1", "::ffff:a9fe:a9fe", "not-an-ip"]) {
      expect(isPrivateAddress(ip), ip).toBe(true);
    }
    for (const ip of ["93.184.216.34", "2606:2800:220:1:248:1893:25c8:1946", "::ffff:5db8:d822"]) {
      expect(isPrivateAddress(ip), ip).toBe(false);
    }
  });

  it("refuses every spelling of the ranges the prefix tests missed (security review, 2026-12-22)", () => {
    for (const ip of [
      "fe81::1", "febf::1", "fec0::1", "feff::1", // all of link-local fe80::/10, and site-local fec0::/10
      "0:0:0:0:0:ffff:7f00:1", "0:0:0:0:0:ffff:127.0.0.1", "::ffff:0:7f00:1", "::ffff:0:10.0.0.1", // mapped in long form, SIIT
      "64:ff9b::7f00:1", "64:ff9b::169.254.169.254", "64:ff9b:1::1", // NAT64 to private, and local-use NAT64
      "2002:7f00:1::", "2002:a9fe:a9fe::1", // 6to4 of loopback and the metadata address
      "192.0.0.1", "198.18.0.1", "198.19.255.255", // IETF assignments, benchmarking
      "1::2::3", "12345::", // not addresses at all
    ]) {
      expect(isPrivateAddress(ip), ip).toBe(true);
    }
    // Control: the same forms carrying a public address stay dialable.
    for (const ip of ["64:ff9b::5db8:d822", "2002:5db8:d822::1", "0:0:0:0:0:ffff:5db8:d822", "198.20.0.1", "192.0.1.1"]) {
      expect(isPrivateAddress(ip), ip).toBe(false);
    }
  });

  it("the socket lookup refuses a name when any address it resolves to is private", async () => {
    const look = (records: Array<{ address: string; family: number }>, options: any = {}) =>
      new Promise<{ err: any; address?: any; family?: number }>((resolve) =>
        guardedLookup(async () => records)("village.example", options, (err: any, address?: any, family?: number) => resolve({ err, address, family })),
      );
    expect((await look([{ address: "127.0.0.1", family: 4 }])).err?.reason).toBe("address-refused");
    expect((await look([{ address: "93.184.216.34", family: 4 }, { address: "10.0.0.1", family: 4 }])).err?.reason).toBe("address-refused");
    expect(await look([{ address: "93.184.216.34", family: 4 }])).toMatchObject({ err: null, address: "93.184.216.34", family: 4 });
    expect(await look([{ address: "93.184.216.34", family: 4 }], { all: true })).toMatchObject({ err: null, address: [{ address: "93.184.216.34", family: 4 }] });
  });

  it("with Node's real https.request, a name that resolves to loopback is refused before any connect", async () => {
    for (const address of ["127.0.0.1", "169.254.169.254"]) {
      const r = await fetchVillageJson(URL_OK, ORIGIN, { resolve: async () => [{ address, family: 4 }], timeoutMs: 5000 });
      expect(r, address).toEqual({ kind: "failed", reason: "address-refused" });
    }
  });
});

describe("fetching", () => {
  it("returns parsed JSON for a 200", async () => {
    const f = fake({ [URL_OK]: { status: 200, body: '{"a":1}' } });
    expect(await fetchVillageJson(URL_OK, ORIGIN, { request: f.request })).toEqual({ kind: "json", body: { a: 1 } });
  });

  it("follows a redirect that stays on the linked origin, re-checking it", async () => {
    const next = `${ORIGIN}/v2/share.json`;
    const f = fake({ [URL_OK]: { status: 301, headers: { location: "/v2/share.json" } }, [next]: { status: 200, body: "{}" } });
    expect(await fetchVillageJson(URL_OK, ORIGIN, { request: f.request })).toEqual({ kind: "json", body: {} });
    expect(f.asked).toEqual([URL_OK, next]);
  });

  it("refuses a redirect to another host, to http, or to an address", async () => {
    for (const location of ["https://other.example/x", "http://village.example/x", "https://169.254.169.254/latest/meta-data", "https://village.example:444/x", "//other.example/x"]) {
      const f = fake({ [URL_OK]: { status: 302, headers: { location } } });
      expect(await fetchVillageJson(URL_OK, ORIGIN, { request: f.request }), location).toEqual({ kind: "failed", reason: "redirect-refused" });
      expect(f.asked).toEqual([URL_OK]);
    }
  });

  it("stops after three redirects", async () => {
    const loop = { status: 302, headers: { location: URL_OK } };
    const f = fake({ [URL_OK]: loop });
    expect(await fetchVillageJson(URL_OK, ORIGIN, { request: f.request })).toEqual({ kind: "failed", reason: "too-many-redirects" });
    expect(f.asked).toHaveLength(4);
  });

  it("cuts off a body over the cap, declared or streamed", async () => {
    const declared = fake({ [URL_OK]: { status: 200, headers: { "content-length": "300000" }, body: "{}" } });
    expect(await fetchVillageJson(URL_OK, ORIGIN, { request: declared.request })).toEqual({ kind: "failed", reason: "too-large" });
    const streamed = fake({ [URL_OK]: { status: 200, body: Array.from({ length: 5 }, () => Buffer.alloc(60 * 1024, 32)) } });
    expect(await fetchVillageJson(URL_OK, ORIGIN, { request: streamed.request })).toEqual({ kind: "failed", reason: "too-large" });
    // Control: the same bytes under the cap read fine.
    const under = fake({ [URL_OK]: { status: 200, body: [Buffer.from("{"), Buffer.alloc(200 * 1024, 32), Buffer.from("}")] } });
    expect(await fetchVillageJson(URL_OK, ORIGIN, { request: under.request })).toEqual({ kind: "json", body: {} });
  });

  it("gives up at the deadline", async () => {
    const f = fake({ [URL_OK]: { status: 200, hang: true } });
    expect(await fetchVillageJson(URL_OK, ORIGIN, { request: f.request, timeoutMs: 30 })).toEqual({ kind: "failed", reason: "timeout" });
  });

  it("answers a non-200 by status, without reading its body", async () => {
    const f = fake({ [URL_OK]: { status: 404, body: "x".repeat(1000) } });
    expect(await fetchVillageJson(URL_OK, ORIGIN, { request: f.request })).toEqual({ kind: "status", status: 404 });
    expect(f.destroyedUnread()).toBe(1);
  });

  it("calls an unreadable body not-json, and a refused connection network", async () => {
    expect(await fetchVillageJson(URL_OK, ORIGIN, { request: fake({ [URL_OK]: { status: 200, body: "<html>" } }).request })).toEqual({ kind: "failed", reason: "not-json" });
    expect(await fetchVillageJson(URL_OK, ORIGIN, { request: fake({}).request })).toEqual({ kind: "failed", reason: "network" });
  });

  it("never dials a URL off the allow-list", async () => {
    const f = fake({});
    expect(await fetchVillageJson("https://other.example/x", ORIGIN, { request: f.request })).toEqual({ kind: "failed", reason: "not-allowed" });
    expect(f.asked).toEqual([]);
  });
});
