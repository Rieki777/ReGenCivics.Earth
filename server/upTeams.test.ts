import { describe, expect, it } from "vitest";
import { hourOfWeekUtc, nextOccurrence, pickMeetingHour, planUpgradeTeams, teamCount, type TeamCandidate } from "./lib/upTeams";
import { starRefKey } from "./lib/upStars";

const t0 = new Date("2027-01-04T00:00:00Z");
const person = (userId: number, archetypeKey: string | null, league: string | null, minutes = userId, availability: number[] = []): TeamCandidate => ({
  userId,
  archetypeKey,
  league,
  availability,
  signalledAt: new Date(t0.getTime() + minutes * 60_000),
});

describe("teamCount", () => {
  it("keeps every team inside 3 to 7", () => {
    for (let n = 3; n <= 60; n++) {
      const k = teamCount(n);
      expect(k).toBeGreaterThan(0);
      expect(Math.floor(n / k)).toBeGreaterThanOrEqual(3);
      expect(Math.ceil(n / k)).toBeLessThanOrEqual(7);
    }
  });
  it("forms nothing below the minimum", () => {
    expect(teamCount(0)).toBe(0);
    expect(teamCount(2)).toBe(0);
  });
  it("aims for teams of about five", () => {
    expect(teamCount(5)).toBe(1);
    expect(teamCount(10)).toBe(2);
    expect(teamCount(7)).toBe(1);
    expect(teamCount(8)).toBe(2);
  });
});

describe("planUpgradeTeams", () => {
  it("leaves two people waiting", () => {
    const plan = planUpgradeTeams([person(1, "building", "water"), person(2, "researching", "fire")]);
    expect(plan.teams).toEqual([]);
    expect(plan.waiting.map((p) => p.userId)).toEqual([1, 2]);
  });

  it("places everyone when enough are waiting", () => {
    const pool = Array.from({ length: 13 }, (_, i) => person(i + 1, null, null));
    const plan = planUpgradeTeams(pool);
    expect(plan.waiting).toEqual([]);
    const placed = plan.teams.flat().map((p) => p.userId).sort((a, b) => a - b);
    expect(placed).toEqual(pool.map((p) => p.userId));
    for (const team of plan.teams) {
      expect(team.length).toBeGreaterThanOrEqual(3);
      expect(team.length).toBeLessThanOrEqual(7);
    }
  });

  it("counts a person once even if they appear twice", () => {
    const plan = planUpgradeTeams([person(1, null, null), person(1, null, null, 5), person(2, null, null), person(3, null, null)]);
    expect(plan.teams).toHaveLength(1);
    expect(plan.teams[0].map((p) => p.userId)).toEqual([1, 2, 3]);
  });

  it("spreads characters across teams", () => {
    // Ten people: two of each of the five characters. Two teams of five should
    // each get one of every character.
    const keys = ["building", "researching", "facilitating", "catalyzing", "storytelling"];
    const pool = Array.from({ length: 10 }, (_, i) => person(i + 1, keys[Math.floor(i / 2)], null));
    const plan = planUpgradeTeams(pool);
    expect(plan.teams).toHaveLength(2);
    for (const team of plan.teams) {
      expect(new Set(team.map((p) => p.archetypeKey)).size).toBe(5);
    }
  });

  it("spreads elements when characters tie", () => {
    const pool = [
      person(1, null, "water"), person(2, null, "water"), person(3, null, "fire"),
      person(4, null, "fire"), person(5, null, "air"), person(6, null, "air"),
    ];
    const plan = planUpgradeTeams(pool, { min: 3, target: 3, max: 3 });
    expect(plan.teams).toHaveLength(2);
    for (const team of plan.teams) {
      expect(new Set(team.map((p) => p.league)).size).toBe(3);
    }
  });

  it("is deterministic", () => {
    const pool = Array.from({ length: 11 }, (_, i) => person(i + 1, i % 2 ? "building" : "storytelling", i % 3 ? "earth" : "air"));
    const a = planUpgradeTeams(pool).teams.map((t) => t.map((p) => p.userId));
    const b = planUpgradeTeams([...pool].reverse()).teams.map((t) => t.map((p) => p.userId));
    expect(a).toEqual(b);
  });
});

describe("pickMeetingHour", () => {
  it("picks the hour most people can make", () => {
    expect(pickMeetingHour([{ availability: [10, 20] }, { availability: [20, 30] }, { availability: [20] }])).toEqual({ hourOfWeek: 20, available: 3 });
  });
  it("breaks ties with the earliest hour", () => {
    expect(pickMeetingHour([{ availability: [50, 40] }, { availability: [40, 50] }])).toEqual({ hourOfWeek: 40, available: 2 });
  });
  it("ignores bad hours and repeats", () => {
    expect(pickMeetingHour([{ availability: [-1, 168, 3.5, 7, 7] }])).toEqual({ hourOfWeek: 7, available: 1 });
  });
  it("returns null when nobody said when they are free", () => {
    expect(pickMeetingHour([{ availability: [] }, { availability: [] }])).toBeNull();
  });
});

describe("nextOccurrence", () => {
  it("lands on the asked hour, at least 48 hours ahead", () => {
    const from = new Date("2027-01-05T20:30:00Z"); // a Tuesday evening
    const at = nextOccurrence(2 * 24 + 18, from); // Wednesday 18:00 UTC, so the next week's
    expect(at.toISOString()).toBe("2027-01-13T18:00:00.000Z");
    expect(hourOfWeekUtc(at)).toBe(2 * 24 + 18);
    expect(at.getTime() - from.getTime()).toBeGreaterThanOrEqual(48 * 3_600_000);
  });
  it("can be exactly the lead time away on the hour", () => {
    const from = new Date("2027-01-04T18:00:00Z");
    expect(nextOccurrence(2 * 24 + 18, from).toISOString()).toBe("2027-01-06T18:00:00.000Z");
  });
  it("refuses an hour that is not in the week", () => {
    expect(() => nextOccurrence(168, t0)).toThrow();
  });
});

describe("starRefKey", () => {
  it("joins the source and parts, capped for the unique index", () => {
    expect(starRefKey("up_signal", 4, 9)).toBe("up_signal:4:9");
    expect(starRefKey("up_passport", "x".repeat(400)).length).toBe(191);
  });
});
