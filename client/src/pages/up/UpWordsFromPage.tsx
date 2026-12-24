import { useState, type ReactNode } from "react";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { NO_UP_WORDS, UP_WORDS_TAG, type UpWords } from "@shared/upWords";
import { UpWordsProvider } from "./UpWords";

/** The edited words the server put in this page, or null when it sent none. */
export function wordsInPage(): UpWords | null {
  try {
    const sent: unknown = JSON.parse(document.getElementById(UP_WORDS_TAG)?.textContent ?? "null");
    if (!sent || typeof sent !== "object" || Array.isArray(sent)) return null;
    return Object.fromEntries(Object.entries(sent).filter((e): e is [string, string] => typeof e[1] === "string"));
  } catch {
    return null;
  }
}

/**
 * Gives every page the edited words. They come inside the page, the same set
 * the server drew its first paint from, so the app draws the same words and
 * a visitor asks for nothing. Only a page that arrived without them asks.
 *
 * Someone signed in asks once more, and an editor gets the words from the
 * table: the page may come from another server than the one that took what they
 * just saved. An editor's own save replaces both (useWordsSaved).
 */
export function UpWordsFromPage({ children }: { children: ReactNode }) {
  const [sent] = useState(wordsInPage);
  const current = trpc.upWords.current.useQuery(undefined, { initialData: sent ? { words: sent } : undefined, staleTime: Infinity, refetchOnWindowFocus: false });
  const { isAuthenticated } = useAuth();
  const newest = trpc.upWords.newestForEditor.useQuery(undefined, { enabled: isAuthenticated, staleTime: Infinity, refetchOnWindowFocus: false });
  return <UpWordsProvider value={newest.data?.words ?? current.data?.words ?? NO_UP_WORDS}>{children}</UpWordsProvider>;
}

/** Shows a stored save on every page of this app at once. Null words mean the words in the code are back. */
export function useWordsSaved(): (key: string, words: string | null) => Promise<void> {
  const utils = trpc.useUtils();
  return async (key, words) => {
    // An answer still on its way was read before this save.
    await utils.upWords.newestForEditor.cancel();
    const next = { ...(utils.upWords.newestForEditor.getData()?.words ?? utils.upWords.current.getData()?.words) };
    if (words === null) delete next[key];
    else next[key] = words;
    utils.upWords.current.setData(undefined, { words: next });
    utils.upWords.newestForEditor.setData(undefined, { words: next });
  };
}
