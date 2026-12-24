/**
 * /connect's first card names the Season that takes applications. It said
 * "APPLY For Next Season" while Season 2's were open until March 20
 * (2026-12-23). The window is worked out when the module loads, so each test
 * sets the clock and imports the page fresh.
 */
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";

vi.mock("@/lib/trpc", () => import("../../../harness/trpc-stub"));
vi.mock("@/components/SEO", () => ({ SEO: () => null, pageSEO: {} }));
vi.mock("@/components/PageWrapper", () => ({ PageWrapper: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock("@/components/companion", () => ({ FormCompanion: () => null }));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it.each([
  ["2026-12-23T18:00:00Z", "Apply for Season 2"],
  ["2027-04-10T18:00:00Z", "Apply for the next season"],
])("on %s the Land Partner card says %s", async (day, words) => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(day) });
  vi.resetModules();
  window.history.replaceState({}, "", "/connect");
  const { default: Connect } = await import("./Connect");
  render(<Connect />);
  const text = document.body.textContent ?? "";
  expect(text).toContain("Land Partner");
  expect(text).toContain(words);
  expect(text).not.toMatch(/APPLY For Next Season/);
}, 60_000);
