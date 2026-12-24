import { createContext, useContext } from "react";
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
