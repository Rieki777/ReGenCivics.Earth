/**
 * A page opened at a section (/season-schedule#weeks) stops there, and stays
 * there while it settles, until the person moves.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";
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
