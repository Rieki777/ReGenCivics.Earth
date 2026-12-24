/** How the site asks the server for things (main.tsx), and how its tests do (test/realQueries.tsx). */
import { onlineManager, type DefaultOptions } from "@tanstack/react-query";
import { pressFailed } from "@/lib/pressFailed";

export const queryDefaults: DefaultOptions = {
  queries: {
    // Keep data fresh for 60s, prevents redundant refetches on tab switch / navigation
    staleTime: 60_000,
    // Keep unused query data in cache for 5 minutes
    gcTime: 5 * 60_000,
    // Ask even when the phone says it has no signal. Left to wait, a query is
    // neither loading nor failed, and pages took that for "nothing here yet":
    // somebody on a train read "No application yet". Asked, it fails, the page
    // says so, and it is asked again by itself when the signal is back.
    networkMode: "always",
    refetchOnReconnect: true,
    // A no is an answer, and asking twice more won't change it. Read by its
    // code: most of them carry a sentence for people, and the word "FORBIDDEN"
    // wasn't in it, so "not found" took three seconds to show.
    retry: (failureCount, error: unknown) => {
      if (!onlineManager.isOnline()) return false;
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
