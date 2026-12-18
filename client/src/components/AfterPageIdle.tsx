/**
 * Mounts its children, lazily loaded site chrome, once the page is idle
 * (client/src/lib/pageIdle.ts), so their chunks don't compete with the
 * page's own on a slow phone.
 *
 * Overlays that open on a window event (the More menu on "open-mobile-more",
 * the command palette on "open-command-palette") would miss a tap that lands
 * before they mount. List those events in `replay`: one arriving early mounts
 * the children at once, and it is sent again after they have mounted and
 * started listening.
 */
import { Component, Suspense, useEffect, useState, type ReactNode } from "react";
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
  const [missed, setMissed] = useState<CustomEvent[]>([]);

  useEffect(() => {
    if (idle || !replay?.length) return;
    const onEvent = (e: Event) => {
      if (resent.has(e)) return;
      setMissed((m) => [...m, e as CustomEvent]);
    };
    replay.forEach((type) => window.addEventListener(type, onEvent));
    return () => replay.forEach((type) => window.removeEventListener(type, onEvent));
  }, [idle, replay]);

  if (!idle && missed.length === 0) return null;
  return (
    <QuietBoundary>
      <Suspense fallback={null}>
        {children}
        {/* After the children: its effect runs once theirs have added their listeners. */}
        <Resend events={missed} />
      </Suspense>
    </QuietBoundary>
  );
}

function Resend({ events }: { events: CustomEvent[] }) {
  // Only what was missed before mounting; later events reach the children directly.
  const [toSend] = useState(events);
  useEffect(() => {
    for (const e of toSend) {
      const again = new CustomEvent(e.type, { detail: e.detail });
      resent.add(again);
      window.dispatchEvent(again);
    }
  }, [toSend]);
  return null;
}
