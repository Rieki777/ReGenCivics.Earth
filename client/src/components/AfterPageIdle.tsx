/**
 * Mounts its children, lazily loaded site chrome, once the page is idle
 * (client/src/lib/pageIdle.ts), so their chunks don't compete with the
 * page's own on a slow phone.
 *
 * Overlays that open on a window event (the More menu on "open-mobile-more",
 * the command palette on "open-command-palette") would miss a tap that lands
 * before they mount. List those events in `replay`: one arriving early mounts
 * the children at once, and it is sent again after they have mounted and
 * started listening. Early means until then, and not until the page is idle:
 * the finger going down ends the idle wait, while the menu's file has only
 * just been asked for, and the tap that followed reached nobody. The menus
 * come after the page now, so that was every first tap on Home or Search in
 * the page's first seconds on a slow phone (2026-12-25).
 */
import { Component, Suspense, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { usePageIdle } from "@/lib/pageIdle";

/**
 * Shows nothing if a piece of lazily loaded chrome fails (its chunk 404s on a
 * tab left open across a deploy, say). Without it the failure reached App's
 * boundary and replaced the whole page with the error screen; a missing
 * footer or menu should not cost the page. main.tsx still reloads once on a
 * stale chunk ("vite:preloadError").
 */
export class QuietBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

// Events this component sent itself, so its own listener ignores them.
const resent = new WeakSet<Event>();

export function AfterPageIdle({
  replay,
  children,
}: {
  /** Window events the children listen for; keep the array stable (a module constant). */
  replay?: readonly string[];
  children: ReactNode;
}) {
  const idle = usePageIdle();
  const missed = useRef<CustomEvent[]>([]);
  const [asked, setAsked] = useState(false);
  /** The children are there, and listen for themselves. */
  const [here, setHere] = useState(false);

  useEffect(() => {
    if (here || !replay?.length) return;
    const onEvent = (e: Event) => {
      if (resent.has(e)) return;
      missed.current.push(e as CustomEvent);
      setAsked(true);
    };
    replay.forEach((type) => window.addEventListener(type, onEvent));
    return () => replay.forEach((type) => window.removeEventListener(type, onEvent));
  }, [here, replay]);

  if (!idle && !asked) return null;
  return (
    <QuietBoundary>
      <Suspense fallback={null}>
        {children}
        {/* After the children: its effect runs once theirs have added their listeners. */}
        <Resend missed={missed} then={setHere} />
      </Suspense>
    </QuietBoundary>
  );
}

/** Sends on, once, what came before the children listened. Later events reach them directly. */
function Resend({ missed, then }: { missed: RefObject<CustomEvent[]>; then: (here: true) => void }) {
  useEffect(() => {
    for (const e of missed.current.splice(0)) {
      const again = new CustomEvent(e.type, { detail: e.detail });
      resent.add(again);
      window.dispatchEvent(again);
    }
    then(true);
  }, [missed, then]);
  return null;
}
