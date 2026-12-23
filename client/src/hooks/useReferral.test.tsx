/**
 * What the browser does with an invite link: useReferralCapture on landing,
 * useReferralAttribute once the visitor is signed in.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";

type Options = { onSuccess?: () => void; onError?: (e: unknown) => void };
const h = vi.hoisted(() => ({
  user: null as { id: number } | null,
  record: vi.fn(async (_visit: Record<string, string | undefined>) => ({ ok: true })),
  attribute: vi.fn(),
  recordOptions: undefined as Options | undefined,
  attributeOptions: undefined as Options | undefined,
}));

vi.mock("@/lib/trpc", () => ({
  trpc: {
    sharing: {
      recordReferral: { useMutation: (o?: Options) => { h.recordOptions = o; return { mutateAsync: h.record }; } },
      attributeSignup: { useMutation: (o?: Options) => { h.attributeOptions = o; return { mutate: h.attribute }; } },
    },
  },
}));
vi.mock("@/_core/hooks/useAuth", () => ({ useAuth: () => ({ user: h.user }) }));

import { captureReferral } from "@/components/SharePrompt";
import { useReferralCapture } from "./useReferralCapture";
import { useReferralAttribute } from "./useReferralAttribute";

/** The order App.tsx runs them in. The server has answered by the time it returns. */
const land = async (url: string) => {
  window.history.replaceState({}, "", url);
  renderHook(() => { captureReferral(); useReferralCapture(); });
  await act(async () => {});
};
const signIn = (id = 50) => {
  h.user = { id };
  return renderHook(() => useReferralAttribute());
};
/** The email sign-in link opens a new tab, which starts with an empty sessionStorage. */
const openNewTab = () => sessionStorage.clear();

beforeEach(() => {
  h.user = null;
  h.record.mockClear();
  h.attribute.mockClear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("landing on an invite link", () => {
  it("reports the visit once and tidies the address, keeping the rest of it", async () => {
    await land("/quest?ref=MTI&src=whatsapp&ctx=invite&tab=air#rites");
    expect(h.record).toHaveBeenCalledTimes(1);
    expect(h.record.mock.calls[0][0]).toEqual({ ref: "MTI", source: "whatsapp", context: "invite", landingUrl: "/quest" });
    expect(window.location.pathname + window.location.search + window.location.hash).toBe("/quest?tab=air#rites");

    await land("/quest?ref=MTI");
    expect(h.record).toHaveBeenCalledTimes(1);
    expect(window.location.search).toBe("");
  });

  it.each(["/ship/book?ref=willow", "/custom-games?ref=amora", "/project/c12-hill-farm?campaign=12&ref=revuxref1"])(
    "leaves %s alone: that ref belongs to the page",
    async (url) => {
      await land(url);
      expect(h.record).not.toHaveBeenCalled();
      expect(window.location.pathname + window.location.search).toBe(url);
    },
  );

  it("cuts over-long labels to what the server accepts, so the visit still counts", async () => {
    await land(`/?ref=MTI&src=${"s".repeat(80)}&ctx=${"c".repeat(180)}`);
    expect(h.record.mock.calls[0][0].source).toHaveLength(50);
    expect(h.record.mock.calls[0][0].context).toHaveLength(100);
  });

  it("opens the page as normal when the browser blocks storage", async () => {
    for (const store of [sessionStorage, localStorage]) {
      vi.spyOn(store, "getItem").mockImplementation(() => { throw new Error("SecurityError"); });
      vi.spyOn(store, "setItem").mockImplementation(() => { throw new Error("SecurityError"); });
    }
    await expect(land("/?ref=MTI")).resolves.toBeUndefined();
    expect(h.record).toHaveBeenCalledTimes(1);
    expect(() => signIn()).not.toThrow();
  });
});

describe("signing in after an invite link", () => {
  it("tells the server whose link it was", async () => {
    await land("/?ref=MTI");
    signIn();
    expect(h.attribute.mock.calls[0][0]).toEqual({ ref: "MTI" });
  });

  it("still knows when the sign-in email opened a new tab", async () => {
    await land("/?ref=MTI");
    openNewTab();
    signIn();
    expect(h.attribute.mock.calls[0]?.[0]).toEqual({ ref: "MTI" });
  });

  it("asks once, then forgets the link", async () => {
    await land("/?ref=MTI");
    const first = signIn();
    first.rerender();
    expect(h.attribute).toHaveBeenCalledTimes(1);
    act(() => h.attributeOptions?.onSuccess?.());
    openNewTab();
    signIn();
    expect(h.attribute).toHaveBeenCalledTimes(1);
  });

  it("tries again on the next visit when the server could not be reached", async () => {
    await land("/?ref=MTI");
    signIn();
    openNewTab();
    signIn();
    expect(h.attribute).toHaveBeenCalledTimes(2);
  });

  it("credits the last link they opened", async () => {
    await land("/?ref=MTI");
    await land("/?ref=MzQ1");
    signIn();
    expect(h.attribute.mock.calls[0][0]).toEqual({ ref: "MzQ1" });
  });

  it("forgets a link after 30 days", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-01T00:00:00Z") });
    await land("/?ref=MTI");
    openNewTab();
    vi.setSystemTime(new Date("2027-01-01T00:00:01Z"));
    signIn();
    expect(h.attribute).not.toHaveBeenCalled();
  });

  it("says nothing to someone who came without an invite", async () => {
    await land("/?src=newsletter");
    signIn();
    expect(h.attribute).not.toHaveBeenCalled();
  });
});

it("never puts an error in front of a visitor over a count", async () => {
  await land("/?ref=MTI");
  signIn();
  // main.tsx shows a toast for a mutation with no onError of its own.
  expect(h.recordOptions?.onError).toBeTypeOf("function");
  expect(h.attributeOptions?.onError).toBeTypeOf("function");
});
