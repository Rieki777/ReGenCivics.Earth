/** What somebody reads when a press fails and the page has no words of its own for it. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CANT_WRITE_MSG, NOT_ADMIN_ERR_MSG, UNAUTHED_ERR_MSG } from "@shared/const";

const said = vi.hoisted(() => [] as Array<{ id: number | string; words: string }>);
vi.mock("sonner", () => ({
  toast: {
    getHistory: () => [...said],
    error: (words: string, options?: { id?: string }) => { said.push({ id: options?.id ?? said.length, words }); },
  },
}));

import { pressFailed, pressFailedWords, quietly } from "./pressFailed";

describe("a press that failed", () => {
  beforeEach(() => { said.length = 0; vi.useFakeTimers(); });
  afterEach(() => vi.useRealTimers());

  it("says so, with the server's sentence when there is one", () => {
    expect(pressFailedWords({ message: "You already voted.", data: { code: "BAD_REQUEST" } })).toBe("You already voted.");
    expect(pressFailedWords({ message: "Failed to fetch" })).toMatch(/^That didn't go through\. Check your connection/);
    expect(pressFailedWords({ message: "Please try again in about 12 minutes.", data: { code: "TOO_MANY_REQUESTS" } })).toMatch(/about 12 minutes/);
    // A limit that waiting won't lift keeps its own reason.
    expect(pressFailedWords({ message: "You have used your 10 refreshes for today.", data: { code: "TOO_MANY_REQUESTS" } })).toBe("You have used your 10 refreshes for today.");
    expect(pressFailedWords({ message: CANT_WRITE_MSG, data: { code: "FORBIDDEN" } })).toBe(CANT_WRITE_MSG);
  });

  it("never shows a code meant for the site itself", () => {
    expect(pressFailedWords({ message: NOT_ADMIN_ERR_MSG, data: { code: "FORBIDDEN" } })).toBe("Your account can't do that.");
    expect(pressFailedWords({ message: UNAUTHED_ERR_MSG, data: { code: "UNAUTHORIZED" } })).toBeNull();
  });

  it("stays quiet when the page has just said it in its own words", () => {
    pressFailed({ message: "x", data: { code: "BAD_REQUEST" } });
    said.push({ id: "own", words: "Could not add that dish." });
    vi.runAllTimers();
    expect(said.map((s) => s.words)).toEqual(["Could not add that dish."]);
  });

  it("speaks when nobody else did", () => {
    said.push({ id: "earlier", words: "Saved." });
    pressFailed({ message: "That event is full.", data: { code: "CONFLICT" } });
    vi.runAllTimers();
    expect(said.at(-1)).toEqual({ id: "press-failed", words: "That event is full." });
  });

  it("leaves what nobody pressed alone", () => {
    expect(quietly.onError()).toBeUndefined();
    vi.runAllTimers();
    expect(said).toEqual([]);
  });
});
