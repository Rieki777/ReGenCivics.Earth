/**
 * What our pages may ask the browser for. A button that needs something this
 * header forbids fails for everybody, and only on the real site: "Use my
 * current location" did from the first version until 2026-12-24.
 */
import { execFileSync } from "node:child_process";
import type { Request, Response } from "express";
import { expect, it, vi } from "vitest";
import { securityHeadersMiddleware } from "./_core/security";

const headers = new Map<string, string>();
securityHeadersMiddleware({} as Request, { setHeader: (k: string, v: string) => void headers.set(k.toLowerCase(), v), removeHeader: () => {} } as unknown as Response, vi.fn());
const policy = headers.get("permissions-policy") ?? "";
const used = (pattern: string) => {
  try {
    return execFileSync("git", ["grep", "-lE", pattern, "--", "client/src"], { encoding: "utf8" }).split("\n").filter((f) => f && !/\.test\.tsx?$/.test(f));
  } catch {
    return [];
  }
};

it.each([
  ["geolocation", "navigator\\.geolocation\\.(getCurrentPosition|watchPosition)"],
  ["microphone", "getUserMedia\\(\\{ ?audio"],
])("%s is allowed for our own pages while they ask for it", (feature, pattern) => {
  expect(used(pattern).length).toBeGreaterThan(0);
  expect(policy).toContain(`${feature}=(self)`);
});

it("nobody may use the camera or ask for a payment", () => {
  expect(policy).toContain("camera=()");
  expect(policy).toContain("payment=()");
});
