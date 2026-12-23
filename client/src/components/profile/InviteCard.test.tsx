/**
 * The invite card on your own profile. It promised $ReGen for invites, and no
 * code has ever paid any, so these pin what it may say.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";

type Stats = { available: boolean; joined: number; visits: number; shares: number };
const h = vi.hoisted(() => ({
  stats: undefined as Stats | undefined,
  isError: false,
  queryOptions: undefined as { enabled?: boolean } | undefined,
  share: vi.fn(),
  shareOptions: undefined as { onSuccess?: () => void; onError?: () => void } | undefined,
  refresh: vi.fn(),
}));

vi.mock("@/_core/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: 12 } }) }));
vi.mock("@/lib/trpc", () => ({
  trpc: {
    useUtils: () => ({ sharing: { myStats: { invalidate: h.refresh } } }),
    sharing: {
      myStats: { useQuery: (_: unknown, o?: { enabled?: boolean }) => { h.queryOptions = o; return { data: h.stats, isError: h.isError }; } },
      trackShare: { useMutation: (o?: typeof h.shareOptions) => { h.shareOptions = o; return { mutate: h.share }; } },
    },
  },
}));

import { InviteCard } from "./InviteCard";

const number = (label: string) => within(screen.getByText(label).parentElement!).getByText(/^(\d+|--)$/).textContent;

describe("the invite card", () => {
  beforeEach(() => {
    h.stats = { available: true, joined: 2, visits: 9, shares: 4 };
    h.isError = false;
    h.share.mockClear();
    h.refresh.mockClear();
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: vi.fn().mockResolvedValue(undefined) } });
  });

  it("promises no $ReGen, and says so to anyone who read the old card", () => {
    render(<InviteCard />);
    expect(screen.queryByText(/you earn|reach milestones|\$ReGen earned/i)).toBeNull();
    expect(screen.getByText(/Invites don't pay \$ReGen today\./)).toBeInTheDocument();
  });

  it("tells people who joined apart from people who only looked", () => {
    render(<InviteCard />);
    expect(number("People joined")).toBe("2");
    expect(number("Link visits")).toBe("9");
    expect(number("Times shared")).toBe("4");
  });

  it("shows no zeros while the numbers load", () => {
    h.stats = undefined;
    render(<InviteCard />);
    expect(number("People joined")).toBe("--");
  });

  it.each([
    ["the server has nowhere to count", () => { h.stats = { available: false, joined: 0, visits: 0, shares: 0 }; }],
    ["the numbers could not be read", () => { h.stats = undefined; h.isError = true; }],
  ])("keeps the link and says the numbers are missing when %s", (_label, setUp) => {
    setUp();
    render(<InviteCard />);
    expect(screen.getByText("Your invite numbers aren't available right now.")).toBeInTheDocument();
    expect(screen.queryByText("People joined")).toBeNull();
    expect(screen.getByText("https://regencivics.earth/?ref=MTI")).toBeInTheDocument();
  });

  it("copies the link, says so, and brings the count up to date", async () => {
    render(<InviteCard />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Copy invite link" })); });
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith("https://regencivics.earth/?ref=MTI");
    expect(screen.getByRole("button", { name: "Invite link copied" })).toBeInTheDocument();
    expect(h.share).toHaveBeenCalledWith({ contentType: "referral_link", platform: "clipboard" });
    act(() => h.shareOptions?.onSuccess?.());
    expect(h.refresh).toHaveBeenCalled();
    expect(h.shareOptions?.onError).toBeTypeOf("function");
  });

  describe("after copying", () => {
    beforeEach(() => { vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] }); });
    afterEach(() => { vi.useRealTimers(); });
    const copy = () => act(async () => { fireEvent.click(screen.getByRole("button", { name: "Copy invite link" })); });

    it("offers to copy again a moment later", async () => {
      render(<InviteCard />);
      await copy();
      expect(screen.getByRole("button", { name: "Invite link copied" })).toBeInTheDocument();
      act(() => { vi.advanceTimersByTime(1800); });
      expect(screen.getByRole("button", { name: "Copy invite link" })).toBeInTheDocument();
    });

    it("leaves nothing waiting when the page is gone", async () => {
      const { unmount } = render(<InviteCard />);
      await copy();
      expect(vi.getTimerCount()).toBe(1);
      unmount();
      expect(vi.getTimerCount()).toBe(0);
    });
  });

  it("asks for numbers only when signed in", () => {
    render(<InviteCard />);
    expect(h.queryOptions?.enabled).toBe(true);
  });
});
