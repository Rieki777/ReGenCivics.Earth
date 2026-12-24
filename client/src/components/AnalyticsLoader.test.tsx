/**
 * Changing your mind about cookies. The tracker cannot be unloaded once it has
 * run, so these play a tracker that is already listening and check what it
 * reports, the way Umami's does: it reads "umami.disabled" before each event.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";

type Metric = (m: { value: number }) => void;
const vitals = vi.hoisted(() => ({ listeners: [] as Array<(m: { value: number }) => void> }));
vi.mock("web-vitals", () => {
  const on = (fn: Metric) => { vitals.listeners.push(fn); };
  return { onCLS: on, onINP: on, onLCP: on, onFCP: on, onTTFB: on };
});

import AnalyticsLoader from "./AnalyticsLoader";
import CookieConsent, { resetCookieConsent } from "./CookieConsent";

const KEY = "rc_cookie_consent";
let reported: string[] = [];
/** What an already running tracker does with an event. */
const event = (name: string) => { if (!localStorage.getItem("umami.disabled")) reported.push(name); };
/** A page change and a web vital, each on its way to Umami. */
function use() {
  reported = [];
  event("page view");
  for (const fn of vitals.listeners) fn({ value: 1 });
  return reported;
}
const scripts = () => document.querySelectorAll("#umami-analytics").length;
const pass = async (ms: number) => {
  await act(() => vi.advanceTimersByTimeAsync(ms));
  await act(() => vi.advanceTimersByTimeAsync(20));
};
const choose = async (name: string) => {
  await act(async () => void fireEvent.click(screen.getByRole("button", { name })));
  await pass(500);
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "requestAnimationFrame", "cancelAnimationFrame"] });
  vi.stubEnv("VITE_ANALYTICS_ENDPOINT", "https://stats.example");
  vi.stubEnv("VITE_ANALYTICS_WEBSITE_ID", "site");
  localStorage.clear();
  vitals.listeners.length = 0;
  (window as any).umami = { track: (name: string) => event(name) };
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  document.getElementById("umami-analytics")?.remove();
  delete (window as any).umami;
});

describe("someone who had accepted", () => {
  beforeEach(async () => {
    localStorage.setItem(KEY, `${Date.now()}:accepted`);
    render(<><CookieConsent /><AnalyticsLoader /></>);
    await pass(0);
  });

  it("is counted, until they open Manage Cookies", async () => {
    expect(use()).toEqual(["page view", ...Array(5).fill("web-vital")]);
    await act(async () => resetCookieConsent());
    expect(use()).toEqual([]);
  });

  it("is not counted after Essential Only, without a reload", async () => {
    await act(async () => resetCookieConsent());
    await pass(100);
    await choose("Essential Only");
    expect(use()).toEqual([]);
  });

  it("is counted once, by one tracker, after saying yes again", async () => {
    await act(async () => resetCookieConsent());
    await pass(100);
    await choose("Essential Only");
    await act(async () => resetCookieConsent());
    await pass(100);
    await choose("Accept All Cookies");
    expect(use()).toEqual(["page view", ...Array(5).fill("web-vital")]);
    expect(scripts()).toBe(1);
  });
});

it("someone who had said Essential Only loads nothing", async () => {
  localStorage.setItem(KEY, `${Date.now()}:declined`);
  render(<AnalyticsLoader />);
  expect(scripts()).toBe(0);
  expect(use()).toEqual([]);
});

it("someone new, not asked yet, has nothing written to their browser", () => {
  render(<AnalyticsLoader />);
  expect(scripts()).toBe(0);
  expect(localStorage.length).toBe(0);
});
