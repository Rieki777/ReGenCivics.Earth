import { describe, expect, it } from "vitest";
import { postLoginRedirect } from "./_core/upRedirect";
import { httpsOriginOrEmpty } from "./_core/env";
import { normalizeReturnTo } from "@shared/oauthReturnTo";
import { isUpHostname, matchesUpRoute, upAppPath } from "@shared/upRoutes";

const UP = "https://up.regencivics.earth";
const CHURCH = "https://core.regencivics.earth";

describe("postLoginRedirect", () => {
  it("leaves every path alone when no UP origin is set", () => {
    expect(postLoginRedirect("/up/passport", "/", "")).toBe("/up/passport");
    expect(postLoginRedirect(null, "/profile", "")).toBe("/profile");
  });
  it("sends UP paths to the UP host when it is set", () => {
    expect(postLoginRedirect("/up/passport", "/", UP)).toBe(`${UP}/passport`);
    expect(postLoginRedirect("/up", "/", UP)).toBe(`${UP}/`);
    expect(postLoginRedirect("/up/upgrades/x?y=1#z", "/", UP)).toBe(`${UP}/upgrades/x?y=1#z`);
    expect(postLoginRedirect("/up?x=1", "/", UP)).toBe(`${UP}/?x=1`);
  });
  it("never moves a hub path", () => {
    expect(postLoginRedirect("/upgrades", "/", UP)).toBe("/upgrades");
    expect(postLoginRedirect("/profile", "/", UP)).toBe("/profile");
    expect(postLoginRedirect(null, "/", UP)).toBe("/");
  });
});

describe("postLoginRedirect, for the church's site", () => {
  it("sends its pages to its host, whether or not United Planet has one", () => {
    for (const up of ["", UP]) {
      expect(postLoginRedirect("/church/donate/reconciliation", "/", up)).toBe(`${CHURCH}/donate/reconciliation`);
      expect(postLoginRedirect("/church/donate?x=1#y", "/", up)).toBe(`${CHURCH}/donate?x=1#y`);
      expect(postLoginRedirect("/church", "/", up)).toBe(`${CHURCH}/`);
      expect(postLoginRedirect("/church?x=1", "/", up)).toBe(`${CHURCH}/?x=1`);
    }
  });

  it("leaves paths that only look like it on the hub", () => {
    for (const path of ["/churches", "/church.evil.example", "/church@evil.example", "/donate/reconciliation"]) {
      expect(postLoginRedirect(path, "/", UP)).toBe(path);
    }
  });
});

describe("a hostile return address", () => {
  const OURS = ["https://regencivics.earth", UP, CHURCH];
  const HOSTILE = [
    "//evil.example",
    "///evil.example",
    "https://evil.example",
    "https://core.regencivics.earth.evil.example",
    "https://core.regencivics.earth@evil.example",
    "/\\evil.example",
    "/%5Cevil.example",
    "/%2F%2Fevil.example",
    "/%2Fevil.example",
    "/%252F%252Fevil.example",
    "/%09/evil.example",
    "@evil.example",
    ".evil.example",
    ":pw@evil.example/",
    "/@evil.example",
    "/../..//evil.example",
    "/x/../..//evil.example",
  ];

  it("never leaves our own hosts, bare or behind a base", () => {
    for (const base of ["", "/up", "/church"]) {
      for (const value of HOSTILE) {
        const raw = base + value;
        // As oauth.ts does it: normalized first. Then as if that had been missed.
        const landed = [postLoginRedirect(normalizeReturnTo(raw), "/", UP)];
        if (base) landed.push(postLoginRedirect(raw, "/", UP));
        for (const place of landed) {
          const url = new URL(place, "https://regencivics.earth");
          expect(OURS, `${raw} went to ${place}`).toContain(url.origin);
          expect(url.username + url.password, raw).toBe("");
        }
      }
    }
  });

  it("can't reach a server endpoint by way of a base", () => {
    for (const path of ["/api/auth/email/verify?x=1", "/API/oauth/google", "/%61pi/oauth/google", "/storage/x"]) {
      expect(postLoginRedirect(normalizeReturnTo("/church" + path), "/", UP)).toBe(`${CHURCH}/`);
      expect(postLoginRedirect(normalizeReturnTo("/up" + path), "/", UP)).toBe(`${UP}/`);
    }
  });
});

describe("httpsOriginOrEmpty", () => {
  it("accepts a bare https origin", () => {
    expect(httpsOriginOrEmpty("https://up.regencivics.earth")).toBe(UP);
    expect(httpsOriginOrEmpty("https://up.regencivics.earth/")).toBe(UP);
  });
  it("refuses anything else", () => {
    expect(httpsOriginOrEmpty(undefined)).toBe("");
    expect(httpsOriginOrEmpty("")).toBe("");
    expect(httpsOriginOrEmpty("http://up.regencivics.earth")).toBe("");
    expect(httpsOriginOrEmpty("https://up.regencivics.earth/path")).toBe("");
    expect(httpsOriginOrEmpty("https://user:pw@up.regencivics.earth")).toBe("");
    expect(httpsOriginOrEmpty("javascript:alert(1)")).toBe("");
  });
});

describe("UP routes", () => {
  it("knows the UP host", () => {
    expect(isUpHostname("up.regencivics.earth")).toBe(true);
    expect(isUpHostname("up.localhost:3000")).toBe(true);
    expect(isUpHostname("regencivics.earth")).toBe(false);
    expect(isUpHostname("upgrade.example")).toBe(false);
  });
  it("finds the app path by host or by /up", () => {
    expect(upAppPath("up.regencivics.earth", "/quests/nutritious-food")).toBe("/quests/nutritious-food");
    expect(upAppPath("regencivics.earth", "/up/quests/nutritious-food")).toBe("/quests/nutritious-food");
    expect(upAppPath("regencivics.earth", "/up")).toBe("/");
    expect(upAppPath("regencivics.earth", "/upgrades")).toBeNull();
    expect(upAppPath("regencivics.earth", "/quest")).toBeNull();
  });
  it("matches only real UP pages", () => {
    expect(matchesUpRoute("/")).toBe(true);
    expect(matchesUpRoute("/quests/nutritious-food")).toBe(true);
    expect(matchesUpRoute("/upgrades/a-b")).toBe(true);
    expect(matchesUpRoute("/nope")).toBe(false);
    expect(matchesUpRoute("/quests/a/b")).toBe(false);
  });
});
