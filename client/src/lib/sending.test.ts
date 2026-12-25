/** What stays in a box once the words that were in it have arrived. */
import { describe, expect, it } from "vitest";
import { leftToSend } from "./sending";

describe("leftToSend", () => {
  it.each([
    ["It fed us.", "It fed us.", ""],
    ["It fed us. All winter.", "It fed us.", "All winter."],
    [" It fed us.", " It fed us.", ""],
    ["\nIt fed us. All winter.", "\nIt fed us.", "All winter."],
    ["It fed us.  ", "It fed us.  ", ""],
    ["Something else", "It fed us.", "Something else"],
  ])("%j after %j", (now, sent, left) => {
    expect(leftToSend(now, sent)).toBe(left);
  });
});
