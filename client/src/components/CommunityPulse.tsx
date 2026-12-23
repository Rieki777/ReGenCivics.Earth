/**
 * The strip under the search box on /community: this week's posts and replies.
 *
 * A quiet week used to read "0 posts this week, 0 replies, Live community
 * activity" (found 2026-12-22), which told a new visitor nobody is here. Now a
 * quiet week offers a thread to join, and with nothing true to say the strip
 * isn't there. It never calls that thread the latest: the forum lists pinned
 * threads first, so the first page can't prove which one is.
 */
import { memo } from "react";
import { Link } from "wouter";
import { ArrowRight, MessageCircle } from "lucide-react";

type Thread = { id: number; title: string; createdAt: Date | string; lastReplyAt?: Date | string | null };

const STRIP = "flex items-center px-4 bg-[#7dd87d]/25 border-y border-[#7dd87d]/30 text-sm text-white";

const lastActive = (t: Thread) => new Date(t.lastReplyAt ?? t.createdAt).getTime() || 0;

/** The thread with the most recent activity, wherever pinning put it. */
export function freshestThread<T extends Thread>(threads: readonly T[]): T | null {
  return threads.reduce<T | null>((best, t) => (!best || lastActive(t) > lastActive(best) ? t : best), null);
}

export const CommunityPulse = memo(function CommunityPulse({
  posts,
  replies,
  loading,
  thread,
}: {
  posts: number;
  replies: number;
  loading: boolean;
  thread: Thread | null;
}) {
  // Holds its height so the page doesn't move when the numbers arrive.
  if (loading) return <div aria-hidden="true" className={`${STRIP} min-h-11`} />;

  if (posts > 0 || replies > 0) {
    return (
      <div className={`${STRIP} gap-6 py-2`}>
        <span className="flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-[#7dd87d] animate-pulse" />
          {posts > 0 ? `${posts} ${posts === 1 ? "post" : "posts"} this week` : `${replies} ${replies === 1 ? "reply" : "replies"} this week`}
        </span>
        {posts > 0 && replies > 0 && <span>{replies} {replies === 1 ? "reply" : "replies"}</span>}
        <span className="ml-auto text-xs text-[#7dd87d]">Live community activity</span>
      </div>
    );
  }

  if (!thread) return null;
  return (
    <div className={STRIP}>
      <Link
        href={`/community/post/${thread.id}`}
        className="group mx-auto inline-flex min-h-11 max-w-4xl items-center gap-2 rounded py-2 leading-snug focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
      >
        <MessageCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>
          Pick up a conversation:{" "}
          <span className="font-semibold underline underline-offset-4 decoration-white/50 group-hover:decoration-white">{thread.title}</span>
        </span>
        <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
      </Link>
    </div>
  );
});
