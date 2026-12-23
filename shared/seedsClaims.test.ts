import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SEEDS_CLAIMS_CLOSE_AT, SEEDS_CLAIMS_LAST_DAY, seedsClaimsWindowText } from "./seedsClaims";

describe("the SEEDS claim window", () => {
  it("closes when the last day has ended everywhere on Earth", () => {
    // UTC-12 is the last clock to leave a day.
    const lastClock = (at: Date) => at.toLocaleDateString("en-US", { dateStyle: "long", timeZone: "Etc/GMT+12" });
    expect(lastClock(new Date(SEEDS_CLAIMS_CLOSE_AT.getTime() - 1))).toBe(SEEDS_CLAIMS_LAST_DAY);
    expect(lastClock(SEEDS_CLAIMS_CLOSE_AT)).toBe("January 1, 2029");
  });

  it("says when claims close, and afterwards that they have", () => {
    expect(seedsClaimsWindowText(new Date("2026-12-23T12:00:00Z"))).toBe("Claims are open until December 31, 2028.");
    expect(seedsClaimsWindowText(SEEDS_CLAIMS_CLOSE_AT)).toBe("Claims closed on December 31, 2028.");
  });

  it("has the same last day in the copy crawlers read, which can't import it", () => {
    const script = readFileSync(join(__dirname, "../scripts/prerender-blog.mjs"), "utf8");
    expect(script).toContain(`Claims are open until ${SEEDS_CLAIMS_LAST_DAY}.`);
  });
});
