/**
 * /community in a quiet week. The strip under the search box read "0 posts
 * this week, 0 replies, Live community activity" (found 2026-12-22), which
 * told a new visitor nobody is here. With no activity it opens a thread; with
 * nothing true to say it isn't there.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("@/lib/trpc", () => import("../../../harness/trpc-stub"));
vi.mock("@/components/SEO", () => ({ SEO: () => null, pageSEO: {} }));
vi.mock("@/components/CommunityFeedTabs", () => ({ CommunityFeedTabs: () => null }));
vi.mock("@/components/BannerDisplay", () => ({ BannerDisplay: () => null }));
vi.mock("@/components/NewsletterSignup", () => ({ NewsletterSignupInline: () => null }));

import { mockData } from "../../../harness/trpc-stub";
import Community from "./Community";

const body = () => document.body.textContent ?? "";
const pulse = (posts7d: number, replies7d: number) => {
  mockData["forum.communityPulse"] = { posts7d, replies7d, activeMembers: 0 };
};
/** As forum.posts returns them: pinned first, so the freshest thread is not the first one. */
const THREADS = [
  { id: 618, title: "Quest 11: Coordination Patterns", replyCount: 2, isPinned: true, createdAt: "2026-03-28T00:53:05Z", lastReplyAt: "2026-10-08T05:47:00Z" },
  { id: 699, title: "Living University Network", replyCount: 1, isPinned: true, createdAt: "2026-10-13T13:16:33Z", lastReplyAt: null },
];

describe("/community pulse", () => {
  beforeEach(() => {
    vi.stubGlobal("IntersectionObserver", class { observe() {} unobserve() {} disconnect() {} });
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: false, media: query, onchange: null,
      addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
    }));
    localStorage.clear();
    sessionStorage.clear();
    mockData["forum.posts"] = { posts: THREADS, nextCursor: null };
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    for (const k of Object.keys(mockData)) delete mockData[k];
  });

  it("with no activity: no zeros and no claim of live activity, and a thread to open", () => {
    pulse(0, 0);
    render(<Community />);
    expect(body()).not.toMatch(/\b0 posts/);
    expect(body()).not.toMatch(/\b0 replies/);
    expect(body()).not.toMatch(/Live community activity/);
    // The thread with the freshest activity, not the first pinned one.
    expect(screen.getByRole("link", { name: "Pick up a conversation: Living University Network" }))
      .toHaveAttribute("href", "/community/post/699");
    // The threads below are not trending this week either.
    expect(body()).not.toMatch(/Trending This Week/);
  });

  it("with no activity and no thread to open: nothing", () => {
    pulse(0, 0);
    mockData["forum.posts"] = { posts: [], nextCursor: null };
    render(<Community />);
    expect(body()).not.toMatch(/posts this week|Live community activity|Pick up a conversation/);
  });

  it("before the numbers arrive: no zeros", () => {
    render(<Community />);
    expect(body()).not.toMatch(/\b0 posts|\b0 replies|Live community activity/);
  });

  it("with activity: the counts, as before", () => {
    pulse(4, 9);
    render(<Community />);
    expect(body()).toMatch(/4 posts this week/);
    expect(body()).toMatch(/9 replies/);
    expect(body()).toMatch(/Live community activity/);
    expect(body()).toMatch(/Trending This Week/);
    expect(body()).not.toMatch(/Pick up a conversation/);
  });

  it("with only replies: the replies, and no zero beside them", () => {
    pulse(0, 3);
    render(<Community />);
    expect(body()).toMatch(/3 replies this week/);
    expect(body()).not.toMatch(/\b0 posts/);
  });
});
