/**
 * What appears when it is scrolled to. The browser can hand over several
 * answers at once, oldest first: a link to a section jumps down right after the
 * page draws, so on a slow phone "not in view" and "in view" came together.
 * Reading only the first left the section invisible (2026-12-23).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { OptimizedImage } from "./OptimizedImage";
import { useScrollAnimation } from "@/hooks/useScrollAnimation";

const answers = new Set<(entries: { isIntersecting: boolean }[]) => void>();
/** The browser's answers, all in one delivery. */
const say = (...inView: boolean[]) => act(() => answers.forEach((tell) => tell(inView.map((isIntersecting) => ({ isIntersecting })))));

beforeEach(() => {
  answers.clear();
  vi.stubGlobal("IntersectionObserver", class {
    constructor(private tell: (entries: { isIntersecting: boolean }[]) => void) {}
    observe() { answers.add(this.tell); }
    unobserve() { answers.delete(this.tell); }
    disconnect() { answers.delete(this.tell); }
  });
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false, media: query, onchange: null,
    addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function Follows({ once }: { once: boolean }) {
  const { ref, isVisible } = useScrollAnimation({ triggerOnce: once });
  return <p ref={ref as never}>{isVisible ? "shown" : "hidden"}</p>;
}

describe("two answers in one delivery", () => {
  // AnimatedSection has its own observer and its own test (lib/whenSeen.test.tsx).
  it("loads a picture", () => {
    render(<OptimizedImage src="/a.webp" alt="A field" />);
    expect(screen.getByAltText("A field")).not.toHaveAttribute("src");
    say(false, true);
    expect(screen.getByAltText("A field")).toHaveAttribute("src");
  });

  it("shown once stays shown; one that follows the page goes by the newest answer", () => {
    render(<Follows once />);
    say(true, false);
    expect(screen.getByText("shown")).toBeInTheDocument();
    cleanup();
    render(<Follows once={false} />);
    say(true, false);
    expect(screen.getByText("hidden")).toBeInTheDocument();
    say(false, true);
    expect(screen.getByText("shown")).toBeInTheDocument();
  });
});
