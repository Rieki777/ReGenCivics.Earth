import { describe, expect, it } from "vitest";
import { isContributionDay, upDayWords, upLatestDay, upLocalDay } from "./upContribution";

describe("the day of a contribution", () => {
  const now = new Date("2026-12-23T11:00:00Z");

  it("takes today wherever someone is, and no day after it", () => {
    // Already the 24th on Kiritimati, still the 23rd in London.
    expect(upLatestDay(now)).toBe("2026-12-24");
    expect(isContributionDay("2026-12-23", now)).toBe(true);
    expect(isContributionDay("2026-12-24", now)).toBe(true);
    expect(isContributionDay("2026-12-25", now)).toBe(false);
  });

  it("takes past work, and refuses a mistyped year or a day that doesn't exist", () => {
    expect(isContributionDay("2019-05-01", now)).toBe(true);
    for (const bad of ["0206-12-01", "1999-12-31", "2026-02-30", "2026-13-01", "23/12/2026", "", "2026-12-23T00:00:00Z"]) {
      expect([bad, isContributionDay(bad, now)]).toEqual([bad, false]);
    }
  });

  it("reads the same in every time zone", () => {
    expect(upDayWords("2026-12-01")).toBe("1 December 2026");
    expect(upLocalDay(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
  });
});
