import { describe, expect, it } from "vitest";
import { blockUtcHours, blocksToUtcHours, cleanUtcHours, utcHoursToBlocks } from "./upAvailability";

describe("UP availability", () => {
  it("turns a local morning into UTC hours", () => {
    // Monday morning 8 to 12 in New York in January (UTC-5, offset +300).
    expect(blockUtcHours({ day: 0, part: "morning" }, 300)).toEqual([13, 14, 15, 16]);
  });

  it("wraps across the end of the week", () => {
    // Sunday night 8 to 12 in Bhutan (UTC+6, offset -360) is Sunday 14:00 to 18:00 UTC.
    expect(blockUtcHours({ day: 6, part: "night" }, -360)).toEqual([158, 159, 160, 161]);
    // Monday morning in Tokyo (UTC+9) starts Sunday 23:00 UTC.
    expect(blockUtcHours({ day: 0, part: "morning" }, -540)).toEqual([167, 0, 1, 2]);
  });

  it("round-trips blocks through UTC", () => {
    const blocks = [{ day: 1, part: "evening" }, { day: 5, part: "morning" }, { day: 6, part: "night" }];
    for (const offset of [-540, -330, -60, 0, 300, 600]) {
      const hours = blocksToUtcHours(blocks, offset);
      expect(utcHoursToBlocks(hours, offset)).toEqual(blocks);
    }
  });

  it("ignores unknown parts and days", () => {
    expect(blockUtcHours({ day: 7, part: "morning" }, 0)).toEqual([]);
    expect(blockUtcHours({ day: 0, part: "lunch" }, 0)).toEqual([]);
  });

  it("cleans what the client sends", () => {
    expect(cleanUtcHours([5, 5, "x", -1, 168, 2.5, 0, 167])).toEqual([0, 5, 167]);
  });
});
