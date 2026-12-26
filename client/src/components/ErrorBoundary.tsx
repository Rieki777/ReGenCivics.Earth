import { Component, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { track } from "@/lib/analytics";
import { dictationListening, hasUnsentWords } from "@/lib/unsentWords";
import { removeHubFirstPaint } from "@/lib/firstPaint";
import { STALE_PIECE } from "./PieceBoundary";
import { PAGE_GONE_EVENT } from "./serviceWorkerReload";

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
  prevPath: string;
  /** Its file was missed while there was no signal. */
  noSignal: boolean;
}

function clearCacheAndReload() {
  if (typeof window.caches !== "undefined") {
    window.caches.keys().then((names) => Promise.all(names.map((n) => caches.delete(n)))).then(() => {
      window.location.reload();
    });
  } else {
    window.location.reload();
  }
}

const signal = {
  subscribe: (tell: () => void) => {
    window.addEventListener("online", tell);
    window.addEventListener("offline", tell);
    return () => { window.removeEventListener("online", tell); window.removeEventListener("offline", tell); };
  },
  here: () => navigator.onLine,
};

/**
 * The page's own file couldn't be fetched. It comes by itself (ServiceWorkerRegister),
 * unless words somebody hasn't sent hold it: then it says so. A browser can be
 * wrong about having no signal, so the button asks the server itself, and opens
 * the page only when there is an answer. Opened without one, the browser's own
 * error page took the site's place, and a half-written message with it.
 */
function NoSignal() {
  const online = useSyncExternalStore(signal.subscribe, signal.here);
  const [held, setHeld] = useState(false);
  useEffect(() => {
    const look = () => setHeld(hasUnsentWords() || dictationListening());
    look();
    const timer = window.setInterval(look, 1000);
    return () => window.clearInterval(timer);
  }, []);
  const [asked, setAsked] = useState<"not yet" | "asking" | "no answer">("not yet");
  useEffect(() => setAsked("not yet"), [online]);
  const open = async () => {
    if (asked === "asking") return;
    setAsked("asking");
    // A server in trouble answers with an error page of its own, which is no better.
    const there = await fetch(window.location.pathname + window.location.search, { method: "HEAD", cache: "no-store" }).then((answer) => answer.status < 500, () => false);
    if (there) window.location.reload();
    else setAsked("no answer");
  };
  return (
    <section role="status" className="w-full min-h-[40vh] flex items-center justify-center bg-[#f0ebe3] px-4 py-16 text-center">
      <div className="max-w-md">
        <h2 className="text-2xl font-bold text-[#1a472a] mb-3" style={{ fontFamily: "var(--font-display)" }}>{online ? "The signal is back" : "No signal"}</h2>
        <p className="text-[#1a472a]">
          {held ? `You have words that aren't sent yet, so this page waits for them. Send them ${online ? "first" : "when the signal is back"}, or open it without them.`
            : online ? "This page opens in a moment."
            : "This page opens by itself when the signal is back."}
        </p>
        {asked !== "not yet" && (
          <p className="mt-3 font-semibold text-[#1a472a]">{asked === "asking" ? "Asking the site…" : "There is still no answer from the site."}</p>
        )}
        <button
          type="button"
          onClick={() => void open()}
          aria-disabled={asked === "asking"}
          className="mt-6 inline-flex min-h-11 items-center rounded-full border border-[#1a472a] px-6 text-sm font-semibold text-[#1a472a] hover:bg-[#1a472a]/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1a472a]"
        >
          Open this page
        </button>
      </div>
    </section>
  );
}

function DefaultFallback() {
  return (
    <section className="w-full min-h-[40vh] flex items-center justify-center bg-[#f0ebe3]/80 px-4 py-16">
      <div className="text-center max-w-md">
        <h2
          className="text-2xl font-bold text-[#1a472a] mb-3"
          style={{ fontFamily: "var(--font-display)" }}
        >
          Something went wrong
        </h2>
        <p className="text-[#4a5568] mb-6">
          An unexpected error occurred. Try refreshing the page.
        </p>
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
          <a
            href="/"
            className="inline-block px-6 py-2.5 rounded-full bg-[#1a472a] text-white text-sm font-semibold hover:bg-[#4a7c59] transition-colors"
          >
            Go to Home
          </a>
          <button
            onClick={clearCacheAndReload}
            className="inline-block px-6 py-2.5 rounded-full border border-[#1a472a] text-[#1a472a] text-sm font-semibold hover:bg-[#1a472a]/10 transition-colors cursor-pointer"
          >
            Clear cache and reload
          </button>
        </div>
      </div>
    </section>
  );
}

class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null, prevPath: window.location.pathname, noSignal: false };
  }

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { hasError: true, error, prevPath: window.location.pathname, noSignal: !navigator.onLine && STALE_PIECE.test(String(error?.message ?? error)) };
  }

  /**
   * A new page starts clean. The routes share one boundary position in the
   * Switch, so without this an error on one page (a piece that failed to load
   * after a deploy, say) kept showing on every page after it.
   */
  static getDerivedStateFromProps(_props: Props, state: State): Partial<State> | null {
    const path = window.location.pathname;
    if (path === state.prevPath) return null;
    return { hasError: false, error: null, prevPath: path };
  }

  componentDidCatch(error: Error, errorInfo: { componentStack?: string | null }) {
    // The server's first paint (ADR-89) sits over the page; it must not hide
    // the error screen.
    removeHubFirstPaint();
    // The page's file is gone since a deploy: the update offer reloads into
    // the new build once nothing is held (ServiceWorkerRegister).
    if (STALE_PIECE.test(String(error?.message ?? error))) window.dispatchEvent(new Event(PAGE_GONE_EVENT));
    // Log to console so we can diagnose production crashes
    console.error("[ErrorBoundary] Caught error:", error?.message || error);
    console.error("[ErrorBoundary] Component stack:", errorInfo?.componentStack);
    // Forward to first-party analytics so production crashes surface without
    // needing a local repro. track() is fire-and-forget and never throws.
    track("error_boundary", {
      message: (error?.message || String(error)).slice(0, 300),
      path: typeof window !== "undefined" ? window.location.pathname : "",
    });
  }

  render() {
    if (this.state.hasError) {
      if (this.state.noSignal) return <NoSignal />;
      if (this.props.fallback) return this.props.fallback;
      return <DefaultFallback />;
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
