/**
 * "It didn't load" is not "there is nothing here". A list or a page that could
 * not load says so and offers to try again. The empty words ("No messages yet")
 * belong to an answer that came back empty: shown for a failure, they told
 * people with conversations that they had none (2026-12-23).
 *
 *   const posts = honest(trpc.forum.posts.useQuery());
 *   posts.failed ? <DidNotLoad query={posts}>The threads didn't load.</DidNotLoad> : ...
 *
 * United Planet draws the same thing in its own clothes (pages/up/UpDidNotLoad.tsx).
 */
import { useLayoutEffect, useRef, type ReactNode } from "react";

/** What these need from a query. */
export type Question = {
  data: unknown;
  refetch: () => unknown;
  error?: unknown;
  isError?: boolean;
  isFetching?: boolean;
  isPaused?: boolean;
  isLoading?: boolean;
  isPending?: boolean;
  errorUpdateCount?: number;
};

/**
 * True once a query has given up, or has no connection, with nothing to show.
 * With something to show it is false, whatever became of the last try: a page
 * somebody is reading, or writing in, stays. It stays true while trying again,
 * so that what is under it doesn't come and go. React Query's own `isError` and
 * `isLoading` get both of these wrong for a page.
 */
export function didNotLoad(query: Question): boolean {
  return query.data === undefined && (!!query.isError || (query.errorUpdateCount ?? 0) > 0 || !!query.isPaused);
}

/** The last failure of each query. React Query forgets it the moment it tries again. */
const lastFailure = new WeakMap<object, unknown>();
function failureOf(query: Question): { message?: string; data?: { code?: string } | null } | undefined {
  if (query.error && query.refetch) lastFailure.set(query.refetch, query.error);
  return (query.error ?? (query.refetch && lastFailure.get(query.refetch)) ?? undefined) as ReturnType<typeof failureOf>;
}

const ANSWERS = ["NOT_FOUND", "FORBIDDEN", "BAD_REQUEST", "UNAUTHORIZED"];
/**
 * The server did answer, and said no. "There is no such thread" is an answer,
 * and telling somebody that their thread was removed because the signal dropped
 * isn't true.
 */
const saidNo = (query: Question) => ANSWERS.includes(failureOf(query)?.data?.code ?? "");

type Honest = {
  /** Nothing to show, and it isn't on its way by itself: draw a DidNotLoad. */
  failed: boolean;
  /** The same, unless the server's answer was no: for a page with words of its own for "not found". */
  unanswered: boolean;
};

/** A query that knows all this. `isLoading` is only the first time, so a loading picture never takes the place of "Try again". */
export function honest<Q extends Question>(query: Q): Q & Honest {
  // Built on the query and not copied from it: React Query notes which parts a
  // page reads, and draws it again only for those.
  return Object.create(query, {
    failed: { get: () => didNotLoad(query) },
    unanswered: { get: () => didNotLoad(query) && !saidNo(query) },
    isLoading: { get: () => !!query.isLoading && !didNotLoad(query) },
    isPending: { get: () => !!query.isPending && !didNotLoad(query) },
  }) as Q & Honest;
}

/**
 * The button that asks again. It keeps the keyboard's place while it works, and
 * when it goes, because the answer came, the focus goes on from where it stood:
 * to `focusId`, or to the box the words were in.
 */
export function useTryAgain(query: Question, focusId?: string) {
  const ref = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const button = ref.current;
    const around: HTMLElement[] = [];
    for (let el = button?.parentElement?.parentElement; el && el !== document.body; el = el.parentElement) around.push(el);
    return () => {
      if (!button || document.activeElement !== button) return;
      const goOn = () => {
        const next = (focusId ? document.getElementById(focusId) : null) ?? around.find((el) => el.isConnected);
        if (!next) return;
        if (!next.hasAttribute("tabindex")) next.tabIndex = -1;
        next.focus({ preventScroll: true });
      };
      // With an id it is there already. The box around may be on its way out too.
      if (focusId) goOn();
      else queueMicrotask(() => { if (!document.activeElement || document.activeElement === document.body) goOn(); });
    };
  }, [focusId]);
  return {
    ref,
    type: "button" as const,
    "aria-disabled": !!query.isFetching,
    onClick: () => { if (!query.isFetching) query.refetch(); },
    children: query.isFetching ? "Trying again" : "Try again",
  };
}

export function DidNotLoad({ query, children, className = "text-[#1a472a]" }: {
  query: Question;
  /** The sentence, such as "Your messages didn't load." */
  children: ReactNode;
  /** The colour of the words, for the ground they stand on. */
  className?: string;
}) {
  const button = useTryAgain(query);
  const failure = failureOf(query);
  const box = `flex flex-col items-center gap-3 px-6 py-10 text-center text-sm ${className}`;
  // Asking again won't change a no. The server wrote its reason for people.
  if (saidNo(query)) {
    return (
      <div role="status" className={box}>
        <p>{failure?.message && failure.message !== failure.data?.code ? failure.message : "Your account can't see this."}</p>
      </div>
    );
  }
  return (
    <div className={box}>
      <p role="alert">{children}</p>
      <button
        {...button}
        className="min-h-11 rounded-full border border-current px-5 font-semibold hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current aria-disabled:cursor-wait"
      />
    </div>
  );
}
