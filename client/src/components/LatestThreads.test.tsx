/**
 * Latest in the forum, on /community. Signed-out visitors used to scroll past
 * "Loading more posts..." while the page downloaded page after page and showed
 * none of it (found 2026-12-22). Runs on the real React Query, so the paging,
 * the failures and the focus are the ones a visitor meets.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, configure, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const h = vi.hoisted(() => ({ user: null as { id: number } | null, posts: (_input: unknown): Promise<unknown> => Promise.resolve() }));

vi.mock("@/_core/hooks/useAuth", () => ({ useAuth: () => ({ user: h.user, isAuthenticated: !!h.user, loading: false }) }));
vi.mock("@/lib/trpc", async () => {
  const { useInfiniteQuery } = await import("@tanstack/react-query");
  const infinite = (path: string, run: (input: unknown) => Promise<unknown>) => (input: object, opts: object) =>
    useInfiniteQuery({ queryKey: [path, input], queryFn: ({ pageParam }: { pageParam?: unknown }) => run({ ...input, cursor: pageParam }), initialPageParam: undefined, ...opts } as never);
  return {
    trpc: {
      forum: {
        posts: { useInfiniteQuery: infinite("posts", (input) => h.posts(input)) },
        categories: { useQuery: () => ({ data: [{ id: 31, name: "All the Other Quests" }] }) },
      },
      forumFeed: { feed: { useInfiniteQuery: infinite("feed", async () => ({ posts: [], nextCursor: null })) } },
    },
  };
});

import { CommunityFeedTabs } from "./CommunityFeedTabs";

// Every test here waits on the real React Query. On a busy machine the first
// render alone can pass the 1 second a wait allows and the 5 a test does.
vi.setConfig({ testTimeout: 30_000 });
configure({ asyncUtilTimeout: 10_000 });

const post = (id: number) => ({
  id, categoryId: 31, title: `Thread ${id}`, content: `Words of thread ${id}.`, authorName: "Thomas Price",
  createdAt: "2026-10-08T20:00:00Z", lastReplyAt: id % 2 ? "2026-10-20T20:00:00Z" : null, replyCount: id % 2 ? 2 : 0,
});
const PAGES: Record<string, { posts: unknown[]; nextCursor: string | null }> = {
  start: { posts: [post(9), post(8)], nextCursor: "2:8" },
  "2:8": { posts: [post(7), post(6)], nextCursor: "1:6" },
  "1:6": { posts: [post(5)], nextCursor: null },
};
const page = (input: unknown) => PAGES[(input as { cursor?: string }).cursor ?? "start"]!;
const deferred = () => { let settle!: (v: unknown) => void; const promise = new Promise((r) => { settle = r; }); return { promise, settle }; };

const show = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><CommunityFeedTabs /></QueryClientProvider>,
);
const threads = () => within(screen.getByRole("region", { name: "Latest in the forum" })).getAllByRole("listitem");

beforeEach(() => {
  h.user = null;
  h.posts = vi.fn(async (input) => page(input));
});

describe("Latest in the forum, signed out", () => {
  it("shows the newest threads, each with a link, its words, who wrote it, where and when", async () => {
    show();
    const row = (await screen.findByRole("link", { name: /Thread 9/ })) as HTMLAnchorElement;
    expect(row).toHaveAttribute("href", "/community/post/9");
    expect(row).toHaveTextContent("Words of thread 9.");
    expect(row).toHaveTextContent("Thomas Price · All the Other Quests");
    expect(row).toHaveTextContent(/Last reply Oct 20/);
    expect(row).toHaveTextContent("2 replies");
    expect(screen.getByRole("link", { name: /Thread 8/ })).toHaveTextContent(/Posted Oct 8.*No replies yet/);
    expect(h.posts).toHaveBeenCalledTimes(1);
    expect(h.posts).toHaveBeenCalledWith(expect.objectContaining({ order: "latest" }));
  });

  it("loads more on request: the button keeps the focus, can't be pressed twice, and says what came", async () => {
    show();
    const more = await screen.findByRole("button", { name: "Load more" });
    more.focus();
    const second = deferred();
    h.posts = vi.fn(() => second.promise);
    await userEvent.keyboard("{Enter}");

    expect(more).toHaveFocus();
    expect(more).toHaveAttribute("aria-disabled", "true");
    expect(more).not.toBeDisabled(); // a disabled button drops the focus to the page
    await userEvent.keyboard("{Enter}");
    expect(h.posts).toHaveBeenCalledTimes(1);

    await act(async () => second.settle(PAGES["2:8"]));
    await waitFor(() => expect(threads()).toHaveLength(4));
    expect(screen.getByRole("button", { name: "Load more" })).toHaveFocus();
    expect(screen.getByRole("status")).toHaveTextContent("2 more threads loaded, 4 in all.");
  });

  it("at the end, says so and keeps a keyboard user's place", async () => {
    h.posts = vi.fn(async (input) => ((input as { cursor?: string }).cursor ? PAGES["1:6"] : PAGES.start));
    show();
    await userEvent.click(await screen.findByRole("button", { name: "Load more" }));
    await waitFor(() => expect(threads()).toHaveLength(3));
    expect(screen.queryByRole("button", { name: "Load more" })).toBeNull();
    expect(screen.getByText("That's every thread in the forum.")).toHaveFocus();
  });

  it("when more won't load, keeps what is there and offers another try", async () => {
    show();
    const more = await screen.findByRole("button", { name: "Load more" });
    h.posts = vi.fn(async () => { throw new Error("offline"); });
    await userEvent.click(more);
    expect(await screen.findByText("More threads didn't load.")).toBeInTheDocument();
    expect(threads()).toHaveLength(2);
    h.posts = vi.fn(async (input) => page(input));
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(threads()).toHaveLength(4));
    expect(screen.queryByText("More threads didn't load.")).toBeNull();
  });

  it("when nothing loads, says that, and never that the forum is empty", async () => {
    h.posts = vi.fn(async () => { throw new Error("offline"); });
    show();
    expect(await screen.findByText(/The latest threads didn't load/)).toBeInTheDocument();
    expect(screen.queryByText(/No threads yet/)).toBeNull();
    h.posts = vi.fn(async (input) => page(input));
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(threads()).toHaveLength(2));
  });

  it("invites after the threads, through the page with every way to sign in, and brings people back", async () => {
    show();
    await screen.findByRole("link", { name: /Thread 8/ });
    const join = screen.getByRole("link", { name: "Join the conversation" });
    expect(join).toHaveAttribute("href", "/sign-in?returnTo=%2Fcommunity");
    expect(threads()[1]!.compareDocumentPosition(join) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe("Latest in the forum, signed in", () => {
  it("is a tab beside the personal feeds, so joining doesn't take it away, and invites nobody", async () => {
    h.user = { id: 7 };
    localStorage.clear();
    show();
    expect(await screen.findByRole("heading", { name: "Your Feed" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Latest" }));
    expect(await screen.findByRole("link", { name: /Thread 9/ })).toHaveAttribute("href", "/community/post/9");
    expect(screen.queryByRole("link", { name: "Join the conversation" })).toBeNull();
  });
});
