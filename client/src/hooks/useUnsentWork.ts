import { useEffect, useRef } from "react";
import { registerUnsentWords } from "@/lib/unsentWords";

/**
 * Tells the page's reloads (lib/unsentWords.ts) that this component holds
 * work the person hasn't sent, for work that is not in a field on screen: a
 * step form's earlier steps, an editor's document, a voice companion's
 * answers. Pass false once the work is sent. The check goes when the
 * component unmounts.
 *
 *   useUnsentWork(step > 1 || name.trim() !== "");
 *   useUnsentWork(() => editorHasWords(), !sent);
 */
export function useUnsentWork(dirty: boolean | (() => boolean), enabled = true): void {
  const latest = useRef(dirty);
  latest.current = dirty;
  const on = useRef(enabled);
  on.current = enabled;
  useEffect(
    () =>
      registerUnsentWords(() => {
        if (!on.current) return false;
        const d = latest.current;
        return typeof d === "function" ? d() : d;
      }),
    [],
  );
}
