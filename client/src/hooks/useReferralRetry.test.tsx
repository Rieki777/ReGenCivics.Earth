/**
 * A hall full of people opens one invite link and some of them are asked to
 * wait. Their visit is sent again after the wait, on this page or the next one
 * they open, and it is written once. The sign-up call may be repeated, so it
 * also goes again when no answer came. (useReferral.test.tsx covers what is
 * sent and when an invite is forgotten.)
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";

const h = vi.hoisted(() => ({ user: null as { id: number } | null }));
vi.mock("@/_core/hooks/useAuth", () => ({ useAuth: () => ({ user: h.user }) }));

import { noAnswer, refused, siteAnswering } from "@/test-trpc";
import { recallInvite, useReferralCapture } from "./useReferralCapture";
import { useReferralAttribute } from "./useReferralAttribute";

const MINUTE = 60_000;
const wait = refused("TOO_MANY_REQUESTS", "Please try again in about 1 minute.");
const broken = refused("INTERNAL_SERVER_ERROR", "ER_LOCK_DEADLOCK");
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

/** Opens a page. The server gives these answers in turn, then says yes. */
function openPage(...answers: unknown[]) {
  const site = siteAnswering(() => {
    const next = answers.shift();
    if (next) throw next;
    return { ok: true };
  });
  renderHook(() => { useReferralCapture(); useReferralAttribute(); }, { wrapper: site.wrapper });
  return Object.assign(site, { visits: () => site.to("sharing.recordReferral") });
}

/** The page closes, and with it every wait it had running. */
const leave = () => vi.clearAllTimers();
/** The sign-in email opens a new tab, which starts with an empty sessionStorage. */
const inNewTab = () => sessionStorage.clear();

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2027-01-04T10:00:00Z") });
  window.history.replaceState({}, "", "/");
  h.user = null;
});
afterEach(() => {
  vi.useRealTimers();
});

describe("telling the server whose invite a new member came through", () => {
  beforeEach(() => {
    localStorage.setItem("regen-invite", JSON.stringify({ ref: "MTI", at: Date.now() }));
    h.user = { id: 50 };
  });

  it.each([["is asked to wait", wait], ["gets no answer", noAnswer()]])("asks again in the same visit when it %s", async (_what, error) => {
    const site = openPage(error, error);
    await pass(0);
    expect(site.to("sharing.attributeSignup")).toEqual([{ ref: "MTI" }]);
    expect(recallInvite()).toBe("MTI");

    await pass(MINUTE);
    expect(site.to("sharing.attributeSignup")).toHaveLength(2);
    expect(recallInvite()).toBe("MTI");

    await pass(2 * MINUTE); // each wait is twice the one before
    expect(site.to("sharing.attributeSignup")).toHaveLength(3);
    expect(recallInvite()).toBeNull();

    await pass(60 * MINUTE);
    expect(site.to("sharing.attributeSignup")).toHaveLength(3);
  });

  it("takes any other answer as final for this visit, and keeps the invite for the next one", async () => {
    const site = openPage(broken);
    await pass(60 * MINUTE);
    expect(site.to("sharing.attributeSignup")).toHaveLength(1);
    expect(recallInvite()).toBe("MTI");
  });
});

describe("a visit through an invite link", () => {
  const visit = { ref: "MTI", source: "copy", context: undefined, landingUrl: "/quest" };
  const openLink = () => window.history.replaceState({}, "", "/quest?ref=MTI&src=copy");

  it("goes again after a minute, then two, when it is asked to wait", async () => {
    openLink();
    const site = openPage(wait, wait);
    await pass(0);
    expect(site.visits()).toEqual([visit]);
    await pass(MINUTE);
    expect(site.visits()).toHaveLength(2);
    await pass(2 * MINUTE);
    expect(site.visits()).toEqual([visit, visit, visit]);
    await pass(60 * MINUTE);
    expect(site.visits()).toHaveLength(3);
  });

  it("goes once when its answer is lost, because it may have been written", async () => {
    openLink();
    const site = openPage(noAnswer());
    await pass(60 * MINUTE);
    expect(site.visits()).toHaveLength(1);

    leave();
    const next = openPage();
    await pass(60 * MINUTE);
    expect(next.visits()).toEqual([]);
  });

  it.each([["asked to wait", wait], ["turned away by an error", broken]])(
    "%s, then the page closes: the next page sends it, once",
    async (_what, error) => {
      openLink();
      const first = openPage(error);
      await pass(0);
      expect(first.visits()).toHaveLength(1);
      leave();

      const next = openPage();
      await pass(0);
      expect(next.visits()).toEqual([visit]);
      leave();

      const after = openPage();
      await pass(60 * MINUTE);
      expect(after.visits()).toEqual([]);
    },
  );

  it("is kept until a page gets it through, and the sign-up does not drop it", async () => {
    openLink();
    openPage(wait);
    await pass(0);
    leave();

    inNewTab();
    h.user = { id: 50 };
    const signedIn = openPage(wait); // the visit is asked to wait again, the sign-up is answered
    await pass(0);
    expect(signedIn.visits()).toHaveLength(1);
    expect(recallInvite()).toBeNull();
    leave();

    const next = openPage();
    await pass(0);
    expect(next.visits()).toEqual([visit]);
  });

  it("is written once when the sign-in email opens a second tab during the wait", async () => {
    openLink();
    const first = openPage(wait);
    await pass(0);
    inNewTab();
    const second = openPage();
    await pass(0);
    expect(second.visits()).toEqual([visit]);
    await pass(60 * MINUTE);
    expect(first.visits()).toHaveLength(1);
  });

  it("counts as seen in this tab once it is written, and not before", async () => {
    openLink();
    openPage(wait);
    await pass(0);
    leave();

    openLink();
    const again = openPage();
    await pass(0);
    expect(again.visits()).toEqual([visit]);

    openLink();
    const third = openPage();
    await pass(60 * MINUTE);
    expect(third.visits()).toEqual([]);
  });

  it("through each of two links is kept, and both go from the next page", async () => {
    openLink();
    openPage(wait);
    await pass(0);
    leave();
    window.history.replaceState({}, "", "/fund?ref=MzQ1");
    const other = openPage(wait, wait);
    await pass(0);
    expect(other.visits().map((v) => (v as { ref: string }).ref).sort()).toEqual(["MTI", "MzQ1"]);
    leave();

    const next = openPage();
    await pass(0);
    expect(next.visits()).toHaveLength(2);
    expect(next.visits()).toEqual(expect.arrayContaining([visit, { ref: "MzQ1", source: undefined, context: undefined, landingUrl: "/fund" }]));
    leave();

    const after = openPage();
    await pass(0);
    expect(after.visits()).toEqual([]);
  });

  it("is let go 30 days after it was made, however often it was turned away", async () => {
    openLink();
    openPage(broken);
    await pass(0);
    leave();
    for (const [day, sent] of [[20, 1], [31, 0], [60, 0]] as const) {
      vi.setSystemTime(new Date(Date.UTC(2027, 0, 4 + day, 10)));
      const site = openPage(broken);
      await pass(0);
      expect(site.visits()).toHaveLength(sent);
      leave();
    }
    expect(Object.keys(localStorage).filter((k) => k.includes("visit"))).toEqual([]);
  });

  it("still goes again when the browser blocks storage", async () => {
    for (const store of [sessionStorage, localStorage]) {
      vi.spyOn(store, "getItem").mockImplementation(() => { throw new Error("SecurityError"); });
      vi.spyOn(store, "setItem").mockImplementation(() => { throw new Error("SecurityError"); });
    }
    openLink();
    const site = openPage(wait);
    await pass(MINUTE);
    expect(site.visits()).toHaveLength(2);
    vi.restoreAllMocks();
  });
});
