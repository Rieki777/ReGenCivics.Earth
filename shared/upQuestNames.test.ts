import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { afterThe, UP_QUESTS } from "./upGame";
import { upPageMeta } from "./upMeta";

describe("a Quest's name after \"the\"", () => {
  it("drops the name's own The, and nothing else", () => {
    expect(afterThe("The Wealthy Commons")).toBe("Wealthy Commons");
    expect(afterThe("Nutritious Food")).toBe("Nutritious Food");
    expect(afterThe("Theatre of the Sea")).toBe("Theatre of the Sea");
  });

  it("never says The twice on a Council page", () => {
    for (const q of UP_QUESTS) {
      const meta = upPageMeta(`/quests/${q.slug}/council`);
      expect(`${meta.heading} ${meta.title} ${meta.description}`).not.toMatch(/\bthe the\b/i);
    }
  });

  // The slip was on five pages at once, each written by hand (2026-12-23).
  it("goes through afterThe wherever a page writes \"the\" before it", () => {
    // Any way of reaching a Quest's name: quest.name, quest?.name, questName, getUpQuest(slug)?.name.
    const slip = /\bthe \$?\{(?!afterThe\()(q|[^}]*quest[^}]*)\??\.name\b|\bthe \$?\{questName\}/i;
    expect(["the ${getUpQuest(slug)?.name} Quest", "The {quest.name} game", "the {questName} Quest", "the ${q.name} Quest"].filter((l) => !slip.test(l))).toEqual([]);
    expect(slip.test("the ${afterThe(getUpQuest(slug)?.name)} Quest")).toBe(false);
    const dir = path.resolve(import.meta.dirname, "../client/src/pages/up");
    const files = fs.readdirSync(dir).filter((f) => /\.tsx?$/.test(f) && !f.includes(".test.")).map((f) => path.join(dir, f));
    files.push(path.resolve(import.meta.dirname, "upMeta.ts"));
    const slips = files.flatMap((f) =>
      fs.readFileSync(f, "utf8").split("\n").flatMap((line, i) => (slip.test(line) ? [`${path.basename(f)}:${i + 1}`] : [])),
    );
    expect(slips).toEqual([]);
  });
});
