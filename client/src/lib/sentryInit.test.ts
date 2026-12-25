import { beforeEach, expect, it, vi } from "vitest";

const init = vi.hoisted(() => vi.fn());
const captureException = vi.hoisted(() => vi.fn());
vi.mock("@sentry/react", () => ({ init, captureException, browserTracingIntegration: () => ({ name: "BrowserTracing" }) }));

import { COOKIE_CHOICE_KEY } from "./cookieChoice";
import { startSentry } from "./sentryInit";

beforeEach(() => { init.mockClear(); localStorage.clear(); });

it("times pages only after a yes to cookies, and always reports what breaks", () => {
  startSentry("https://key@sentry.example/1", "production");
  const options = init.mock.calls[0]![0];
  expect(options.sampleRate).toBe(1);
  // A fixed rate would win over the answer.
  expect(options).not.toHaveProperty("tracesSampleRate");
  const rate = () => options.tracesSampler({});
  expect(rate()).toBe(0);
  localStorage.setItem(COOKIE_CHOICE_KEY, `${Date.now()}:declined`);
  expect(rate()).toBe(0);
  localStorage.setItem(COOKIE_CHOICE_KEY, `${Date.now()}:accepted`);
  expect(rate()).toBe(0.1);
});

it("hears of what broke before it was here", () => {
  const early = [new Error("a page's file is gone"), new Error("another")];
  startSentry("https://key@sentry.example/1", "production", early);
  expect(captureException.mock.calls.map(([failure]) => failure)).toEqual(early);
  // After init, or nothing would be sent.
  expect(init.mock.invocationCallOrder[0]!).toBeLessThan(captureException.mock.invocationCallOrder[0]!);
});
