import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { whenStyled } from "./whenStyled";

const link = (sheet: object | null) => {
  const el = document.createElement("link");
  el.rel = "stylesheet";
  el.media = "print";
  el.setAttribute("data-hub-css", "");
  Object.defineProperty(el, "sheet", { value: sheet });
  document.head.append(el);
  return el;
};
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); document.head.innerHTML = ""; });

it("starts at once when the stylesheet is here, or when the page has the ordinary one", () => {
  const start = vi.fn();
  whenStyled(start);
  expect(start).toHaveBeenCalledOnce();
  const here = link({});
  whenStyled(start);
  expect(start).toHaveBeenCalledTimes(2);
  expect(here.media).toBe("all");
});

it("doesn't wait for one that has failed before the app was here", () => {
  const start = vi.fn();
  const failed = link(null);
  failed.dataset.failed = "1"; // as the script in the head notes it
  whenStyled(start);
  expect(start).toHaveBeenCalledOnce();
  expect(failed.media).toBe("all");
});

it("waits for one still on its way, and starts once", () => {
  const start = vi.fn();
  const late = link(null);
  whenStyled(start);
  vi.advanceTimersByTime(1_000);
  expect(start).not.toHaveBeenCalled();
  late.dispatchEvent(new Event("load"));
  vi.advanceTimersByTime(10_000);
  expect(start).toHaveBeenCalledOnce();
  expect(late.media).toBe("all");
});

it("starts without it when it fails, or when it takes for ever", () => {
  const start = vi.fn();
  link(null).dispatchEvent(new Event("error"));
  whenStyled(start);
  document.querySelector("link")!.dispatchEvent(new Event("error"));
  expect(start).toHaveBeenCalledOnce();
  document.head.innerHTML = "";
  link(null);
  whenStyled(start);
  vi.advanceTimersByTime(5_001);
  expect(start).toHaveBeenCalledTimes(2);
});
