/** A page that is loaded again opens at the words somebody had left. */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { goBackToPlace, isReading, keepPlace } from "./keepPlace";

let grow: () => void;
let height: number;
const scrolledTo = (y: number) => Object.defineProperty(window, "scrollY", { value: y, configurable: true });
const show = (state: "visible" | "hidden") => {
  Object.defineProperty(document, "visibilityState", { value: state, configurable: true });
  document.dispatchEvent(new Event("visibilitychange"));
};
const went = () => vi.mocked(window.scrollTo).mock.calls.map(([to]) => (to as ScrollToOptions).top);

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("ResizeObserver", class { constructor(cb: () => void) { grow = cb; } observe() {} disconnect() { grow = () => {}; } });
  Object.defineProperty(document.documentElement, "scrollHeight", { get: () => height, configurable: true });
  window.innerHeight = 800;
  window.scrollTo = vi.fn() as never;
  window.history.replaceState(null, "", "/blog/the-regen-ship");
  sessionStorage.clear();
  height = 900;
});
afterEach(() => { show("visible"); scrolledTo(0); vi.useRealTimers(); vi.unstubAllGlobals(); });

it("waits until the page is tall enough, then stays with the place while the page settles", () => {
  scrolledTo(3_000);
  keepPlace();
  goBackToPlace();
  expect(went()).toEqual([]);
  height = 9_000;
  grow();
  grow();
  expect(went()).toEqual([3_000, 3_000]);
  vi.advanceTimersByTime(5_001);
  grow();
  expect(went()).toHaveLength(2);
});

it("lets go as soon as the person moves", () => {
  scrolledTo(3_000);
  keepPlace();
  height = 9_000;
  goBackToPlace();
  window.dispatchEvent(new Event("wheel"));
  grow();
  expect(went()).toEqual([3_000]);
});

it("takes its time only while the tab is on screen: a phone freezes one that was put away", () => {
  scrolledTo(3_000);
  keepPlace();
  show("hidden");
  goBackToPlace();
  vi.advanceTimersByTime(3_600_000);
  height = 9_000;
  show("visible");
  expect(went()).toEqual([3_000]);
  grow();
  expect(went()).toHaveLength(2);
});

it("is for that page and for once, and not for somebody near the top", () => {
  scrolledTo(3_000);
  keepPlace();
  window.history.replaceState(null, "", "/blog");
  expect(goBackToPlace()).toBeNull();
  window.history.replaceState(null, "", "/blog/the-regen-ship");
  expect(goBackToPlace()).toBeNull();
  scrolledTo(3_000);
  keepPlace();
  scrolledTo(100);
  keepPlace();
  expect(goBackToPlace()).toBeNull();
});

it("goes by the words that stood there, when the page above them has another height now", () => {
  const passage = (text: string, top: () => number) => {
    const p = document.createElement("p");
    p.textContent = text;
    p.getBoundingClientRect = () => ({ top: top(), height: 60 }) as DOMRect;
    return p;
  };
  // Left at 3,000 with the second passage 120px down the screen. Its picture isn't back yet: it stands 400px higher.
  let above = 0;
  const main = document.body.appendChild(document.createElement("main"));
  main.append(passage("She is a regenerative pirate ship.", () => 2_000 - window.scrollY), passage("You come aboard by booking a voyage.", () => 3_120 - above - window.scrollY));
  scrolledTo(3_000);
  keepPlace();
  // The words themselves aren't written down: they can be somebody's message.
  expect(JSON.stringify({ ...sessionStorage })).not.toContain("voyage");
  scrolledTo(0);
  above = 400;
  height = 9_000;
  goBackToPlace();
  expect(went()).toEqual([2_600]);
  // The picture is there: the words stay where they are on the screen.
  scrolledTo(2_600);
  above = 0;
  grow();
  expect(went()).toEqual([2_600, 3_000]);
  main.remove();
});

it("takes the foot of a page that came back a little shorter, but not of a waiting screen", () => {
  scrolledTo(1_000);
  keepPlace();
  const waiting = document.body.appendChild(document.createElement("div"));
  waiting.dataset.loading = "";
  height = 1_500;
  goBackToPlace();
  expect(went()).toEqual([]);
  waiting.remove();
  height = 1_750;
  grow();
  expect(went()).toEqual([950]);
});

it("gives up on a page that doesn't get tall enough while somebody looks at it", () => {
  scrolledTo(3_000);
  keepPlace();
  goBackToPlace();
  vi.advanceTimersByTime(6_001);
  height = 9_000;
  grow();
  expect(went()).toEqual([]);
});

it("knows a reader from somebody who has just arrived, and from a tab that was put away", () => {
  expect(isReading()).toBe(false);
  scrolledTo(1_200);
  expect(isReading()).toBe(true);
  show("hidden");
  expect(isReading()).toBe(false);
});
