/**
 * A page opened at a section (/season-schedule#weeks) stops there, and stays
 * there while it settles, until the person moves.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { pageIsShown } from "@/lib/keepPlace";
import { ScrollToTop } from "./ScrollToTop";

let grow: (() => void) | null = null;
const jump = vi.fn();
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("ResizeObserver", class {
    constructor(private cb: () => void) {}
    observe() { grow = this.cb; }
    unobserve() {}
    disconnect() { grow = null; }
  });
  Element.prototype.scrollIntoView = jump;
  window.scrollTo = vi.fn() as never;
  window.history.replaceState(null, "", "/season-schedule#weeks");
});
afterEach(() => {
  cleanup();
  document.getElementById("weeks")?.remove();
  window.history.replaceState(null, "", "/");
  jump.mockReset();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
const section = () => document.body.appendChild(Object.assign(document.createElement("section"), { id: "weeks" }));

it("waits for the section, then goes back to it each time the page changes height", () => {
  render(<ScrollToTop />);
  vi.advanceTimersByTime(1_000);
  expect(jump).not.toHaveBeenCalled();
  section();
  vi.advanceTimersByTime(100);
  expect(jump).toHaveBeenCalledTimes(1);
  grow!();
  grow!();
  expect(jump).toHaveBeenCalledTimes(3);
  // The page has settled. A list someone opens later moves nothing.
  vi.advanceTimersByTime(5_000);
  expect(grow).toBeNull();
});

describe("as the app starts", () => {
  const arrivedBy = (type: string) => vi.spyOn(performance, "getEntriesByType").mockReturnValue([{ type }] as never);
  beforeEach(() => window.history.replaceState(null, "", "/team"));

  it("a page that was opened is at its top, and isn't asked to go there", () => {
    arrivedBy("navigate");
    render(<ScrollToTop />);
    expect(window.scrollTo).not.toHaveBeenCalled();
  });

  it.each(["reload", "back_forward"])("a page left near its top that came by %s goes to its top: Chrome has put it part of the way down", (type) => {
    arrivedBy(type);
    render(<ScrollToTop />);
    expect(vi.mocked(window.scrollTo).mock.calls).toEqual([[{ top: 0, behavior: "instant" }]]);
  });

  it("a page loaded again goes to where it was left, also past the #section it was opened at", () => {
    window.history.replaceState(null, "", "/season-schedule#weeks");
    section();
    Object.defineProperty(document.documentElement, "scrollHeight", { value: 9_000, configurable: true });
    const { unmount } = render(<ScrollToTop />);
    pageIsShown();
    Object.defineProperty(window, "scrollY", { value: 3_000, configurable: true });
    window.dispatchEvent(new Event("pagehide"));
    unmount();
    Object.defineProperty(window, "scrollY", { value: 0, configurable: true });
    vi.mocked(window.scrollTo).mockClear();
    jump.mockClear();
    arrivedBy("reload");
    render(<ScrollToTop />);
    expect(vi.mocked(window.scrollTo).mock.calls).toEqual([[{ top: 3_000, behavior: "instant" }]]);
    expect(jump).not.toHaveBeenCalled();
  });

  it("Back goes to where the page was left, and a link to its top", async () => {
    arrivedBy("navigate");
    vi.resetModules();
    const { leaveFirstPage } = await import("@/lib/firstPage");
    const { pageIsShown: isShown } = await import("@/lib/keepPlace");
    const { ScrollToTop: Fresh } = await import("./ScrollToTop");
    Object.defineProperty(document.documentElement, "scrollHeight", { value: 9_000, configurable: true });
    const go = (to: string, by: "pushState" | "popstate") => {
      window.history.replaceState(null, "", to);
      window.dispatchEvent(new Event(by));
      Object.defineProperty(window, "scrollY", { value: 0, configurable: true });
      leaveFirstPage();
      isShown();
      vi.mocked(window.scrollTo).mockClear();
      cleanup();
      render(<Fresh />);
      return vi.mocked(window.scrollTo).mock.calls.map(([to]) => (to as unknown as ScrollToOptions).top);
    };
    isShown();
    Object.defineProperty(window, "scrollY", { value: 3_000, configurable: true });
    expect(go("/apply", "pushState")).toEqual([0]);
    expect(go("/team", "popstate")).toEqual([3_000]);
    Object.defineProperty(window, "scrollY", { value: 2_000, configurable: true });
    go("/apply", "pushState");
    expect(go("/team", "pushState")).toEqual([0]);
  });

  it("a page somebody goes to from a session board opens at its top, although all of this is new there", async () => {
    arrivedBy("navigate");
    vi.resetModules();
    (await import("@/lib/firstPage")).leaveFirstPage();
    const { ScrollToTop: Later } = await import("./ScrollToTop");
    render(<Later />);
    expect(window.scrollTo).toHaveBeenCalledTimes(1);
  });

  it("nor does a browser that doesn't say how the page came leave it part of the way down", () => {
    vi.spyOn(performance, "getEntriesByType").mockReturnValue([]);
    render(<ScrollToTop />);
    expect(window.scrollTo).toHaveBeenCalledTimes(1);
  });
});

it("a tap before the section is there is a first visitor closing the welcome: the page still opens at it", () => {
  render(<ScrollToTop />);
  fireEvent(window, new Event("pointerdown"));
  section();
  vi.advanceTimersByTime(100);
  expect(jump).toHaveBeenCalledTimes(1);
});

describe("when the page has moved with no input event", () => {
  const scrolledTo = (y: number) => Object.defineProperty(window, "scrollY", { value: y, configurable: true });
  const sectionAt = (top: number) => vi.spyOn(document.getElementById("weeks")!, "getBoundingClientRect").mockReturnValue({ top } as DOMRect);
  afterEach(() => scrolledTo(0));
  beforeEach(() => { section(); scrolledTo(900); sectionAt(96); render(<ScrollToTop />); });

  it("lets go when a screen reader took the reader elsewhere", () => {
    scrolledTo(1_400);
    sectionAt(-404);
    grow!();
    expect(jump).toHaveBeenCalledTimes(1);
    expect(grow).toBeNull();
  });

  it("holds on when the browser moved it to keep the section in place", () => {
    scrolledTo(1_280);
    grow!();
    expect(jump).toHaveBeenCalledTimes(1);
    grow!();
    expect(jump).toHaveBeenCalledTimes(2);
  });
});

it.each([["wheel", () => fireEvent.wheel(window)], ["touch", () => fireEvent.touchMove(window)], ["press", () => fireEvent(window, new Event("pointerdown"))], ["key", () => fireEvent.keyDown(window, { key: "Tab" })]])(
  "lets go as soon as the person moves: %s", (_how, move) => {
    section();
    render(<ScrollToTop />);
    expect(jump).toHaveBeenCalledTimes(1);
    move();
    expect(grow).toBeNull();
  },
);
