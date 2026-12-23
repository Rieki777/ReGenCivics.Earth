import { describe, expect, it } from "vitest";
import {
  councilCountLine,
  councilDotsPath,
  councilPlaces,
  councilScopeKey,
  formatPartnerAmount,
  missingPerspectives,
  namedBioregions,
  partnerTotal,
  sortCouncilMembers,
  UP_COUNCIL_LEVELS,
} from "./upCouncil";

describe("councilPlaces", () => {
  it("holds a place for everyone who has been invited", () => {
    expect(councilPlaces({ accepted: 0, invited: 0 })).toEqual({ taken: 0, held: 0, open: 12 });
    expect(councilPlaces({ accepted: 3, invited: 4 })).toEqual({ taken: 3, held: 4, open: 5 });
    expect(councilPlaces({ accepted: 12, invited: 2 })).toEqual({ taken: 12, held: 0, open: 0 });
  });
  it("never counts past twelve", () => {
    expect(councilPlaces({ accepted: 14, invited: 0 })).toEqual({ taken: 12, held: 0, open: 0 });
    expect(councilPlaces({ accepted: 10, invited: 5 })).toEqual({ taken: 10, held: 2, open: 0 });
  });
});

describe("councilCountLine", () => {
  it("reads as a sentence at every size", () => {
    expect(councilCountLine(0)).toBe("The founding Council is being gathered.");
    expect(councilCountLine(1)).toBe("1 Council Member so far, with places for 11 more.");
    expect(councilCountLine(11)).toBe("11 Council Members so far, with a place for one more.");
    expect(councilCountLine(12)).toBe("All twelve Council Members are here.");
  });
});

describe("a Council's place", () => {
  it("is the Quest, or the Quest in one bioregion", () => {
    expect(councilScopeKey("nutritious-food", null)).toBe("nutritious-food");
    expect(councilScopeKey("nutritious-food", 41)).toBe("nutritious-food:41");
  });
});

describe("who shows first", () => {
  it("puts the Steward, then the Partner, then everyone by when they joined", () => {
    const m = (name: string, kind: "member" | "steward" | "partner", joinedAt: number) => ({ name, kind, joinedAt });
    const sorted = sortCouncilMembers([m("c", "member", 3), m("p", "partner", 9), m("a", "member", 1), m("s", "steward", 8)]);
    expect(sorted.map((x) => x.name)).toEqual(["s", "p", "a", "c"]);
  });
  it("lists the perspectives nobody has claimed", () => {
    expect(missingPerspectives([])).toEqual(["wisdom_keeper", "under_30", "frontline"]);
    expect(missingPerspectives([{ perspectives: ["under_30"] }, { perspectives: ["under_30", "frontline"] }])).toEqual(["wisdom_keeper"]);
  });
});

describe("namedBioregions", () => {
  it("never names a bioregion where only one or two people live", () => {
    const named = namedBioregions([
      { id: 1, name: "Talamancan", people: 3 },
      { id: 2, name: "Iberian", people: 7 },
      { id: 3, name: "Azores", people: 1 },
      { id: 4, name: "Honshu", people: 2 },
    ]);
    // Exactly this: a count, or a total for the rest, would let two Quests be compared.
    expect(named).toEqual([{ id: 2, name: "Iberian" }, { id: 1, name: "Talamancan" }]);
  });
});

describe("Councils nesting in twelves", () => {
  it("multiplies by twelve at every level", () => {
    UP_COUNCIL_LEVELS.forEach((l, i) => {
      expect(l.people).toBe(12 ** (i + 1));
      expect(l.councils * 12).toBe(l.people);
    });
  });
  it("draws one dot per person, in one path", () => {
    for (const level of [0, 1, 2]) {
      const d = councilDotsPath(level, 200, 200, 150);
      expect(d.match(/M/g)).toHaveLength(12 ** (level + 1));
    }
  });
  it("keeps neighbouring circles apart", () => {
    const points = [...councilDotsPath(1, 0, 0, 100).matchAll(/M(-?[\d.]+) (-?[\d.]+)h0/g)].map((m) => [Number(m[1]), Number(m[2])]);
    const gap = Math.min(
      ...points.slice(0, 12).flatMap(([x, y]) => points.slice(12, 24).map(([a, b]) => Math.hypot(x - a, y - b))),
    );
    expect(gap).toBeGreaterThan(5);
  });
});

describe("a Partner's budget", () => {
  it("adds up its lines", () => {
    expect(partnerTotal([{ amount: 100 }, { amount: 250 }, { amount: 50 }])).toBe(400);
    expect(partnerTotal([])).toBe(0);
  });
  it("writes amounts in whole units of the currency", () => {
    expect(formatPartnerAmount(1200, "USD")).toBe("$1,200");
    expect(formatPartnerAmount(1200, "EUR")).toBe("€1,200");
    expect(formatPartnerAmount(1200, "nonsense")).toBe("nonsense 1200");
  });
});
