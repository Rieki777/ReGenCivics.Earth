import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useReadingDown } from "./useReadingDown";

afterEach(cleanup);

function Probe() {
  return <p>{useReadingDown() ? "away" : "here"}</p>;
}

/** A page this many pixels tall, read on a screen 800px tall. */
function pageOf(height: number) {
  Object.defineProperty(document.documentElement, "scrollHeight", { configurable: true, get: () => height });
  Object.defineProperty(window, "innerHeight", { configurable: true, value: 800 });
}

/** Scroll to y and let the scroll end (the hook reads the way at scrollend). */
function scrollTo(y: number) {
  act(() => {
    Object.defineProperty(window, "scrollY", { configurable: true, value: y });
    window.dispatchEvent(new Event("scrollend"));
  });
}

describe("useReadingDown", () => {
  it("steps aside past the first screen of a long page, and comes back on the way up", () => {
    pageOf(5000);
    render(<Probe />);
    scrollTo(300);
    expect(screen.getByText("here")).toBeDefined();
    scrollTo(900);
    expect(screen.getByText("away")).toBeDefined();
    scrollTo(700);
    expect(screen.getByText("here")).toBeDefined();
  });

  it("on a short page, steps aside past the first third of what it scrolls", () => {
    // 1100px tall on an 800px screen: it scrolls 300px, so the top is 100px.
    pageOf(1100);
    render(<Probe />);
    scrollTo(80);
    expect(screen.getByText("here")).toBeDefined();
    scrollTo(250);
    expect(screen.getByText("away")).toBeDefined();
  });

  it("stays put on a page that doesn't scroll", () => {
    pageOf(600);
    render(<Probe />);
    scrollTo(0);
    expect(screen.getByText("here")).toBeDefined();
  });
});
