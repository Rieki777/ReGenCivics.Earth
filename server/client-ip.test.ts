/**
 * clientIp: the visitor's address for limits and failure blockers.
 *
 * On production req.ip is a shared proxy address, the same few for every
 * caller, so a limit keyed on it is one counter for the whole site. Railway
 * writes X-Real-IP itself on every request, and that is the visitor.
 */
import express from "express";
import type { AddressInfo } from "node:net";
import { describe, it, expect } from "vitest";
import { clientIp } from "./_core/client-ip";
import { getClientIp } from "./rate-limit";

const PROXY = "84.17.44.226";
const req = (headers: Record<string, string | string[] | undefined>, ip?: string) =>
  ({ headers, ip, socket: { remoteAddress: "10.0.0.9" } }) as never;

describe("clientIp", () => {
  it("reads the address Railway reports", () => {
    expect(clientIp(req({ "x-real-ip": "179.64.117.159" }, PROXY))).toBe("179.64.117.159");
  });

  it("two visitors behind the same proxy get two different keys", () => {
    const a = clientIp(req({ "x-real-ip": "203.0.113.5" }, PROXY));
    const b = clientIp(req({ "x-real-ip": "198.51.100.7" }, PROXY));
    expect(a).not.toBe(b);
  });

  it("takes no address from a header a caller can write", () => {
    for (const name of ["cf-connecting-ip", "x-forwarded-for", "x-envoy-external-address", "true-client-ip", "forwarded"]) {
      expect(clientIp(req({ [name]: "9.9.9.9", "x-real-ip": "203.0.113.5" }, PROXY)), name).toBe("203.0.113.5");
      expect(clientIp(req({ [name]: "9.9.9.9" }, PROXY)), name).toBe(PROXY);
    }
  });

  it("falls back to req.ip when the header is not one plain address", () => {
    for (const value of ["not-an-ip", "1.2.3.4, 5.6.7.8", "", " ", "1.2.3.4:443", "[2001:db8::1]"]) {
      expect(clientIp(req({ "x-real-ip": value }, PROXY)), value).toBe(PROXY);
    }
    expect(clientIp(req({ "x-real-ip": ["203.0.113.5", "198.51.100.7"] }, PROXY))).toBe(PROXY);
  });

  it("trims whitespace", () => {
    expect(clientIp(req({ "x-real-ip": "  203.0.113.5 " }, PROXY))).toBe("203.0.113.5");
  });

  it("counts an IPv6 visitor by their network, however the address is written", () => {
    const home = "2605:59ca:3506:2e10::/64";
    for (const ip of [
      "2605:59ca:3506:2e10:7cfb:2865:a935:76b3",
      "2605:59CA:3506:2E10::1",
      "2605:59ca:3506:2e10:0:0:0:0",
    ]) {
      expect(clientIp(req({ "x-real-ip": ip }, PROXY)), ip).toBe(home);
    }
    expect(clientIp(req({ "x-real-ip": "2605:59ca:3506:2e11::1" }, PROXY))).toBe("2605:59ca:3506:2e11::/64");
    expect(clientIp(req({ "x-real-ip": "2001:db8::1" }, PROXY))).toBe("2001:db8:0:0::/64");
    expect(clientIp(req({ "x-real-ip": "2001:0db8:0000:0000:1::1" }, PROXY))).toBe("2001:db8:0:0::/64");
    expect(clientIp(req({ "x-real-ip": "fe80::1%eth0" }, PROXY))).toBe("fe80:0:0:0::/64");
  });

  it("knows an IPv4 address in IPv6 clothing", () => {
    expect(clientIp(req({ "x-real-ip": "::ffff:203.0.113.5" }, PROXY))).toBe("203.0.113.5");
    expect(clientIp(req({ "x-real-ip": "::FFFF:cb00:7105" }, PROXY))).toBe("203.0.113.5");
    expect(clientIp(req({}, "::ffff:127.0.0.1"))).toBe("127.0.0.1");
  });

  it("falls back to the socket address, then to 'unknown'", () => {
    expect(clientIp(req({}, undefined))).toBe("10.0.0.9");
    expect(clientIp({ headers: {} } as never)).toBe("unknown");
  });

  it("the tRPC limiter reads the same helper", () => {
    expect(getClientIp(req({ "x-real-ip": "203.0.113.5" }, PROXY) as never)).toBe("203.0.113.5");
  });

  // The requests of 2026-12-23, as they reached the server (address changed to
  // a documentation one): through Cloudflare, and straight to Railway.
  it.each([
    ["through Cloudflare", { "cf-connecting-ip": "203.0.113.5", "x-real-ip": "203.0.113.5", "x-forwarded-for": "172.68.129.194, 152.233.39.33" }],
    ["straight to Railway", { "x-real-ip": "203.0.113.5", "x-forwarded-for": "203.0.113.5, 84.17.44.226" }],
    ["straight to Railway, with headers of the caller's own", { "cf-connecting-ip": "198.51.100.9", "x-real-ip": "203.0.113.5", "x-forwarded-for": "203.0.113.5, 84.17.44.229" }],
  ])("finds the visitor in a real request %s", async (_name, headers) => {
    const app = express();
    app.set("trust proxy", 1);
    app.get("/", (r, res) => void res.json(clientIp(r)));
    const server = app.listen(0);
    try {
      const { port } = server.address() as AddressInfo;
      const answer = await fetch(`http://127.0.0.1:${port}/`, { headers: headers as Record<string, string> });
      expect(await answer.json()).toBe("203.0.113.5");
    } finally {
      server.close();
    }
  });
});
