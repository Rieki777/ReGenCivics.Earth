/** The daily AI ceilings hold when their variables are there but empty, as in .env.example. */
import { describe, expect, it } from "vitest";
import { dailyCeiling } from "./_core/env";

describe("a daily ceiling", () => {
  it.each([
    ["unset", undefined, 4000],
    ["empty", "", 4000],
    ["only spaces", "  ", 4000],
    ["not a number", "lots", 4000],
    ["set", " 250 ", 250],
    ["switched off on purpose", "0", 0],
  ])("%s", (_, value, expected) => {
    expect(dailyCeiling(value, 4000)).toBe(expected);
  });
});
