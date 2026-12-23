import { describe, expect, it } from "vitest";
import { summariseSeats, upFeaturedMissions, upOpenSeats, upSeatCountLabel, upSeatName, upSeatNeedLine, UP_SEAT_KEYS } from "./upSeats";

describe("upSeatName", () => {
  it("drops the article", () => {
    expect(upSeatName("building")).toBe("Builder");
    expect(upSeatName("facilitating")).toBe("Spaceholder");
  });
});

describe("summariseSeats", () => {
  it("groups rows into seats in seat order, with the most common element", () => {
    const seats = summariseSeats([
      { upgradeId: 1, archetypeKey: "storytelling", league: "fire", n: 1 },
      { upgradeId: 1, archetypeKey: "building", league: "earth", n: 2 },
      { upgradeId: 1, archetypeKey: "building", league: "water", n: 3 },
      { upgradeId: 2, archetypeKey: "researching", league: null, n: 1 },
    ]);
    expect(seats.get(1)).toEqual([
      { key: "building", league: "water", count: 5 },
      { key: "storytelling", league: "fire", count: 1 },
    ]);
    expect(seats.get(2)).toEqual([{ key: "researching", league: null, count: 1 }]);
  });

  it("breaks an element tie in water, fire, air, earth order", () => {
    const seats = summariseSeats([
      { upgradeId: 1, archetypeKey: "catalyzing", league: "earth", n: 2 },
      { upgradeId: 1, archetypeKey: "catalyzing", league: "fire", n: 2 },
    ]);
    expect(seats.get(1)?.[0].league).toBe("fire");
  });

  it("leaves out people with no character, an unknown one, or a zero count", () => {
    const seats = summariseSeats([
      { upgradeId: 1, archetypeKey: null, league: "air", n: 4 },
      { upgradeId: 1, archetypeKey: "wizard", league: "air", n: 4 },
      { upgradeId: 1, archetypeKey: "building", league: "air", n: 0 },
    ]);
    expect(seats.has(1)).toBe(false);
  });

  it("reads counts that arrive as strings from MySQL", () => {
    const seats = summariseSeats([{ upgradeId: 3, archetypeKey: "building", league: "air", n: "2" as unknown as number }]);
    expect(seats.get(3)).toEqual([{ key: "building", league: "air", count: 2 }]);
  });
});

describe("upSeatNeedLine", () => {
  const seat = (key: string) => ({ key, league: "water" as const, count: 1 });
  it("says every state in plain words", () => {
    expect(upSeatNeedLine([])).toBe("All five characters are still needed.");
    expect(upSeatNeedLine(UP_SEAT_KEYS.map(seat))).toBe("All five characters are here. A curator forms the team next.");
    expect(upSeatNeedLine(UP_SEAT_KEYS.filter((k) => k !== "researching").map(seat))).toBe("One Architect completes the mix.");
    expect(upSeatNeedLine([seat("building"), seat("researching"), seat("facilitating")])).toBe("Still needed: Catalyst, Storyteller.");
    expect(upSeatCountLabel([])).toBe("5 characters needed");
    expect(upSeatCountLabel(UP_SEAT_KEYS.slice(1).map(seat))).toBe("1 character needed");
    expect(upSeatCountLabel(UP_SEAT_KEYS.map(seat))).toBe("All five characters here");
    expect(upOpenSeats([seat("storytelling")])).toEqual(["building", "researching", "facilitating", "catalyzing"]);
  });
});

describe("upFeaturedMissions", () => {
  const u = (id: number, status: string, waiting: number, seatKeys: string[]) => ({
    id,
    status,
    waiting,
    seats: seatKeys.map((key) => ({ key, league: null, count: 1 })),
  });
  it("puts the fullest missions first and never shows retired ones", () => {
    const list = [
      u(1, "sample", 0, []),
      u(2, "curated", 0, []),
      u(3, "sample", 4, ["building"]),
      u(4, "retired", 9, ["building", "researching"]),
      u(5, "proposed", 2, ["building", "researching"]),
      u(6, "sample", 1, []),
    ];
    expect(upFeaturedMissions(list, 4).map((x) => x.id)).toEqual([5, 3, 6, 2]);
  });
});
