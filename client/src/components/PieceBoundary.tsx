import { Component, type ReactNode } from "react";

/**
 * A boundary for a lazily loaded piece inside a page: a tab, a panel, a
 * dialog's body. When the piece fails, only it is replaced, so the rest of
 * the page stays as it was, someone's half-written words included.
 *
 * After a deploy the piece's old file is gone from the server. While someone
 * is writing, main.tsx doesn't reload for that (lib/unsentWords.ts), so the
 * piece says it needs the new version, and the next page or a refresh brings it.
 */
interface Props {
  children: ReactNode;
  /** What the piece is, for the message: "This tab", "The preview". */
  label?: string;
}

interface State {
  failed: boolean;
  stale: boolean;
}

/** Errors a lazy import throws when its file, or the styles beside it, is gone (Chrome, Firefox, Safari, Vite). */
export const STALE_PIECE = /dynamically imported module|Importing a module script failed|error loading dynamically imported module|Unable to preload CSS|ChunkLoadError|Failed to fetch/i;

export class PieceBoundary extends Component<Props, State> {
  state: State = { failed: false, stale: false };

  static getDerivedStateFromError(error: unknown): State {
    return { failed: true, stale: STALE_PIECE.test(String((error as Error)?.message ?? error)) };
  }

  componentDidCatch(error: unknown) {
    console.error("[PieceBoundary]", (error as Error)?.message ?? error);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    const what = this.props.label ?? "This part";
    return (
      <div role="status" className="rounded-xl border border-[#7dd87d]/40 bg-[#0a1f14] px-4 py-3 text-[15px] text-[#f0ebe3]">
        {this.state.stale && !navigator.onLine
          ? `${what} needs a signal. It comes on the next page you open with one.`
          : this.state.stale
          ? `${what} needs the new version of the site. It comes on the next page, or when you refresh this one.`
          : `${what} could not load. Try again on the next page.`}
      </div>
    );
  }
}
