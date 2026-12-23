import { describe, expect, it } from "vitest";
import { postLoginRedirect } from "./_core/upRedirect";
import { httpsOriginOrEmpty } from "./_core/env";
import { isUpHostname, matchesUpRoute, upAppPath } from "@shared/upRoutes";

const UP = "https://up.regencivics.earth";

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
