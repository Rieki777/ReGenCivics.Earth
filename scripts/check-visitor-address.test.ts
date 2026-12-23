import { describe, expect, it } from "vitest";
import { clientIp } from "../server/_core/client-ip";
import { network, problems, type AddressAnswer } from "./check-visitor-address.mjs";

const ME = "198.51.100.7";
const RAILWAY = "152.233.39.33";

/** Straight to Railway: it writes the caller, then its own machine. */
const direct = (countedAs: string, me = ME): AddressAnswer => ({
  name: "direct",
  countedAs,
  received: { "x-forwarded-for": `${me}, ${RAILWAY}`, "cf-connecting-ip": null },
  throughCloudflare: false,
});
/** Through Cloudflare: Railway's caller is a Cloudflare machine. */
const hub = (countedAs: string, me = ME): AddressAnswer => ({
  name: "hub",
  countedAs,
  received: { "x-forwarded-for": `172.68.129.194, ${RAILWAY}`, "cf-connecting-ip": me },
  throughCloudflare: true,
});

describe("reading the live site's answers", () => {
  it("is happy when everyone is counted as themselves, and when Cloudflare turns a header away", () => {
    expect(problems([direct(ME), hub(ME), { name: "ours", refused: true }])).toEqual([]);
    expect(problems([hub("2605:59ca:3506:2e10::/64", "2605:59ca:3506:2e10:8d2f:aa01:7:9")])).toEqual([]);
  });

  it("says so when a shared machine is counted, however steady the answer", () => {
    expect(problems(Array.from({ length: 8 }, () => hub("172.68.129.194")))).toHaveLength(8);
    expect(problems(Array.from({ length: 8 }, () => direct(RAILWAY)))).toHaveLength(8);
    for (const nobody of ["unknown", "100.64.0.3", "10.0.0.4", "172.20.1.1"]) {
      expect(problems([direct(nobody)])[0]).toContain("nobody's own address");
    }
  });

  it("says so when a made-up address is believed", () => {
    expect(problems([direct(ME), direct("203.0.113.9")])[0]).toContain("made up");
  });

  it("does not blame the site when the caller's own address changes", () => {
    expect(problems([hub(ME), hub("2001:db8:1:2::/64", "2001:db8:1:2::5"), hub("198.51.100.90", "198.51.100.90")])).toEqual([]);
  });

  it("never passes on silence", () => {
    expect(problems([])).toEqual(["nothing was measured"]);
    expect(problems([{ name: "plain 1", error: "status 404" }])).toHaveLength(2);
    expect(problems([{ name: "ours", refused: true }])).toEqual(["nothing was measured"]);
    expect(problems([{ name: "old server", countedAs: ME }])[0]).toContain("can't be checked");
  });

  it("groups an IPv6 address the way the site does", () => {
    for (const ip of [ME, "2605:59ca:3506:2e10:8d2f:aa01:7:9", "2001:db8::1", "2001:db8:0:0:1::", "fe80:1::"]) {
      expect(network(ip)).toBe(clientIp({ headers: { "x-real-ip": ip }, ip: undefined }));
    }
  });
});
