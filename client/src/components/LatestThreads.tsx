/**
 * Latest in the forum: every thread, newest activity first, a page at a time.
 *
 * Signed-out visitors get it as their feed on /community, with the invitation
 * to join after it. Until 2026-12-22 the page downloaded thread after thread for
 * them as they scrolled, said "Loading more posts...", and showed none of it.
 * Members have it as the Latest tab beside their personal feeds
 * (CommunityFeedTabs), so signing in never takes away what they were reading.
 */
import { memo, useEffect, useId, useMemo, useRef, useState } from "react";
import { Link } from "wouter";
import { ChevronDown, MessageCircle, RotateCw } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { threadExcerpt } from "@/lib/threadExcerpt";
import { decodeEntities } from "@/utils/sanitize";

/** Google, Apple or an emailed link, then back here. */
export const COMMUNITY_SIGN_IN_HREF = "/sign-in?returnTo=%2Fcommunity";

const PAGE = { limit: 8, order: "latest" } as const;
const FIVE_MIN = 5 * 60 * 1000;

/** Asked for once, however many parts of the page read it. */
export function useLatestThreads() {
  const query = trpc.forum.posts.useInfiniteQuery(PAGE, {
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    staleTime: FIVE_MIN,
  });
  const threads = useMemo(() => query.data?.pages.flatMap((page) => page.posts) ?? [], [query.data]);
  return { query, threads };
}

type Thread = ReturnType<typeof useLatestThreads>["threads"][number];

const CARD = "overflow-hidden rounded-2xl bg-[#f8f5f0] text-[#1a472a]";
const FOOTER_BUTTON =
  "flex min-h-12 w-full items-center justify-center gap-1.5 px-4 text-sm font-semibold text-[#1a472a] transition-colors hover:bg-[#e6f0e6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1a472a]";

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function day(value: Date | string) {
  const date = new Date(value);
  const thisYear = date.getFullYear() === new Date().getFullYear();
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", ...(thisYear ? {} : { year: "numeric" }) });
}

const ThreadRow = memo(function ThreadRow({ thread, topic }: { thread: Thread; topic?: string }) {
  const id = useId();
  const words = useMemo(() => threadExcerpt(thread.content), [thread.content]);
  const replies = thread.replyCount ?? 0;
  // A claimed space is saved with a reply date and no reply, so the count decides.
  const when = replies > 0 && thread.lastReplyAt ? `Last reply ${day(thread.lastReplyAt)}` : `Posted ${day(thread.createdAt)}`;
  return (
    <li>
      {/* Read aloud as its title and the line under it; the excerpt would make every link a paragraph. */}
      <Link
        href={`/community/post/${thread.id}`}
        aria-labelledby={`${id}-title ${id}-meta`}
        className="group block px-4 py-4 transition-colors hover:bg-[#e6f0e6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1a472a] sm:px-5"
      >
        <h3 id={`${id}-title`} className="text-base font-semibold leading-snug group-hover:underline group-hover:underline-offset-4">
          {decodeEntities(thread.title).trim()}
        </h3>
        {words && <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-[#1a472a]/85">{words}</p>}
        <div id={`${id}-meta`} className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-0.5 text-xs text-[#1a472a]/80">
          <span className="basis-full sm:basis-auto">{[thread.authorName, topic].filter(Boolean).join(" · ")}</span>
          <span>{when}</span>
          <span className="inline-flex items-center gap-1">
            <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
            {replies > 0 ? count(replies, "reply", "replies") : "No replies yet"}
          </span>
        </div>
      </Link>
    </li>
  );
});

/** Stands in while the first page loads, at about the height the threads take. */
export function LatestThreadsSkeleton() {
  return (
    <div className={CARD} aria-hidden="true">
      {Array.from({ length: PAGE.limit }, (_, i) => (
        <div key={i} className="animate-pulse space-y-2.5 border-b border-[#1a472a]/10 px-4 py-4 last:border-b-0 sm:px-5">
          <div className="h-4 w-2/3 rounded bg-[#1a472a]/15" />
          <div className="h-3 w-full rounded bg-[#1a472a]/10" />
          <div className="h-3 w-4/5 rounded bg-[#1a472a]/10" />
          <div className="h-3 w-1/3 rounded bg-[#1a472a]/10" />
        </div>
      ))}
    </div>
  );
}

/**
 * The foot of a list: load more, wait, or say what went wrong and try again.
 * One button for all three, so the focus never has to move: a disabled or
 * replaced button would drop a keyboard user back at the top of the page.
 */
export function LoadMore({ loading, problem, onMore }: { loading: boolean; problem?: string | false; onMore: () => void }) {
  return (
    <>
      {problem && !loading && <p role="alert" className="px-4 pt-4 text-center text-sm">{problem}</p>}
      <button type="button" aria-disabled={loading || undefined} onClick={() => { if (!loading) onMore(); }} className={FOOTER_BUTTON}>
        {loading ? "Loading…"
          : problem ? <><RotateCw className="h-4 w-4" aria-hidden="true" /> Try again</>
          : <>Load more <ChevronDown className="h-4 w-4" aria-hidden="true" /></>}
      </button>
    </>
  );
}

export function LatestThreadList() {
  const { query, threads } = useLatestThreads();
  const { data: categories } = trpc.forum.categories.useQuery(undefined, { staleTime: FIVE_MIN });
  const topics = useMemo(() => new Map((categories ?? []).map((c) => [c.id, c.name])), [categories]);

  const { hasNextPage, isFetching, isFetchingNextPage } = query;
  const [said, setSaid] = useState("");
  const asked = useRef(false);
  const shown = useRef(0);
  const list = useRef<HTMLUListElement>(null);
  const end = useRef<HTMLParagraphElement>(null);

  // After someone asks: say what came, and if the button they pressed is gone, keep their place.
  useEffect(() => {
    const before = shown.current;
    shown.current = threads.length;
    if (!asked.current || threads.length <= before) return;
    asked.current = false;
    setSaid(before ? `${count(threads.length - before, "more thread", "more threads")} loaded, ${threads.length} in all.` : `${count(threads.length, "thread", "threads")} loaded.`);
    if (document.activeElement === document.body) (before ? end : list).current?.focus({ preventScroll: true });
  }, [threads.length]);

  const ask = (load: () => unknown) => () => { asked.current = true; load(); };

  if (!query.data) {
    return query.isError ? (
      <div className={CARD}>
        <LoadMore
          loading={isFetching}
          problem="The latest threads didn't load. Check your connection, then try again."
          onMore={ask(() => query.refetch())}
        />
      </div>
    ) : (
      <LatestThreadsSkeleton />
    );
  }

  return (
    <div className={CARD}>
      {threads.length > 0 ? (
        <ul ref={list} tabIndex={-1} aria-label="Latest threads" className="divide-y divide-[#1a472a]/15 focus:outline-none">
          {threads.map((thread) => <ThreadRow key={thread.id} thread={thread} topic={topics.get(thread.categoryId)} />)}
        </ul>
      ) : (
        <p className="px-4 py-5 text-sm">No threads yet. The first one could be yours.</p>
      )}
      {hasNextPage ? (
        <div className="border-t border-[#1a472a]/15">
          <LoadMore loading={isFetchingNextPage} problem={query.isError && "More threads didn't load."} onMore={ask(() => query.fetchNextPage())} />
        </div>
      ) : query.data.pages.length > 1 && (
        <p ref={end} tabIndex={-1} className="border-t border-[#1a472a]/15 px-4 py-3.5 text-center text-sm text-[#1a472a]/85 focus:outline-none">
          That's every thread in the forum.
        </p>
      )}
      <p role="status" className="sr-only">{said}</p>
    </div>
  );
}

/** What a signed-out visitor reads on /community, then how to take part. */
export function LatestThreads() {
  return (
    <section id="community-latest" aria-labelledby="community-latest-title" className="mb-10 mt-6 scroll-mt-24">
      <h2 id="community-latest-title" className="mb-3 text-xl font-bold text-white">Latest in the forum</h2>
      <LatestThreadList />
      <div className="mt-4 flex flex-col gap-4 rounded-2xl border border-[#7dd87d]/40 bg-[#0d2818] p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="font-semibold text-white">Reply or start a thread</h3>
          <p className="mt-1 text-sm text-white/85">
            Anyone can read the forum. To write in it, sign in with Google, Apple or a link we email you.
          </p>
        </div>
        <Link
          href={COMMUNITY_SIGN_IN_HREF}
          className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-full bg-[#7dd87d] px-6 font-bold text-[#1a472a] no-underline transition-colors hover:bg-[#9de89d] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#0d2818]"
        >
          Join the conversation
        </Link>
      </div>
    </section>
  );
}
