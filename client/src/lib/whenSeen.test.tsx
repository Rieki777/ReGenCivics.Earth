/**
 * What fades in as it is scrolled to: one observer for the whole page, and
 * nobody measures while the page is being put in (2026-12-25).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { AnimatedSection } from "@/components/AnimatedSection";
import { whenSeen } from "./whenSeen";

type Answer = { target: Element; isIntersecting: boolean; top?: number; bottom?: number };
const SCREEN = { top: 0, bottom: 770 };
const made: Player[] = [];

class Player {
  watched = new Set<Element>();
  constructor(private tell: (entries: IntersectionObserverEntry[]) => void) { made.push(this); }
  observe(el: Element) { this.watched.add(el); }
  unobserve(el: Element) { this.watched.delete(el); }
  disconnect() { this.watched.clear(); }
  /** The browser's answers, all in one delivery. */
  say(...answers: Answer[]) {
    act(() => this.tell(answers.map(({ target, isIntersecting, top = 4_000, bottom = 5_000 }) => (
      { target, isIntersecting, rootBounds: SCREEN, boundingClientRect: { top, bottom } }
    )) as unknown as IntersectionObserverEntry[]));
  }
}

const measured = vi.fn(() => ({ top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) }));
beforeEach(() => {
  made.length = 0;
  measured.mockClear();
  vi.stubGlobal("IntersectionObserver", Player);
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false, media: query, onchange: null,
    addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
  }));
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(measured);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const box = (words: string) => screen.getByText(words).parentElement!;
const opacity = (words: string) => box(words).style.opacity;

describe("sections that fade in", () => {
  it("share one observer, and none of them measures", () => {
    render(<>{["One", "Two", "Three"].map((w) => <AnimatedSection key={w}><p>{w}</p></AnimatedSection>)}</>);
    expect(made).toHaveLength(1);
    expect(made[0]!.watched.size).toBe(3);
    expect(measured).not.toHaveBeenCalled();
    made[0]!.say(
      { target: box("One"), isIntersecting: true },
      { target: box("Two"), isIntersecting: false },
      { target: box("Three"), isIntersecting: false },
    );
    expect(["One", "Two", "Three"].map(opacity)).toEqual(["1", "0", "0"]);
    expect(made[0]!.watched.size).toBe(2);
    expect(measured).not.toHaveBeenCalled();
  });

  it("a section shows when an older answer in the same delivery said it wasn't in view", () => {
    render(<AnimatedSection><p>The dates</p></AnimatedSection>);
    made[0]!.say({ target: box("The dates"), isIntersecting: false }, { target: box("The dates"), isIntersecting: true });
    expect(opacity("The dates")).toBe("1");
  });

  it("the very foot of a page too short to scroll shows at once", () => {
    render(<><AnimatedSection><p>Foot</p></AnimatedSection><AnimatedSection><p>Below</p></AnimatedSection><AnimatedSection><p>Hidden</p></AnimatedSection></>);
    made[0]!.say(
      { target: box("Foot"), isIntersecting: false, top: 780, bottom: 799 },
      { target: box("Below"), isIntersecting: false, top: 801, bottom: 900 },
      // A closed tab's panel has no box at all.
      { target: box("Hidden"), isIntersecting: false, top: 0, bottom: 0 },
    );
    expect(["Foot", "Below", "Hidden"].map(opacity)).toEqual(["1", "0", "0"]);
  });

  it("a section that leaves with its page is no longer waited for", () => {
    const { unmount } = render(<AnimatedSection><p>Gone</p></AnimatedSection>);
    const [first] = made;
    unmount();
    expect(first!.watched.size).toBe(0);
    render(<AnimatedSection><p>Next page</p></AnimatedSection>);
    expect(made).toHaveLength(2);
  });

  it("shows everything in a browser that can't tell", () => {
    vi.stubGlobal("IntersectionObserver", undefined);
    const seen = vi.fn();
    whenSeen(document.body, seen);
    expect(seen).toHaveBeenCalledOnce();
  });
});
