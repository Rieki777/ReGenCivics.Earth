import { createContext, Fragment, useContext, type ReactNode } from "react";
import { getPagePiece, wordParts, type UpPageWordKey } from "@shared/upPageWords";
import { NO_UP_WORDS, type UpWords } from "@shared/upWords";

/**
 * The words United Planet's editors have changed, for every page to read
 * (shared/upWords.ts). The server wraps its first paint in this and the app
 * wraps every page in it (UpWordsFromPage.tsx), so it may import only React
 * and @shared/up*. With no provider a page shows the words in the code.
 */
const UpWordsContext = createContext<UpWords>(NO_UP_WORDS);

export const UpWordsProvider = UpWordsContext.Provider;
export const useUpWords = (): UpWords => useContext(UpWordsContext);

/** Which words may be changed on the page now. Null for everyone except an editor who is editing. */
export type MayEdit = (key: string) => boolean;
const UpMarksContext = createContext<MayEdit | null>(null);
export const UpMarksProvider = UpMarksContext.Provider;

/**
 * Words an editor can change, whatever drew them. Adds nothing to the page
 * until an editor is editing it, so the server's drawing and the app's stay
 * the same. A press on the mark opens those words (UpEditTools.tsx). It is a
 * <data> because up.css styles the spans inside some headings, and a heading
 * marked with one changed its look while it was being edited (2026-12-31).
 */
export function Marked({ k, children }: { k: string; children: ReactNode }) {
  const mayEdit = useContext(UpMarksContext);
  return mayEdit?.(k) ? <data className="up-editable" value={k} data-up-word={k}>{children}</data> : <>{children}</>;
}

/** One piece of a page's wording (shared/upPageWords.ts). `fill` draws what the site fills in, where plain words won't do. */
export function Word({ k, fill }: { k: UpPageWordKey; fill?: Readonly<Record<string, ReactNode>> }) {
  const words = useUpWords();
  const piece = getPagePiece(k);
  return (
    <Marked k={k}>
      {wordParts(words[k] || piece.words, piece.fills).map((part, i) =>
        typeof part === "string" ? part : <Fragment key={i}>{fill?.[part.fill] ?? piece.fills![part.fill]}</Fragment>,
      )}
    </Marked>
  );
}
