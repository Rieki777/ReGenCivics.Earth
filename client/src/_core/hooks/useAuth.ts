import { honest, type Question } from "@/components/DidNotLoad";
import { getLoginUrl } from "@/const";
import { dropApplyCopy } from "@/lib/applyCopy";
import { trpc } from "@/lib/trpc";
import { TRPCClientError } from "@trpc/client";
import { useCallback, useEffect, useMemo } from "react";

type UseAuthOptions = {
  redirectOnUnauthenticated?: boolean;
  redirectPath?: string;
};

/**
 * Auth hook. Uses JWT cookie auth (Google OAuth, Apple OAuth, Email Magic Links).
 */
export function useAuth(options?: UseAuthOptions) {
  return useLegacyAuth(options);
}

// ─── Legacy path ────────────────────────────────────────────────────────────

function useLegacyAuth(options?: UseAuthOptions) {
  const { redirectOnUnauthenticated = false, redirectPath = getLoginUrl() } =
    options ?? {};
  const utils = trpc.useUtils();

  const meQuery = trpc.auth.me.useQuery(undefined, {
    retry: false,
    refetchOnWindowFocus: false,
  });

  // Only the first try since this piece of the page came. Asked again after a
  // failure, "loading" took the page away, putting it back asked again, and
  // /profile asked 50 times a second while the server was in trouble. Counted
  // for the whole visit, one early failure sent members away from every page
  // that opened later, before their own answer had come (2026-12-24).
  const firstTry = meQuery.isLoading && !meQuery.isFetchedAfterMount;

  // Nobody knows yet: the question failed, or waits for a signal. `user` is
  // null then too, as it is for somebody signed out, so a member read "Sign in"
  // until the next answer. After a failure it stays true while asking again, so
  // nothing comes and goes. A question that waited for a signal is asked for the
  // first time when the signal is back: that is `loading`, and then the answer.
  // It is false once there is an answer, also when that is a no.
  const answerUnknown = honest(meQuery).unanswered;

  const logoutMutation = trpc.auth.logout.useMutation({
    onSuccess: () => {
      utils.auth.me.setData(undefined, null);
    },
  });

  const logout = useCallback(async () => {
    try {
      await logoutMutation.mutateAsync();
    } catch (error: unknown) {
      if (
        error instanceof TRPCClientError &&
        error.data?.code === "UNAUTHORIZED"
      ) {
        return;
      }
      throw error;
    } finally {
      dropApplyCopy();
      utils.auth.me.setData(undefined, null);
      await utils.auth.me.invalidate();
    }
  }, [logoutMutation, utils]);

  const state = useMemo(() => {
    return {
      user: meQuery.data ?? null,
      loading: firstTry || logoutMutation.isPending,
      error: meQuery.error ?? logoutMutation.error ?? null,
      isAuthenticated: Boolean(meQuery.data),
      answerUnknown,
    };
  }, [
    meQuery.data,
    meQuery.error,
    firstTry,
    answerUnknown,
    logoutMutation.error,
    logoutMutation.isPending,
  ]);

  useEffect(() => {
    if (!redirectOnUnauthenticated) return;
    if (firstTry || logoutMutation.isPending) return;
    if (state.user) return;
    // No answer is no reason to send a member away. This runs again when it comes.
    if (answerUnknown) return;
    if (typeof window === "undefined") return;
    if (window.location.pathname === redirectPath) return;
    window.location.href = redirectPath;
  }, [
    redirectOnUnauthenticated,
    redirectPath,
    logoutMutation.isPending,
    firstTry,
    answerUnknown,
    state.user,
  ]);

  return {
    ...state,
    /** For AskWhoAgain: the question itself, to ask again and to see that it is under way. */
    question: meQuery as Question,
    refresh: () => meQuery.refetch(),
    logout,
    login: null as null, // caller should use AuthDialog instead
  };
}
