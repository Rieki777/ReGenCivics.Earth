import { describe, expect, it } from "vitest";
import { placeLine } from "./placeLine";

describe("placeLine", () => {
  it("names the country once", () => {
    expect(placeLine("Lugo, Spain", "Spain")).toBe("Lugo, Spain");
    expect(placeLine("Lugo, spain ", "Spain")).toBe("Lugo, spain");
    expect(placeLine("Spain", "Spain")).toBe("Spain");
  });
  it("adds a country the place leaves out", () => {
    expect(placeLine("Lugo", "Spain")).toBe("Lugo, Spain");
    expect(placeLine("New Mexico", "Mexico")).toBe("New Mexico, Mexico");
  });
  it("does with one, or none", () => {
    expect(placeLine(null, "Spain")).toBe("Spain");
    expect(placeLine("Lugo", "  ")).toBe("Lugo");
    expect(placeLine(undefined, null)).toBe("");
  });
});
