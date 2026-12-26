/**
 * The menus' code waits for the page's own. The window's load event comes
 * before a page's code has been asked for, and waiting for it on a slow line
 * is an idle moment: 35 files of menus went ahead of /season2 (2026-12-25).
 */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act } from "@testing-library/react";

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  vi.stubGlobal("requestIdleCallback", (then: () => void) => setTimeout(then, 1));
  Object.defineProperty(document, "readyState", { value: "loading", configurable: true });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(document, "readyState");
});

async function start() {
  const { afterPageIdle, pageArrived } = await import("./pageIdle");
  const idle = vi.fn();
  void afterPageIdle().then(idle);
  const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
  return { idle, wait, arrive: pageArrived };
}

it("waits for the load event and for the page itself, in either order", async () => {
  const slowLine = await start();
  window.dispatchEvent(new Event("load"));
  await slowLine.wait(3_000);
  expect(slowLine.idle).not.toHaveBeenCalled();
  slowLine.arrive();
  await slowLine.wait(5);
  expect(slowLine.idle).toHaveBeenCalledOnce();

  vi.resetModules();
  const slowPicture = await start();
  slowPicture.arrive();
  await slowPicture.wait(3_000);
  expect(slowPicture.idle).not.toHaveBeenCalled();
  window.dispatchEvent(new Event("load"));
  await slowPicture.wait(5);
  expect(slowPicture.idle).toHaveBeenCalledOnce();
});

it("starts at the first tap, and after six seconds whatever is missing", async () => {
  const tapped = await start();
  window.dispatchEvent(new Event("pointerdown"));
  await tapped.wait(0);
  expect(tapped.idle).toHaveBeenCalledOnce();

  vi.resetModules();
  const never = await start();
  await never.wait(5_900);
  expect(never.idle).not.toHaveBeenCalled();
  await never.wait(200);
  expect(never.idle).toHaveBeenCalledOnce();
});
