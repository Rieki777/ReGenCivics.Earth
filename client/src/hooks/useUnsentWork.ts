import { useEffect, useRef, type RefObject } from "react";
import { registerUnsentWords } from "@/lib/unsentWords";

/**
 * Tells the page's reloads (lib/unsentWords.ts) that this component holds
 * work the person hasn't sent, for work that is not in a field on screen: a
 * step form's earlier steps, an editor's document, a voice companion's
 * answers. Pass false once the work is sent. The check goes when the
 * component unmounts.
 *
 * Work on a page the person has left stops counting, as for fields: while
 * the next page loads, React keeps the old one mounted but hidden. A
 * component that lives across pages (a composer in a dialog over every page)
 * passes its element (drawn), and counts on any page while it is drawn.
 * Work a draft keeps through a reload passes kept: it still holds the page,
 * but the offer of a new version doesn't say it would be lost.
 *
 *   useUnsentWork(step > 1 || name.trim() !== "");
 *   useUnsentWork(() => editorHasWords(), !sent, { drawn: containerRef });
 */
export function useUnsentWork(
  dirty: boolean | (() => boolean),
  enabled = true,
  opts: { drawn?: RefObject<HTMLElement | null>; kept?: boolean } = {},
): void {
  const { drawn, kept = false } = opts;
  const latest = useRef(dirty);
  latest.current = dirty;
  const on = useRef(enabled);
  on.current = enabled;
  const page = useRef(typeof window === "undefined" ? "" : window.location.pathname);
  useEffect(
    () =>
      registerUnsentWords(() => {
        if (!on.current) return false;
        if (page.current !== window.location.pathname) {
          const el = drawn?.current;
          if (!el || !el.isConnected || el.getClientRects().length === 0) return false;
        }
        const d = latest.current;
        return typeof d === "function" ? d() : d;
      }, { kept }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
}
