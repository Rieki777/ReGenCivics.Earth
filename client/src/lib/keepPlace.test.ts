/** A page opens at the words somebody had left: loaded again, and on Back and Forward. */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cameBack, goBackToPlace, isReading, pageIsShown, watchPlaces } from "./keepPlace";

let grow: () => void;
let height: number;
const scrolledTo = (y: number) => Object.defineProperty(window, "scrollY", { value: y, configurable: true });
const show = (state: "visible" | "hidden") => {
  Object.defineProperty(document, "visibilityState", { value: state, configurable: true });
  document.dispatchEvent(new Event("visibilitychange"));
};
const went = () => vi.mocked(window.scrollTo).mock.calls.map(([to]) => (to as ScrollToOptions).top);
let unwatch = () => {};
/** The page goes away and comes again, as on a reload: a new start of the app, at the top. */
function loadAgain() {
  window.dispatchEvent(new Event("pagehide"));
  unwatch();
  scrolledTo(0);
  unwatch = watchPlaces();
}
/** To another page of ours by a link, or by Back. The router says so before it changes the page. */
function move(to: string, by: "pushState" | "popstate") {
  window.history.replaceState(null, "", to);
  window.dispatchEvent(new Event(by));
  scrolledTo(0);
  pageIsShown();
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("ResizeObserver", class { constructor(cb: () => void) { grow = cb; } observe() {} disconnect() { grow = () => {}; } });
  Object.defineProperty(document.documentElement, "scrollHeight", { get: () => height, configurable: true });
  window.innerHeight = 800;
  window.scrollTo = vi.fn() as never;
  window.history.replaceState(null, "", "/blog/the-regen-ship");
  sessionStorage.clear();
  unwatch = watchPlaces();
  height = 900;
});
afterEach(() => { unwatch(); show("visible"); scrolledTo(0); vi.useRealTimers(); vi.unstubAllGlobals(); });

it("waits until the page is tall enough, then stays with the place while the page settles", () => {
  scrolledTo(3_000);
  loadAgain();
  goBackToPlace();
  expect(went()).toEqual([]);
  height = 9_000;
  grow();
  grow();
  expect(went()).toEqual([3_000, 3_000]);
  scrolledTo(3_000);
  vi.advanceTimersByTime(5_001);
  grow();
  expect(went()).toHaveLength(2);
});

it("lets go as soon as the person moves", () => {
  scrolledTo(3_000);
  loadAgain();
  height = 9_000;
  goBackToPlace();
  window.dispatchEvent(new Event("wheel"));
  grow();
  expect(went()).toEqual([3_000]);
});

it("takes its time only while the tab is on screen: a phone freezes one that was put away", () => {
  scrolledTo(3_000);
  loadAgain();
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
  loadAgain();
  window.history.replaceState(null, "", "/blog");
  expect(goBackToPlace()).toBeNull();
  window.history.replaceState(null, "", "/blog/the-regen-ship");
  expect(goBackToPlace()).not.toBeNull();
  expect(goBackToPlace()).toBeNull();
  scrolledTo(3_000);
  loadAgain();
  scrolledTo(100);
  loadAgain();
  expect(goBackToPlace()).toBeNull();
});

it("goes by the words that stood there, when the page above them has another height now", () => {
  // Where it is drawn doesn't count: a section that fades in is still 40px low.
  const passage = (text: string, y: () => number, offsetHeight = 60) => {
    const p = document.createElement("p");
    p.textContent = text;
    Object.defineProperties(p, { offsetTop: { get: y }, offsetHeight: { value: offsetHeight } });
    p.getBoundingClientRect = () => ({ top: y() + 40 - window.scrollY, height: offsetHeight }) as DOMRect;
    return p;
  };
  // Left at 3,000 with the second passage 120px down the screen. Its picture isn't back yet: it stands 400px higher.
  let above = 0;
  const main = document.body.appendChild(document.createElement("main"));
  main.append(passage("She is a regenerative pirate ship.", () => 2_000), passage("You come aboard by booking a voyage.", () => 3_120 - above));
  scrolledTo(3_000);
  loadAgain();
  // The words themselves aren't written down: they can be somebody's message.
  const written = sessionStorage.getItem("regen-kept-places");
  expect(written).toContain("3000");
  expect(written).not.toMatch(/voyage|aboard|You come/);
  above = 400;
  height = 9_000;
  goBackToPlace();
  expect(went()).toEqual([2_600]);
  // The picture is there: the words stay where they are on the screen.
  scrolledTo(2_600);
  above = 0;
  grow();
  expect(went()).toEqual([2_600, 3_000]);
  scrolledTo(3_000);
  // A notice has come in further up: the words are the third passage now, and still the same ones.
  main.prepend(passage("We couldn't load the crew's list just now.", () => 1_000));
  above = 250;
  grow();
  expect(went()).toEqual([2_600, 3_000, 2_750]);
  main.remove();
});

it("takes the foot of a page that came back a little shorter, but not of a waiting screen", () => {
  scrolledTo(1_000);
  loadAgain();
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
  loadAgain();
  goBackToPlace();
  vi.advanceTimersByTime(6_001);
  height = 9_000;
  grow();
  expect(went()).toEqual([]);
});

it("finds the place again on Back and Forward, and not by a link", () => {
  height = 9_000;
  scrolledTo(3_000);
  move("/apply", "pushState");
  expect(cameBack()).toBe(false);
  scrolledTo(1_500);
  move("/blog/the-regen-ship", "popstate");
  expect(cameBack()).toBe(true);
  goBackToPlace();
  expect(went()).toEqual([3_000]);
  scrolledTo(3_000);
  move("/apply", "popstate");
  goBackToPlace();
  expect(went()).toEqual([3_000, 1_500]);
});

it("knows two visits to one page apart, where the browser has a name for each step", () => {
  const step = { key: "first" };
  vi.stubGlobal("navigation", { get currentEntry() { return { ...step }; } });
  pageIsShown();
  height = 9_000;
  const go = (to: string, key: string, by: "pushState" | "popstate") => { step.key = key; move(to, by); };
  scrolledTo(3_000);
  go("/apply", "second", "pushState");
  go("/blog/the-regen-ship", "third", "pushState");
  scrolledTo(1_200);
  go("/apply", "second", "popstate");
  go("/blog/the-regen-ship", "first", "popstate");
  goBackToPlace();
  expect(went()).toEqual([3_000]);
  // It is still known after the page has been loaded again.
  scrolledTo(3_000);
  loadAgain();
  go("/apply", "second", "popstate");
  go("/blog/the-regen-ship", "third", "popstate");
  goBackToPlace();
  expect(went()).toEqual([3_000, 1_200]);
});

it("takes a jump within the page for what it is: the page stays", () => {
  height = 9_000;
  scrolledTo(3_000);
  window.history.replaceState(null, "", "/blog/the-regen-ship#crew");
  window.dispatchEvent(new Event("popstate"));
  expect(goBackToPlace()).toBeNull();
});

it("knows a reader from somebody who has just arrived, and from a tab that was put away", () => {
  expect(isReading()).toBe(false);
  scrolledTo(1_200);
  expect(isReading()).toBe(true);
  show("hidden");
  expect(isReading()).toBe(false);
});
