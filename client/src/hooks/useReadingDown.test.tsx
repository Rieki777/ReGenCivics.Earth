import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useReadingDown } from "./useReadingDown";

afterEach(cleanup);

function Probe({ box = false }: { box?: boolean }) {
  const away = useReadingDown();
  return (
    <>
      <p>{away ? "away" : "here"}</p>
      {box && <div data-testid="box" />}
    </>
  );
}

const SCREEN = 800;

/** Give an element (the page, or a box in it) a height it scrolls through. */
function scrolls(el: Element, contentHeight: number, boxHeight = SCREEN) {
  Object.defineProperty(window, "innerHeight", { configurable: true, value: SCREEN });
  Object.defineProperty(el, "scrollHeight", { configurable: true, get: () => contentHeight });
  Object.defineProperty(el, "clientHeight", { configurable: true, get: () => boxHeight });
}

/** Scroll el to y and let the scroll end. Scroll events don't bubble; the hook catches them on the way down. */
function scrollTo(el: Element, y: number) {
  act(() => {
    Object.defineProperty(el, "scrollTop", { configurable: true, value: y });
    const target = el === document.documentElement ? document : el;
    target.dispatchEvent(new Event("scrollend"));
  });
}

describe("useReadingDown", () => {
  const page = document.documentElement;

  it("steps aside past the first screen of a long page, and comes back on the way up", () => {
    scrolls(page, 5000);
    render(<Probe />);
    scrollTo(page, 300);
    expect(screen.getByText("here")).toBeDefined();
    scrollTo(page, 900);
    expect(screen.getByText("away")).toBeDefined();
    scrollTo(page, 700);
    expect(screen.getByText("here")).toBeDefined();
  });

  it("on a short page, steps aside past the first third of what it scrolls", () => {
    // 1100px tall on an 800px screen: it scrolls 300px, so the top is 100px.
    scrolls(page, 1100);
    render(<Probe />);
    scrollTo(page, 80);
    expect(screen.getByText("here")).toBeDefined();
    scrollTo(page, 250);
    expect(screen.getByText("away")).toBeDefined();
  });

  it("follows a page that scrolls inside a box filling the screen, as the admin does", () => {
    scrolls(page, SCREEN);
    render(<Probe box />);
    const box = screen.getByTestId("box");
    scrolls(box, 4000, 700);
    scrollTo(box, 200);
    expect(screen.getByText("here")).toBeDefined();
    scrollTo(box, 900);
    expect(screen.getByText("away")).toBeDefined();
    scrollTo(box, 600);
    expect(screen.getByText("here")).toBeDefined();
  });

  it("ignores a small box scrolling inside the page", () => {
    scrolls(page, SCREEN);
    render(<Probe box />);
    const box = screen.getByTestId("box");
    scrolls(box, 4000, 200);
    scrollTo(box, 900);
    expect(screen.getByText("here")).toBeDefined();
  });
});
