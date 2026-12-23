import { useLayoutEffect, useRef, type ReactNode } from "react";

/** What these need from a query. */
type Loadable = { data: unknown; errorUpdateCount: number; isPaused: boolean; isFetching: boolean; refetch: () => unknown };

/**
 * True once a query has given up, or has no connection, with nothing to show.
 *
 * Until 2026-12-23 the pages asked only whether a query was still loading, so
 * one that failed read as an empty Quest: "No Upgrades yet", on a Quest that
 * had three. It stays true while trying again, so the page under it doesn't
 * come and go; `isError` and `isLoading` both flip back the moment it starts.
 */
export function didNotLoad(query: Loadable): boolean {
  return query.data === undefined && (query.errorUpdateCount > 0 || query.isPaused);
}

/** Says what didn't load, with a way to try again. `focusId` takes the focus once it has, because this button goes. */
export function DidNotLoad({ query, focusId = "up-main", children }: { query: Loadable; focusId?: string; children: ReactNode }) {
  const button = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const el = button.current;
    return () => {
      if (!el || document.activeElement !== el) return;
      const next = document.getElementById(focusId);
      if (!next) return;
      if (!next.hasAttribute("tabindex")) next.tabIndex = -1;
      next.focus({ preventScroll: true });
    };
  }, [focusId]);
  return (
    <div className="up-callout up-quest-block">
      <p className="up-p" role="status">{children}</p>
      <button
        ref={button}
        type="button"
        className="up-btn up-btn-ghost"
        aria-disabled={query.isFetching}
        onClick={() => {
          if (!query.isFetching) query.refetch();
        }}
      >
        {query.isFetching ? "Trying again" : "Try again"}
      </button>
    </div>
  );
}
