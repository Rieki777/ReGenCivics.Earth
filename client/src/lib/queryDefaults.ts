/** How the site asks the server for things (main.tsx), and how its tests do (test/realQueries.tsx). */
import type { DefaultOptions } from "@tanstack/react-query";
import { pressFailed } from "@/lib/pressFailed";

export const queryDefaults: DefaultOptions = {
  queries: {
    // Keep data fresh for 60s, prevents redundant refetches on tab switch / navigation
    staleTime: 60_000,
    // Keep unused query data in cache for 5 minutes
    gcTime: 5 * 60_000,
    // Without a signal a question waits and goes by itself when there is one:
    // React Query's own rule, and no networkMode here on purpose. With "always"
    // every re-read behind an open page became an error, and four pages threw
    // away what somebody was reading (a reader with 147 pages, 2026-12-24). A
    // page that has nothing to show yet learns of the wait from honest().
    // A no is an answer, and asking twice more won't change it. Read by its
    // code: most of them carry a sentence for people, and the word "FORBIDDEN"
    // wasn't in it, so "not found" took three seconds to show.
    retry: (failureCount, error: unknown) => {
      const { message = "", data } = (error ?? {}) as { message?: string; data?: { code?: string } | null };
      if (["UNAUTHORIZED", "FORBIDDEN", "NOT_FOUND", "BAD_REQUEST"].some((no) => data?.code === no || message.includes(no))) return false;
      return failureCount < 2;
    },
  },
  mutations: {
    // Only for presses that bring no onError of their own.
    onError: pressFailed,
  },
};
