/**
 * What somebody has saved, for a form that saves by itself.
 *
 * Such a form writes over what the server has. Opened without knowing what
 * that is, it wrote this browser's older copy over newer words, and an empty
 * list over the documents (2026-12-24). So the row counts only once it has
 * been read since the page opened, and until then there is no form: `failed`
 * draws a DidNotLoad, and `data === undefined` a spinner.
 *
 *   const saved = useSavedRow(trpc.x.mine.useQuery(undefined, { ...readNow, enabled: !!user }));
 */
import { useRef } from "react";
import { honest, type Question } from "@/components/DidNotLoad";

/**
 * Read it again when the page opens, whatever is remembered from a page before.
 * Not refetchOnMount: "always", which does nothing for a question that waits
 * for the sign-in, and the page then turned its spinner for good.
 */
export const readNow = { staleTime: 0 } as const;

export function useSavedRow<Q extends Question & { isSuccess: boolean; isFetchedAfterMount: boolean }>(query: Q) {
  // Remembered, and not worked out from the time: a clock that was set back
  // took the form away while somebody was writing in it.
  const read = useRef(false);
  if (query.isFetchedAfterMount && query.isSuccess) read.current = true;
  return honest(Object.create(query, { data: { get: () => (read.current ? query.data : undefined) } }) as Q);
}
