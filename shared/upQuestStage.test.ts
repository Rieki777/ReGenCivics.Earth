import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { UP_GAMES_2027, UP_QUESTS, upNowLine, upQuestStage } from "./upGame";

const names = (stage: string) => UP_QUESTS.filter((q) => q.stage === stage).map((q) => q.name).sort();

describe("UP Quest stages (Lucian, 2026-12-22)", () => {
  it("promises 2027 for the three backed Quests only", () => {
    expect(names("launching")).toEqual(["Community Abundance", "Nutritious Food", "Regenerative Living"]);
    expect(names("next")).toEqual([
      "Nature Stewardship",
      "Planetary Health",
      "Societal Thriving",
      "Systemic Transformation",
      "Ubiquitous Energy",
      "Unleashing Potential",
    ]);
    expect(names("later")).toHaveLength(7);
    for (const q of UP_QUESTS) expect(upQuestStage(q).badge.includes("2027")).toBe(q.stage === "launching");
  });

  it("doesn't promise signals in a stage line, since a Quest may have no Upgrades yet", () => {
    for (const q of UP_QUESTS) expect(upQuestStage(q).line).not.toMatch(/signal/i);
    expect(upNowLine(new Date("2026-12-22T12:00:00Z"))).not.toMatch(/signal/i);
  });

  it("gives each launching Quest its own 2027 game", () => {
    for (const q of UP_QUESTS.filter((q) => q.stage === "launching")) {
      expect(UP_GAMES_2027.find((g) => g.slug === q.gameSlug)?.questSlug).toBe(q.slug);
    }
  });

  it("no longer says Quests launch at Davos, before, during or after it", () => {
    for (const day of ["2026-12-22", "2027-01-16", "2027-01-19", "2027-01-24", "2027-06-01"]) {
      const line = upNowLine(new Date(`${day}T12:00:00Z`));
      expect(line).not.toMatch(/launch\w* at Davos/i);
      expect(line.startsWith("The year of Quests.")).toBe(true);
    }
    expect(upNowLine(new Date("2027-01-19T12:00:00Z"))).toContain("playing in Davos");
  });
});

describe("UP names (Lucian, 2026-12-22)", () => {
  // A Quest Partner is the organisation, a Quest Steward the person. "Quest
  // Host" and "patron" were the older words for a Partner.
  it("calls the organisation a Quest Partner, never a host or patron", () => {
    const root = path.join(__dirname, "..");
    const pages = path.join(root, "client/src/pages/up");
    const files = [
      ...fs.readdirSync(pages).filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f)).map((f) => path.join(pages, f)),
      ...["upGame.ts", "upMeta.ts", "upRoutes.ts"].map((f) => path.join(root, "shared", f)),
      ...fs.readdirSync(path.join(root, "server/_core")).filter((f) => /^up-.*\.tsx?$/.test(f)).map((f) => path.join(root, "server/_core", f)),
    ];
    expect(files.length).toBeGreaterThan(15);
    for (const f of files) expect(fs.readFileSync(f, "utf8"), path.basename(f)).not.toMatch(/quest hosts?\b|\bpatrons?\b/i);
  });
});
