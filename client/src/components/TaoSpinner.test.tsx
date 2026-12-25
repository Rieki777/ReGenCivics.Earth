/**
 * One quote for one wait. A page's code arrives and its painting is still on
 * the way: the second spinner showed another quote, and nobody could read the
 * first (2026-12-25).
 */
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { HeroPageLoader } from "./HeroPageLoader";
import { TaoSpinner } from "./TaoSpinner";

let turn = 0;
// One clock for the file, as in a browser, where time never starts over.
beforeAll(() => { vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "performance"] }); });
afterAll(() => { vi.useRealTimers(); });
beforeEach(() => {
  sessionStorage.clear();
  // Another quote each time one is drawn.
  vi.spyOn(Math, "random").mockImplementation(() => ((turn += 7) % 60) / 60);
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} }));
  // The page's picture is there as soon as it is asked for.
  vi.stubGlobal("Image", class { onload = () => {}; set src(_: string) { setTimeout(() => this.onload()); } });
});
afterEach(async () => {
  cleanup();
  await wait(5_000);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const quote = () => document.querySelector("[data-loading] p")!.textContent;
/** In small steps, so what one timer changes is on the page before the next one is due. */
const wait = async (ms: number) => { for (let left = ms; left > 0; left -= 20) await act(() => vi.advanceTimersByTimeAsync(Math.min(20, left))); };

it("the next spinner carries the quote on, and a later wait draws its own", async () => {
  const { rerender } = render(<TaoSpinner key="the page's code" />);
  const first = quote();
  await wait(2_000);
  rerender(<TaoSpinner key="its data" />);
  expect(quote()).toBe(first);
  rerender(<p>The page</p>);
  await wait(5_000);
  rerender(<TaoSpinner key="another page" />);
  expect(quote()).not.toBe(first);
});

it("carries on the quote that came with the page, once", async () => {
  vi.resetModules();
  document.body.innerHTML = '<div id="root"><div id="first-quote" data-quote="5"></div></div>';
  const { TaoSpinner: Fresh, taoQuotes } = await import("./TaoSpinner");
  const root = document.getElementById("root")!;
  const { rerender } = render(<Fresh key="the app" />, { container: root });
  expect(quote()).toBe(`"${taoQuotes[5]!.text}"`);
  // The app's first drawing has taken its place.
  document.getElementById("first-quote")?.remove();
  rerender(<p>The page</p>);
  await wait(5_000);
  rerender(<Fresh key="a later wait" />);
  expect(quote()).not.toBe(`"${taoQuotes[5]!.text}"`);
});

it("a page behind a quote waits only for what is left of the 0.8 seconds", async () => {
  const images = ["/top.webp"];
  const page = <HeroPageLoader images={images}><p>The page</p></HeroPageLoader>;
  const shown = () => screen.getByText("The page").parentElement!.className.includes("opacity-100");

  const { rerender } = render(<TaoSpinner key="the page's code" />);
  await wait(1_500);
  rerender(page);
  await wait(100);
  expect(shown()).toBe(true);

  cleanup();
  sessionStorage.clear();
  await wait(5_000);
  render(page);
  await wait(700);
  expect(shown()).toBe(false);
  await wait(300);
  expect(shown()).toBe(true);
});
