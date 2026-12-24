import { describe, expect, it } from "vitest";
import { FOCUS_AREAS, focusSlugsIn, interestsAsWritten, interestsWithFocus, ownInterests } from "./focusAreas";

describe("focus areas among a member's interests", () => {
  it("reads back what it wrote", () => {
    const saved = interestsWithFocus(null, ["water-systems", "storytelling-media"]);
    expect(saved).toBe("Water Systems, Storytelling & Media");
    expect(focusSlugsIn(saved)).toEqual(["water-systems", "storytelling-media"]);
    expect(focusSlugsIn(saved.replace("&", "&amp;"))).toEqual(["water-systems", "storytelling-media"]);
  });

  it("keeps the words people chose in the welcome steps or wrote themselves", () => {
    expect(interestsWithFocus("Food,Land, beekeeping, Water Systems", ["education"])).toBe("Food, Land, beekeeping, Education");
    expect(focusSlugsIn("Food,Land")).toEqual([]);
  });

  it("clears every pick, and ignores one it does not know", () => {
    expect(interestsWithFocus("Water Systems", [])).toBe("");
    expect(interestsWithFocus("", ["no-such-area"])).toBe("");
  });

  it("keeps the picks when the interests are written by hand, and adds one that is named", () => {
    expect(ownInterests("Food, Water Systems, Storytelling &amp; Media")).toBe("Food");
    expect(interestsAsWritten("Food, Water Systems", "beekeeping")).toBe("beekeeping, Water Systems");
    expect(interestsAsWritten("Water Systems", "beekeeping, land access")).toBe("beekeeping, Water Systems, Land Access");
    expect(interestsAsWritten("Food, Water Systems", "")).toBe("Water Systems");
    expect(interestsAsWritten(null, "beekeeping")).toBe("beekeeping");
  });

  it("has no label with a comma in it, which would split in two", () => {
    expect(FOCUS_AREAS.filter((a) => a.label.includes(","))).toEqual([]);
  });
});
