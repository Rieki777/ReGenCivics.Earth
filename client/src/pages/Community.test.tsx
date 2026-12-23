/**
 * /community in a quiet week. The strip under the search box read "0 posts
 * this week, 0 replies, Live community activity" (found 2026-12-22), which
 * told a new visitor nobody is here. With no activity it opens a thread; with
 * nothing true to say it isn't there.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";

vi.mock("@/lib/trpc", () => import("../../../harness/trpc-stub"));
vi.mock("@/components/SEO", () => ({ SEO: () => null, pageSEO: {} }));
vi.mock("@/components/BannerDisplay", () => ({ BannerDisplay: () => null }));
vi.mock("@/components/NewsletterSignup", () => ({ NewsletterSignupInline: () => null }));

import { mockData, mutationLog } from "../../../harness/trpc-stub";
import Community from "./Community";

const body = () => document.body.textContent ?? "";
const pulse = (posts7d: number, replies7d: number) => {
  mockData["forum.communityPulse"] = { posts7d, replies7d, activeMembers: 0 };
};
const THREADS = [
  { id: 699, title: "Living University Network", replyCount: 1, isPinned: true, createdAt: "2026-10-13T13:16:33Z", lastReplyAt: null },
  { id: 618, title: "Quest 11: Coordination Patterns", replyCount: 2, isPinned: true, createdAt: "2026-03-28T00:53:05Z", lastReplyAt: "2026-10-08T05:47:00Z" },
  { id: 698, title: "Feature Idea: Focus area", replyCount: 0, isPinned: false, createdAt: "2026-10-07T13:13:42Z", lastReplyAt: null },
];
/** As forum.posts answers: newest activity first, or the most replied first. */
const posts = (input: { order?: string }) => ({
  posts: input.order === "popular" ? [...THREADS].sort((a, b) => b.replyCount - a.replyCount) : THREADS,
  nextCursor: null,
});

beforeEach(() => {
  vi.stubGlobal("IntersectionObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false, media: query, onchange: null,
    addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
  }));
  localStorage.clear();
  sessionStorage.clear();
  mockData["forum.posts"] = vi.fn(posts);
});
afterEach(() => {
  vi.unstubAllGlobals();
  for (const k of Object.keys(mockData)) delete mockData[k];
});

describe("/community pulse", () => {
  it("with no activity: no zeros and no claim of live activity, and a thread to open", () => {
    pulse(0, 0);
    render(<Community />);
    expect(body()).not.toMatch(/\b0 posts/);
    expect(body()).not.toMatch(/\b0 replies/);
    expect(body()).not.toMatch(/Live community activity/);
    // The thread with the freshest activity, not the first pinned one.
    expect(screen.getByRole("link", { name: "Pick up a conversation: Living University Network" }))
      .toHaveAttribute("href", "/community/post/699");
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
    expect(body()).not.toMatch(/Pick up a conversation/);
  });

  it("with only replies: the replies, and no zero beside them", () => {
    pulse(0, 3);
    render(<Community />);
    expect(body()).toMatch(/3 replies this week/);
    expect(body()).not.toMatch(/\b0 posts/);
  });
});

it("/community's heading is its name alone: a badge beside it squeezed the title on phones", () => {
  pulse(0, 0);
  render(<Community />);
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/^Gathering Grove$/);
  expect(body()).not.toMatch(/Your Community/);
});

describe("/community threads", () => {
  const links = (region: string) => within(screen.getByRole("region", { name: region })).getAllByRole("link").map((a) => a.getAttribute("href"));

  it("signed out: the latest threads to read, then the popular ones, each a link", () => {
    pulse(0, 0);
    render(<Community />);
    expect(links("Latest in the forum")).toEqual(["/community/post/699", "/community/post/618", "/community/post/698", "/sign-in?returnTo=%2Fcommunity"]);
    // Counted over the whole forum by the server, and a thread nobody answered isn't popular.
    expect(links("Popular threads")).toEqual(["/community/post/618", "/community/post/699"]);
    expect(mockData["forum.posts"]).toHaveBeenCalledWith(expect.objectContaining({ order: "popular" }));
  });

  it("calls the popular threads that in a busy week too: they are counted over all time", () => {
    pulse(4, 9);
    render(<Community />);
    expect(body()).not.toMatch(/Trending/);
    expect(screen.getByRole("heading", { name: "Popular threads" })).toBeInTheDocument();
  });

  it("downloads nothing more until someone asks", () => {
    const observed = vi.fn();
    vi.stubGlobal("IntersectionObserver", class { observe = observed; unobserve() {} disconnect() {} });
    pulse(0, 0);
    mockData["forum.posts.hasNextPage"] = true;
    render(<Community />);
    expect(screen.getByRole("button", { name: "Load more" })).toBeInTheDocument();
    expect(body()).not.toMatch(/Loading more posts/);
    expect(mutationLog.filter((m) => m.path === "forum.posts.fetchNextPage")).toEqual([]);
  });

  it("brings a returning visitor to the threads, and a member to the topics as before", () => {
    vi.useFakeTimers();
    const landed: string[] = [];
    Element.prototype.scrollIntoView = function () { landed.push(this.id); };
    localStorage.setItem("regen_community_visited", "1");
    pulse(0, 0);
    const visitor = render(<Community />);
    vi.advanceTimersByTime(2000);
    expect(new Set(landed)).toEqual(new Set(["community-latest"]));

    visitor.unmount();
    landed.length = 0;
    mockData["auth.me"] = { id: 7, role: "user" };
    render(<Community />);
    vi.advanceTimersByTime(2000);
    expect(new Set(landed)).toEqual(new Set(["community-section-picker"]));
    vi.useRealTimers();
  });
});
