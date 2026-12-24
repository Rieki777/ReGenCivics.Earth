/**
 * What appears when it is scrolled to. The browser can hand over several
 * answers at once, oldest first: a link to a section jumps down right after the
 * page draws, so on a slow phone "not in view" and "in view" came together.
 * Reading only the first left the section invisible (2026-12-23).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { AnimatedSection, StaggeredContainer } from "./AnimatedSection";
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
  // Below the screen when it is drawn.
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({ top: 4_000, bottom: 5_000, left: 0, right: 0, width: 0, height: 1_000, x: 0, y: 4_000, toJSON: () => ({}) });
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
  it("shows a section that was out of view and is in view by now", () => {
    render(<AnimatedSection><p>The dates</p></AnimatedSection>);
    const section = screen.getByText("The dates").parentElement!;
    expect(section.style.opacity).toBe("0");
    say(false);
    expect(section.style.opacity).toBe("0");
    say(false, true);
    expect(section.style.opacity).toBe("1");
  });

  it("shows a list one after another, and loads a picture", () => {
    render(<><StaggeredContainer>{[<p key="a">First</p>]}</StaggeredContainer><OptimizedImage src="/a.webp" alt="A field" /></>);
    expect(screen.getByAltText("A field")).not.toHaveAttribute("src");
    say(false, true);
    expect(screen.getByText("First").parentElement!.style.opacity).toBe("1");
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
