import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { firstScreenFirst, thenTheRest } from "./firstScreen";

const opening = () => document.documentElement.dataset.opening !== undefined;
const sections = () => [...document.querySelectorAll<HTMLElement>(".below-first-screen")].map((s) => s.style.contentVisibility);

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("requestAnimationFrame", (then: () => void) => setTimeout(then, 16));
  window.history.replaceState(null, "", "/team");
  document.body.innerHTML = `<section>Who we are</section>${`<section class="below-first-screen">More</section>`.repeat(3)}`;
});
afterEach(() => {
  window.dispatchEvent(new Event("pointerdown"));
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("hands the far sections back one in each frame, and leaves nothing behind", () => {
  firstScreenFirst();
  expect(opening()).toBe(true);
  thenTheRest();
  expect(sections()).toEqual(["", "", ""]);
  vi.advanceTimersByTime(17);
  expect(sections()).toEqual(["visible", "", ""]);
  vi.advanceTimersByTime(17);
  expect(sections()).toEqual(["visible", "visible", ""]);
  vi.advanceTimersByTime(60);
  expect(sections()).toEqual(["", "", ""]);
  expect(opening()).toBe(false);
});

it("leaves nothing out on the way to a section", () => {
  window.history.replaceState(null, "", "/quest#rites-of-passage");
  firstScreenFirst();
  expect(opening()).toBe(false);
});

it("gives everything back at the first tap or key, and after three seconds whatever happens", () => {
  for (const type of ["pointerdown", "keydown"]) {
    firstScreenFirst();
    window.dispatchEvent(new Event(type));
    expect(opening()).toBe(false);
  }
  firstScreenFirst();
  vi.advanceTimersByTime(3_001);
  expect(opening()).toBe(false);
});

it("starts over when another page opens in the middle", () => {
  firstScreenFirst();
  thenTheRest();
  vi.advanceTimersByTime(17);
  firstScreenFirst();
  expect(sections()).toEqual(["", "", ""]);
  vi.advanceTimersByTime(100);
  // The first page's turn is over: nothing comes back until the new page is here.
  expect(sections()).toEqual(["", "", ""]);
  expect(opening()).toBe(true);
});
