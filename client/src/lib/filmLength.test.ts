import { describe, expect, it } from "vitest";
import { lengthInWords } from "./filmLength";

describe("lengthInWords", () => {
  it.each([
    ["3:24", "3 minutes 24 seconds"],
    ["1:42", "1 minute 42 seconds"],
    ["0:45", "45 seconds"],
    ["12:00", "12 minutes"],
    ["10:01", "10 minutes 1 second"],
    ["1:11:11", "1 hour 11 minutes 11 seconds"],
    ["3:05:57", "3 hours 5 minutes 57 seconds"],
  ])("reads %s as %s", (clock, words) => expect(lengthInWords(clock)).toBe(words));
});
