import { describe, expect, it } from "vitest";
import { addressCheck } from "./_core/address-check";

const call = (headers: Record<string, string>) => {
  const sent = { headers: {} as Record<string, string>, body: undefined as unknown };
  addressCheck(
    { headers, ip: "10.0.0.1" } as never,
    { setHeader: (k: string, v: string) => { sent.headers[k] = v; }, json: (b: unknown) => { sent.body = b; } } as never,
  );
  return sent;
};

describe("the address check", () => {
  it("answers with the caller's own address headers and nothing else", () => {
    const { body, headers } = call({
      "cf-connecting-ip": "203.0.113.5",
      "x-real-ip": "203.0.113.5",
      "x-forwarded-for": "203.0.113.5, 198.51.100.7",
      cookie: "session=secret",
      authorization: "Bearer secret",
    });
    expect(body).toEqual({
      countedAs: "203.0.113.5",
      received: {
        "cf-connecting-ip": "203.0.113.5",
        "x-real-ip": "203.0.113.5",
        "x-forwarded-for": "203.0.113.5, 198.51.100.7",
        "x-envoy-external-address": null,
        "x-railway-edge": null,
      },
    });
    expect(JSON.stringify(body)).not.toContain("secret");
    expect(headers["Cache-Control"]).toBe("no-store");
  });
});
