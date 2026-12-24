/**
 * The feed on /community. Signed-out visitors read what is newest in the forum
 * (LatestThreads). Members get For You, Following and My Threads, with that same
 * newest-first list as the fourth tab.
 *
 * Every ranking factor shown in the ⓘ tooltip is a real fired boost from
 * shared/forumFeed.ts — the explanation and the scorer share constants.
 */
import { memo, useMemo, useState } from 'react';
import { Link } from 'wouter';
import { MessageCircle, Info, Sparkles } from 'lucide-react';
import { didNotLoad } from "@/components/DidNotLoad";
import { trpc } from '@/lib/trpc';
import { useAuth } from '@/_core/hooks/useAuth';
import { FEED_REASON_LABELS, type FeedTab } from '@shared/forumFeed';
import { decodeEntities } from '@/utils/sanitize';
import { LatestThreadList, LatestThreads, LatestThreadsSkeleton, LoadMore } from '@/components/LatestThreads';

const TABS: { key: FeedTab; label: string }[] = [
  { key: 'for_you', label: 'For You' },
  { key: 'following', label: 'Following' },
  { key: 'my_threads', label: 'My Threads' },
  { key: 'latest', label: 'Latest' },
];

const TAB_STORAGE_KEY = 'regen_feed_tab';

function firedReasons(post: any): string[] {
  const reasons: string[] = [];
  if (Number(post.whyCategoryAffinity) > 0.05) reasons.push(FEED_REASON_LABELS.category_affinity);
  if (Number(post.whyAuthorAffinity) > 0.05) reasons.push(FEED_REASON_LABELS.author_affinity);
  if (Number(post.whyTagAffinity) > 0.05) reasons.push(FEED_REASON_LABELS.tag_affinity);
  if (Number(post.whySameBioregion) === 1) reasons.push(FEED_REASON_LABELS.same_bioregion);
  if (Number(post.whyFollowed) === 1) reasons.push(FEED_REASON_LABELS.followed);
  if (Number(post.whySensing) === 1) reasons.push(FEED_REASON_LABELS.sensing_can_act);
  if (Number(post.whyNeverRead) === 1) reasons.push(FEED_REASON_LABELS.unread_never);
  if (Number(post.whyNewReplies) === 1) reasons.push(FEED_REASON_LABELS.unread_new_replies);
  return reasons;
}

// Memoized: the feed re-renders when the next page arrives or a tab changes,
// and rows whose post has not changed should not render again.
const FeedRow = memo(function FeedRow({ post, showWhy }: { post: any; showWhy: boolean }) {
  const [whyOpen, setWhyOpen] = useState(false);
  const unread = Number(post.unreadReplies ?? 0);
  const neverRead = Number(post.whyNeverRead ?? 0) === 1;
  const reasons = useMemo(() => (showWhy ? firedReasons(post) : []), [post, showWhy]);

  return (
    <div className="relative flex items-center gap-2 px-3 py-2 bg-[#f8f5f0] rounded-xl border border-[#1a472a]/10 hover:bg-[#e6f0e6] transition-colors group">
      {neverRead && <span className="w-2 h-2 rounded-full bg-[#4a7c59] flex-shrink-0" aria-label="Unread" />}
      <Link href={`/community/post/${post.id}`} className="flex min-h-11 min-w-0 flex-1 flex-col justify-center">
        <span className={`block text-sm text-[#1a472a] truncate group-hover:underline group-hover:underline-offset-4 ${neverRead || unread > 0 ? 'font-bold' : 'font-medium'}`}>
          {decodeEntities(post.title)}
        </span>
        <span className="block text-xs text-[#1a472a]/75 truncate">
          {post.authorName} · {post.categoryName}
          {post.bioregionName ? ` · ${post.bioregionName}` : ''}
        </span>
      </Link>
      {unread > 0 && !neverRead && (
        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-[#7dd87d]/30 text-[#1a472a] flex-shrink-0">
          {unread} new
        </span>
      )}
      <span className="flex items-center gap-1 text-xs text-[#1a472a]/75 flex-shrink-0">
        <MessageCircle className="w-3 h-3" /> {post.replyCount ?? 0}
      </span>
      {showWhy && reasons.length > 0 && (
        <span className="relative flex-shrink-0">
          <button
            type="button"
            aria-label="Why this post is here"
            aria-expanded={whyOpen}
            onClick={() => setWhyOpen(!whyOpen)}
            onBlur={() => setTimeout(() => setWhyOpen(false), 150)}
            className="inline-flex size-7 pointer-coarse:size-11 items-center justify-center rounded-full text-[#1a472a]/80 hover:text-[#1a472a]"
          >
            <Info className="w-4 h-4" aria-hidden="true" />
          </button>
          {whyOpen && (
            <span className="absolute right-0 top-full mt-1 z-20 w-56 bg-[#1a472a] text-white text-xs rounded-lg p-3 shadow-xl block">
              <span className="block font-semibold mb-1">Here because</span>
              {reasons.map((r) => (
                <span key={r} className="block text-white/85">· {r}</span>
              ))}
            </span>
          )}
        </span>
      )}
    </div>
  );
});

export function CommunityFeedTabs() {
  const { user, loading } = useAuth();
  const [tab, setTab] = useState<FeedTab>(() => {
    try {
      const stored = localStorage.getItem(TAB_STORAGE_KEY);
      if (TABS.some((t) => t.key === stored)) return stored as FeedTab;
    } catch { /* ignore */ }
    return 'for_you';
  });

  const personal = tab === 'latest' ? 'for_you' : tab;
  const query = trpc.forumFeed.feed.useInfiniteQuery(
    { tab: personal, limit: 10 },
    {
      enabled: !!user && tab !== 'latest',
      getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
      staleTime: 60 * 1000,
    }
  );

  if (loading) return <div className="mb-10 mt-6"><LatestThreadsSkeleton /></div>;
  if (!user) return <LatestThreads />;

  const posts = query.data?.pages.flatMap((p) => p.posts) ?? [];
  const selectTab = (t: FeedTab) => {
    setTab(t);
    try { localStorage.setItem(TAB_STORAGE_KEY, t); } catch { /* ignore */ }
  };

  const EMPTY_COPY: Record<Exclude<FeedTab, 'latest'>, string> = {
    for_you: 'Your feed fills in as you read, react, and post. The Latest tab and the sections below are good places to begin.',
    following: 'Follow people, categories, or your bioregion and their new conversations land here.',
    my_threads: 'Threads you start or reply to gather here, newest activity first.',
  };

  return (
    <div className="mb-8 mt-6">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mb-3">
        <h2 className="flex items-center gap-2 text-xl font-bold text-white">
          <Sparkles className="w-5 h-5 text-[#7dd87d]" aria-hidden="true" />
          Your Feed
        </h2>
        <div className="flex flex-wrap gap-1 sm:gap-2" role="group" aria-label="Feed view">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              aria-pressed={tab === t.key}
              onClick={() => selectTab(t.key)}
              className={`inline-flex min-h-8 pointer-coarse:min-h-11 items-center px-2.5 sm:px-3.5 rounded-full border text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#0d2818] ${
                tab === t.key
                  ? 'bg-[#7dd87d] border-[#7dd87d] text-[#1a472a] font-bold'
                  : 'border-white/60 text-white font-medium hover:bg-white/10'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'latest' ? (
        <LatestThreadList />
      ) : !query.data ? (
        didNotLoad(query) ? (
          <div className="overflow-hidden rounded-2xl bg-[#f8f5f0] text-[#1a472a]">
            <LoadMore
              loading={query.isFetching}
              problem="Your feed didn't load. Check your connection, then try again."
              onMore={() => query.refetch()}
            />
          </div>
        ) : (
          <div className="grid gap-2" aria-hidden="true">
            {[1, 2, 3].map((i) => (
              <div key={i} className="p-3 bg-[#f8f5f0] rounded-xl animate-pulse">
                <div className="h-4 bg-[#1a472a]/15 rounded w-2/3 mb-1.5" />
                <div className="h-3 bg-[#1a472a]/10 rounded w-1/3" />
              </div>
            ))}
          </div>
        )
      ) : posts.length === 0 ? (
        <p className="text-sm text-[#1a472a] bg-[#f8f5f0] rounded-xl p-4">
          {EMPTY_COPY[tab]}
        </p>
      ) : (
        <div className="grid gap-2">
          {posts.map((post: any) => (
            <FeedRow key={post.id} post={post} showWhy={tab === 'for_you'} />
          ))}
          {query.hasNextPage && (
            <div className="overflow-hidden rounded-xl bg-[#f8f5f0]">
              <LoadMore
                loading={query.isFetchingNextPage}
                problem={query.isError && "More threads didn't load."}
                onMore={() => query.fetchNextPage()}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
