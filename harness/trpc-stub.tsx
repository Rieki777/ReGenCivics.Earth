/**
 * tRPC stand-in for the UI harness.
 *
 * The real client needs a server, a session, and a CSRF token. The harness has
 * none of those on purpose: it exists so a component can be looked at without
 * the dev CSP, the prod OAuth redirect, or a live database in the way.
 *
 * A deep Proxy answers any `trpc.<router>.<procedure>.useQuery()` call. Stories
 * fill `mockData` with canned responses keyed by the dotted procedure path
 * ("harvest.publicationReview"); anything a story does not stub returns
 * undefined, which is the same thing a component sees before its first fetch
 * resolves. A function is called with the query's input, for a page that asks
 * one procedure two questions. Flags beside the key set the other moments:
 * ".loading" and ".error" for a query, ".hasNextPage", ".loadingMore" and
 * ".errorMore" for an infinite one. Mutations are no-ops that fire onSuccess so optimistic UI still
 * settles.
 */

type AnyRec = Record<string, unknown>;

/** Canned query responses, keyed by dotted procedure path. Stories write here. */
export const mockData: AnyRec = {};

/** Mutation calls (and requests for a next page) recorded during a render, so a story can assert on them. */
export const mutationLog: Array<{ path: string; input: unknown }> = [];

/** What a query for `key` answers: the canned value, or the story's own function of the input. */
function canned(key: string, input?: unknown): unknown {
  const value = mockData[key];
  return typeof value === "function" ? value(input) : value;
}

/** The answer that says no, for a story that set one, and which presses have had theirs. */
const refusalOf = (key: string) => {
  const words = mockData[`${key}.refuses`];
  return typeof words === "string" ? Object.assign(new Error(words), { data: { code: "BAD_REQUEST" } }) : null;
};
const refused = new Set<string>();

function makeProxy(path: string[]): any {
  // The target is callable so `trpc.foo.bar()` never throws, even unstubbed.
  const target = () => undefined;
  return new Proxy(target, {
    get(_t, prop) {
      if (typeof prop === "symbol") return undefined;
      const key = path.join(".");

      if (prop === "useQuery") {
        return (input?: unknown) => {
          // `true` is a request that never got through; an Error is the server's own answer, with its code.
          const failure = mockData[`${key}.error`];
          const failed = failure === true || failure instanceof Error;
          const data = failed ? undefined : canned(key, input);
          return {
            data,
            // React Query stamps every result. The session board reads it to set
            // its clock offset; without it the running clock read NaN:NaN.
            dataUpdatedAt: data === undefined ? 0 : Date.now(),
            // `mockData["events.list.loading"] = true` holds a query on its first fetch.
            isLoading: mockData[`${key}.loading`] === true,
            isPending: mockData[`${key}.loading`] === true,
            isFetching: false,
            isPaused: false,
            isError: failed,
            isSuccess: data !== undefined,
            isFetchedAfterMount: failed || data !== undefined,
            // Stays up while a failed query tries again, which isError doesn't.
            errorUpdateCount: failed ? 1 : 0,
            error: failure instanceof Error ? failure : failed ? new Error("The harness was told to fail this one.") : null,
            // `mockData["events.list.onRefetch"] = () => ...` hears that it was asked again.
            refetch: () => {
              (mockData[`${key}.onRefetch`] as (() => void) | undefined)?.();
              return Promise.resolve();
            },
          };
        };
      }
      if (prop === "useInfiniteQuery") {
        // One page: stub the page itself, `{ posts: [...] }`.
        return (input?: unknown) => {
          const failed = mockData[`${key}.error`] === true;
          const failedMore = mockData[`${key}.errorMore`] === true;
          const loadingMore = mockData[`${key}.loadingMore`] === true;
          const page = failed ? undefined : canned(key, input);
          return {
            data: page === undefined ? undefined : { pages: [page], pageParams: [undefined] },
            isLoading: false,
            isError: failed || failedMore,
            isFetching: loadingMore,
            isFetchingNextPage: loadingMore,
            hasNextPage: mockData[`${key}.hasNextPage`] === true,
            fetchNextPage: () => { mutationLog.push({ path: `${key}.fetchNextPage`, input }); return Promise.resolve(); },
            refetch: () => Promise.resolve(),
          };
        };
      }
      if (prop === "useMutation") {
        // onSuccess can sit on the hook or on the call; fire both, like tRPC.
        // `mockData["x.y.refuses"] = "words"` answers with that refusal instead.
        return (hookOpts?: { onSuccess?: (d: unknown, sent?: unknown) => void; onError?: (e: unknown) => void }) => ({
          mutate: (input?: unknown, opts?: { onSuccess?: (d: unknown, sent?: unknown) => void; onSettled?: () => void }) => {
            mutationLog.push({ path: key, input });
            const refusal = refusalOf(key);
            if (refusal) {
              refused.add(key);
              hookOpts?.onError?.(refusal);
            } else {
              const result = mockData[`${key}.result`] ?? { ok: true };
              // With what was sent, as the real one does.
              hookOpts?.onSuccess?.(result, input);
              opts?.onSuccess?.(result, input);
            }
            opts?.onSettled?.();
          },
          mutateAsync: async (input?: unknown) => {
            mutationLog.push({ path: key, input });
            const refusal = refusalOf(key);
            if (refusal) throw refusal;
            return mockData[`${key}.result`] ?? { ok: true };
          },
          isPending: false,
          isError: refused.has(key) && refusalOf(key) !== null,
          error: refused.has(key) ? refusalOf(key) : null,
          reset: () => undefined,
        });
      }
      if (prop === "useUtils" || prop === "useContext") return () => makeProxy([]);
      // Terminal cache verbs: `utils.harvest.listFeed.invalidate()`.
      if (prop === "invalidate" || prop === "refetch" || prop === "reset" || prop === "cancel") {
        return () => Promise.resolve();
      }
      return makeProxy([...path, String(prop)]);
    },
    apply() {
      // A direct read, `utils.client.sessionBoard.adminExport.query()` or
      // `utils.sessionBoard.get.fetch()`, answers from the same canned data.
      // Decided on the call, not the property, so a procedure that is itself
      // named "query" (`trpc.globalSearch.query.useQuery`) still resolves.
      const last = path[path.length - 1];
      if (last === "query" || last === "fetch") {
        return Promise.resolve(canned(path.slice(0, -1).join(".").replace(/^client\./, "")));
      }
      return undefined;
    },
  });
}

export const trpc = makeProxy([]);
export default trpc;
