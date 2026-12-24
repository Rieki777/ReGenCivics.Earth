import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { rememberJoinCode, takeJoinCode, UP_JOIN_KEY } from "./upJoinKey";

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

const NOW = 1_800_000_000_000;
const MINUTE = 60_000;

describe("the code that says who invited someone", () => {
  it("is given back once", () => {
    rememberJoinCode("Ana_123", NOW);
    expect(takeJoinCode(NOW + 20 * MINUTE)).toBe("Ana_123");
    expect(takeJoinCode(NOW + 20 * MINUTE)).toBeNull();
  });

  it("is dropped after an hour, so the next person on a shared device isn't credited to a stranger", () => {
    rememberJoinCode("Ana_123", NOW);
    expect(takeJoinCode(NOW + 61 * MINUTE)).toBeNull();
    expect(localStorage.getItem(UP_JOIN_KEY)).toBeNull();
  });

  it("is dropped when it carries no time, a time to come, or nothing readable", () => {
    for (const raw of ["Ana_123", "123456", "null", "{", JSON.stringify({ code: "Ana_123" }), JSON.stringify({ code: "Ana_123", at: NOW + MINUTE }), JSON.stringify({ code: "a b", at: NOW })]) {
      localStorage.setItem(UP_JOIN_KEY, raw);
      expect([raw, takeJoinCode(NOW)]).toEqual([raw, null]);
      expect(localStorage.getItem(UP_JOIN_KEY)).toBeNull();
    }
  });

  it("keeps nothing that isn't a code", () => {
    for (const code of ["", "abc", "has space", "x".repeat(25)]) rememberJoinCode(code, NOW);
    expect(localStorage.getItem(UP_JOIN_KEY)).toBeNull();
  });

  it("carries on when storage is blocked", () => {
    for (const method of ["setItem", "getItem"] as const) vi.spyOn(localStorage, method).mockImplementation(() => { throw new Error("blocked"); });
    expect(() => rememberJoinCode("Ana_123", NOW)).not.toThrow();
    expect(takeJoinCode(NOW)).toBeNull();
  });
});
