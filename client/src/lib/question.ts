/**
 * Whether a question to the server got no answer. Apart from what is drawn for
 * it (components/DidNotLoad.tsx), because useAuth asks it on every page, in
 * the first download.
 */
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
  isFetchedAfterMount?: boolean;
};

/**
 * True once a query has given up, or has no connection, with nothing to show.
 * With something to show it is false, whatever became of the last try: a page
 * somebody is reading, or writing in, stays. It stays true while trying again,
 * so that what is under it doesn't come and go. React Query's own `isError` and
 * `isLoading` get both of these wrong for a page. A failure from before this
 * page opened doesn't count: somebody who comes back sees it load.
 */
export function didNotLoad(query: Question): boolean {
  const failedHere = !!query.isFetchedAfterMount && (query.errorUpdateCount ?? 0) > 0;
  return query.data === undefined && (!!query.isError || failedHere || !!query.isPaused);
}

/** The last failure of each query. React Query forgets it the moment it tries again. */
const lastFailure = new WeakMap<object, unknown>();
export function failureOf(query: Question): { message?: string; data?: { code?: string } | null } | undefined {
  if (query.error && query.refetch) lastFailure.set(query.refetch, query.error);
  return (query.error ?? (query.refetch && lastFailure.get(query.refetch)) ?? undefined) as ReturnType<typeof failureOf>;
}

const ANSWERS = ["NOT_FOUND", "FORBIDDEN", "BAD_REQUEST", "UNAUTHORIZED"];
/**
 * The server did answer, and said no. "There is no such thread" is an answer,
 * and telling somebody that their thread was removed because the signal dropped
 * isn't true.
 */
export const saidNo = (query: Question) => ANSWERS.includes(failureOf(query)?.data?.code ?? "");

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
