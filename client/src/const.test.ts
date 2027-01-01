/**
 * getGoogleLoginUrl carries the page to come back to through the OAuth state.
 * A section link (#your-contributions) is part of that page, query string or
 * not, and a secret in the query never rides along.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { getAppleLoginUrl, getGoogleLoginUrl } from "./const";

function returnToOf(href: string): string | null {
  return new URL(href, "https://regencivics.earth").searchParams.get("returnTo");
}

describe("getGoogleLoginUrl", () => {
  it("keeps the hash on a path with a query string", () => {
    expect(returnToOf(getGoogleLoginUrl("/project/hill-farm?campaign=3#your-contributions"))).toBe(
      "/project/hill-farm?campaign=3#your-contributions",
    );
  });

  it("keeps the hash on a path without a query string", () => {
    expect(returnToOf(getGoogleLoginUrl("/project/hill-farm#needs"))).toBe("/project/hill-farm#needs");
  });

  it("still strips a stale error parameter and keeps the hash", () => {
    expect(returnToOf(getGoogleLoginUrl("/project/hill-farm?campaign=3&error=auth_failed#needs"))).toBe(
      "/project/hill-farm?campaign=3#needs",
    );
  });

  it("never carries a secret query parameter", () => {
    expect(returnToOf(getGoogleLoginUrl("/blog/post?preview=secret#top"))).toBe("/blog/post#top");
  });

  it("carries nothing for a server endpoint", () => {
    expect(getGoogleLoginUrl("/api/auth/email/verify?token=x")).toBe("/api/oauth/google");
  });
});

describe("on the church's site", () => {
  const at = (href: string) => vi.stubGlobal("window", { location: new URL(href) });
  afterEach(() => vi.unstubAllGlobals());

  it("marks the page as the church's, for Google and for Apple", () => {
    at("https://core.regencivics.earth/donate/reconciliation");
    for (const url of [getGoogleLoginUrl, getAppleLoginUrl]) {
      expect(returnToOf(url())).toBe("/church/donate/reconciliation");
      // main.tsx names the page itself when a read answers "please sign in".
      expect(returnToOf(url("/donate/reconciliation?year=2026"))).toBe("/church/donate/reconciliation?year=2026");
      expect(returnToOf(url(null))).toBeNull();
    }
  });

  it("goes back to the church's home from its home, and from an address it can't carry", () => {
    at("https://core.regencivics.earth/");
    expect(returnToOf(getGoogleLoginUrl())).toBe("/church/");
    expect(returnToOf(getGoogleLoginUrl("//evil.example"))).toBe("/church/");
  });

  it("only at the church's exact address", () => {
    for (const host of [
      "https://regencivics.earth",
      "https://up.regencivics.earth",
      "https://core.regencivics.earth.evil.example",
      "https://core.evil.example",
      "http://core.localhost:3000",
    ]) {
      at(host + "/donate/reconciliation");
      expect(returnToOf(getGoogleLoginUrl())).toBe("/donate/reconciliation");
    }
  });
});
