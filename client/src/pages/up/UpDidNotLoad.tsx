/**
 * "It didn't load", in United Planet's clothes. When that is so, what the button
 * does and where the keyboard goes on are the hub's (components/DidNotLoad.tsx).
 */
import type { ReactNode } from "react";
import { useTryAgain, type Question } from "@/components/DidNotLoad";

export { didNotLoad } from "@/components/DidNotLoad";

/** Says what didn't load, with a way to try again. `focusId` takes the focus once it has, because this button goes. */
export function DidNotLoad({ query, focusId = "up-main", children }: { query: Question; focusId?: string; children: ReactNode }) {
  return (
    <div className="up-callout up-quest-block">
      <p className="up-p" role="status">{children}</p>
      <button {...useTryAgain(query, focusId)} className="up-btn up-btn-ghost" />
    </div>
  );
}
