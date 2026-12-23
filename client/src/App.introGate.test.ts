/**
 * Where the first-visit welcome stays closed. On /sign-in it covered the
 * sentence that says why a sign-in didn't finish, and the ways in below it
 * (found 2026-12-23).
 */
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/trpc", () => import("../../harness/trpc-stub"));

import { skipsIntroGate } from "./App";

describe("the first-visit welcome", () => {
  it("stays closed on /sign-in, and opens on a page that only starts the same way", () => {
    expect(skipsIntroGate("/sign-in")).toBe(true);
    expect(skipsIntroGate("/sign-in-help")).toBe(false);
  });

  it("still opens on the pages newcomers arrive at", () => {
    for (const page of ["/", "/seasons", "/community", "/profile"]) expect(skipsIntroGate(page), page).toBe(false);
  });

  it("has its photo fetched early only where it opens", () => {
    // index.html keeps its own copy of the rule, read before the app loads.
    const line = /var skips = ([^\n;]+);/.exec(readFileSync("client/index.html", "utf8"));
    const skips = new Function("p", `return ${line![1]};`) as (p: string) => boolean;
    for (const page of ["/sign-in", "/offer", "/apply", "/apply/status", "/tools/submit", "/", "/seasons"]) {
      expect(skips(page), page).toBe(skipsIntroGate(page));
    }
  });
});
