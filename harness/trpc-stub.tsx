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
 * resolves. `mockData["<path>.failed"] = true` stands for a query that gave up.
 * Mutations are no-ops that fire onSuccess so optimistic UI still
 * settles.
 */

type AnyRec = Record<string, unknown>;

/** Canned query responses, keyed by dotted procedure path. Stories write here. */
export const mockData: AnyRec = {};

/** Mutation calls recorded during a render, so a story can assert on them. */
export const mutationLog: Array<{ path: string; input: unknown }> = [];

function makeProxy(path: string[]): any {
  // The target is callable so `trpc.foo.bar()` never throws, even unstubbed.
  const target = () => undefined;
  return new Proxy(target, {
    get(_t, prop) {
      if (typeof prop === "symbol") return undefined;
      const key = path.join(".");

      if (prop === "useQuery") {
        return () => ({
          data: mockData[key],
          // React Query stamps every result. The session board reads it to set
          // its clock offset; without it the running clock read NaN:NaN.
          dataUpdatedAt: mockData[key] === undefined ? 0 : Date.now(),
          isLoading: false,
          isPending: false,
          isFetching: false,
          isPaused: false,
          isError: mockData[`${key}.failed`] === true,
          errorUpdateCount: mockData[`${key}.failed`] === true ? 1 : 0,
          error: null,
          refetch: () => Promise.resolve(),
        });
      }
      if (prop === "useInfiniteQuery") {
        // One page, and no more after it: stub the page itself, `{ posts: [...] }`.
        return () => ({
          data: mockData[key] === undefined ? undefined : { pages: [mockData[key]], pageParams: [undefined] },
          isLoading: false,
          isError: false,
          hasNextPage: false,
          isFetchingNextPage: false,
          fetchNextPage: () => Promise.resolve(),
        });
      }
      if (prop === "useMutation") {
        // onSuccess can sit on the hook or on the call; fire both, like tRPC.
        return (hookOpts?: { onSuccess?: (d: unknown) => void }) => ({
          mutate: (input?: unknown, opts?: { onSuccess?: (d: unknown) => void }) => {
            mutationLog.push({ path: key, input });
            const result = mockData[`${key}.result`] ?? { ok: true };
            hookOpts?.onSuccess?.(result);
            opts?.onSuccess?.(result);
          },
          mutateAsync: async (input?: unknown) => {
            mutationLog.push({ path: key, input });
            return mockData[`${key}.result`] ?? { ok: true };
          },
          isPending: false,
          isError: false,
          error: null,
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
        return Promise.resolve(mockData[path.slice(0, -1).join(".").replace(/^client\./, "")]);
      }
      return undefined;
    },
  });
}

export const trpc = makeProxy([]);
export default trpc;
