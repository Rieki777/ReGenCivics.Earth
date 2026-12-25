import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";
import { TypewriterText } from "./TypewriterText";

let calm = false;
let see: () => void = () => {};
beforeEach(() => {
  calm = false;
  vi.useFakeTimers();
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: calm && query.includes("reduced-motion"), media: query, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("IntersectionObserver", class {
    watched: Element[] = [];
    constructor(tell: (entries: unknown[]) => void) { see = () => act(() => tell(this.watched.map((target) => ({ target, isIntersecting: true })))); }
    observe(el: Element) { this.watched.push(el); }
    unobserve() {}
    disconnect() {}
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const LINE = "Welcome to an adventure";
const drawn = () => document.querySelector("[aria-hidden]")!;
const unseen = () => [...document.querySelectorAll(".invisible")].map((e) => e.textContent).join("");

it("holds the whole line's place from the start, and types it once it is on screen", () => {
  render(<TypewriterText text={LINE} speed={10} delay={100} />);
  expect(document.querySelector(".sr-only")!.textContent).toBe(LINE);
  expect([drawn().textContent, unseen()]).toEqual([LINE, LINE]);
  act(() => vi.advanceTimersByTime(5_000));
  expect(unseen()).toBe(LINE);
  see();
  act(() => vi.advanceTimersByTime(100 + 70));
  expect(unseen()).toBe(" to an adventure");
  expect(drawn().textContent!.replace("|", "")).toBe(LINE);
  act(() => vi.advanceTimersByTime(5_000));
  expect([drawn().textContent, unseen()]).toEqual([LINE, ""]);
});

it("gives a phrase its own look, whole or half typed", () => {
  render(<TypewriterText text={LINE} speed={10} delay={0} highlight={{ phrase: "adventure", className: "gold" }} />);
  see();
  act(() => vi.advanceTimersByTime(160));
  const gold = document.querySelector(".gold")!;
  expect(gold.textContent!.replace("|", "")).toBe("adventure");
  expect(gold.querySelector(".invisible")!.textContent).toBe("venture");
  expect(drawn().textContent!.replace("|", "")).toBe(LINE);
});

it("simply stands there for somebody who asked for less motion", () => {
  calm = true;
  render(<TypewriterText text={LINE} />);
  expect(unseen()).toBe("");
});
