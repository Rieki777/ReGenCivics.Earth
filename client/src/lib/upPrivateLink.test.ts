// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const TOKEN = "a".repeat(43);
const HOUR = 60 * 60 * 1000;
type Links = typeof import("./upPrivateLink");

/** A new tab: nothing in memory or sessionStorage, the same localStorage. */
async function newTab(): Promise<Links> {
  vi.resetModules();
  sessionStorage.clear();
  return import("./upPrivateLink");
}

async function openInvitation(token = TOKEN): Promise<Links> {
  const links = await newTab();
  window.history.replaceState(null, "", `/council-invitation#${token}`);
  links.captureUpPrivateLink();
  return links;
}

// The first import can take seconds on a busy machine.
describe("United Planet's private links", { timeout: 30_000 }, () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-22T12:00:00Z"));
    localStorage.clear();
    sessionStorage.clear();
  });
  afterEach(() => vi.useRealTimers());

  it("takes the token out of the address and keeps it in this tab only", async () => {
    const links = await openInvitation();
    expect(window.location.hash).toBe("");
    expect(links.readUpPrivateLink("council")).toBe(TOKEN);
    expect(localStorage.length).toBe(0);
  });

  it("shows nothing to the next person on a shared device", async () => {
    await openInvitation();
    expect((await newTab()).readUpPrivateLink("council")).toBeNull();
  });

  it("follows someone who goes to sign in, into the tab their email opens, once", async () => {
    (await openInvitation()).carryUpPrivateLink("council");
    expect((await newTab()).readUpPrivateLink("council")).toBe(TOKEN);
    expect((await newTab()).readUpPrivateLink("council")).toBeNull();
  });

  it("lapses an hour after they left to sign in", async () => {
    (await openInvitation()).carryUpPrivateLink("council");
    vi.setSystemTime(Date.now() + HOUR);
    expect((await newTab()).readUpPrivateLink("council")).toBeNull();
    expect(localStorage.length).toBe(0);
  });

  it("leaves nothing behind once it is answered", async () => {
    const links = await openInvitation();
    links.carryUpPrivateLink("council");
    links.forgetUpPrivateLink("council");
    expect(links.readUpPrivateLink("council")).toBeNull();
    expect(localStorage.length + sessionStorage.length).toBe(0);
  });

  it("drops an older invitation when a new one is opened", async () => {
    (await openInvitation()).carryUpPrivateLink("council");
    const links = await openInvitation("b".repeat(43));
    expect(links.readUpPrivateLink("council")).toBe("b".repeat(43));
    expect(localStorage.length).toBe(0);
  });

  it("ignores a stored value it can't read", async () => {
    localStorage.setItem("up-council-link", TOKEN);
    expect((await newTab()).readUpPrivateLink("council")).toBeNull();
  });
});
