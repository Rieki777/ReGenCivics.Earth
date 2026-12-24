import { describe, expect, it } from "vitest";
import { getUpLeague, getUpQuest, UP_LEAGUES, UP_QUESTS } from "./upGame";
import { upQuestTelling } from "./upQuestFuture";
import { checkUpWords, getUpWordField, readUpgradeWordKey, UP_UPGRADE_FIELDS, UP_WORD_FIELDS, upgradeWordKey } from "./upWordFields";
import { leagueInWords, leagueKey, NO_UP_WORDS, questInWords, questLineKey, questOpening, questOpeningKey } from "./upWords";

const line = getUpWordField(questLineKey("nutritious-food"))!;
const story = UP_UPGRADE_FIELDS.story;

describe("what an editor can change", () => {
  it("is every Quest's opening and line, and every League's three lines, and nothing else", () => {
    const keys = UP_WORD_FIELDS.map((f) => f.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys.sort()).toEqual(
      [
        ...UP_QUESTS.flatMap((q) => [questOpeningKey(q.slug), questLineKey(q.slug)]),
        ...UP_LEAGUES.flatMap((l) => (["holds", "leads", "dayLine"] as const).map((p) => leagueKey(l.key, p))),
      ].sort(),
    );
    for (const key of ["quest.nutritious-food.name", "quest.nutritious-food.stage", "quest.no-such-quest.line", "partner.letter", "__proto__", "constructor"]) {
      expect([key, getUpWordField(key)]).toEqual([key, undefined]);
    }
  });

  it("has no words in the code that an editor couldn't save back unchanged", () => {
    for (const f of UP_WORD_FIELDS) if (f.draft !== null) expect([f.key, checkUpWords(f, f.draft)]).toEqual([f.key, { words: f.draft }]);
  });

  it("holds an opening to what keeps the Join button on an iPhone's first screen", () => {
    // 300 for every name, and our own longest draft (328, under a one-line name) can still be saved as it is.
    const openings = UP_QUESTS.map((q) => getUpWordField(questOpeningKey(q.slug))!);
    expect(openings.filter((f) => f.limit !== 300).map((f) => [f.key, f.limit])).toEqual([["quest.nutritious-food.opening", 328]]);
    expect(openings.every((f) => f.easy === 240)).toBe(true);
  });

  it("reads an Upgrade's key, and no near miss", () => {
    expect(readUpgradeWordKey(upgradeWordKey(12, "story"))).toEqual({ id: 12, part: "story" });
    for (const key of ["upgrade.12.status", "upgrade.0.title", "upgrade.012.title", "upgrade.1e3.title", "upgrade.12.title.x", " upgrade.12.title", "upgrade.99999999999.title"]) {
      expect([key, readUpgradeWordKey(key)]).toEqual([key, null]);
    }
  });
});

describe("checking an editor's words", () => {
  it("tidies spaces, and keeps a story's line breaks only where they show", () => {
    expect(checkUpWords(line, "  Food that\n nourishes   everyone. ")).toEqual({ words: "Food that nourishes everyone." });
    expect(checkUpWords(story, "One.\r\n\r\n\r\n\r\n Two  here. ")).toEqual({ words: "One.\n\nTwo here." });
  });

  it("drops a full stop the page adds itself", () => {
    const holds = getUpWordField(leagueKey("water", "holds"))!;
    expect(checkUpWords(holds, "Belonging to one another.")).toEqual({ words: "Belonging to one another" });
  });

  it("refuses tags and web addresses, and says why", () => {
    for (const bad of ["<b>Food</b> for all", "Food <img src=x onerror=alert(1)>", "</script><script>alert(1)</script>", "<!-- hidden -->"]) {
      expect(checkUpWords(line, bad).problem).toMatch(/plain words/);
    }
    for (const bad of ["Hello {{NONCE}}", "Hello {{", "}} hello"]) expect(checkUpWords(line, bad).problem).toMatch(/curly brackets/);
    for (const bad of ["See https://example.org", "HTTP://EXAMPLE.ORG", "Go to www.example.org"]) expect(checkUpWords(line, bad).problem).toMatch(/Links/);
    // Its own names and ordinary signs are words.
    for (const fine of ["Played at UP.Game, and at unitedplan.et", "Fewer than < 5, more than > 3", "Food & water for \"all\""]) expect(checkUpWords(line, fine)).toEqual({ words: fine });
  });

  it("takes out what an editor can't see", () => {
    expect(checkUpWords(line, "Food\u202Efor\u200B \uFEFFall\u0000")).toEqual({ words: "Foodfor all" });
    // A joined emoji needs its joiner.
    expect(checkUpWords(line, "Growers 👩‍🌾 everywhere")).toEqual({ words: "Growers 👩‍🌾 everywhere" });
  });

  it("refuses nothing at all, and more than the page holds", () => {
    expect(checkUpWords(line, " \n ").problem).toBe("Write something first.");
    expect(checkUpWords(line, "a".repeat(line.limit))).toEqual({ words: "a".repeat(line.limit) });
    expect(checkUpWords(line, "a".repeat(line.limit + 1)).problem).toBe("That's 1 character too long for the page.");
  });
});

describe("a page reading the edited words", () => {
  const food = getUpQuest("nutritious-food")!;

  it("shows the words in the code until someone edits them", () => {
    expect(questInWords(food, NO_UP_WORDS)).toEqual(food);
    for (const l of UP_LEAGUES) expect(leagueInWords(l, NO_UP_WORDS)).toEqual(l);
    expect(questOpening(food.slug, NO_UP_WORDS)).toEqual({ telling: upQuestTelling(food.slug), draft: true });
  });

  it("shows an editor's words in place, and leaves the rest alone", () => {
    const words = { [questLineKey(food.slug)]: "Food for all of life.", [leagueKey("air", "leads")]: "When Air leads, we breathe." };
    expect(questInWords(food, words)).toEqual({ ...food, line: "Food for all of life." });
    expect(questInWords(getUpQuest("water-security")!, words)).toEqual(getUpQuest("water-security"));
    expect(leagueInWords(getUpLeague("air")!, words)).toEqual({ ...getUpLeague("air")!, leads: "When Air leads, we breathe." });
  });

  it("calls an opening an example only while it is our draft, and gives an untold Quest one", () => {
    expect(questOpening(food.slug, { [questOpeningKey(food.slug)]: "We ate well." })).toEqual({ telling: "We ate well.", draft: false });
    expect(questOpening("gender-harmony", NO_UP_WORDS)).toBeNull();
    expect(questOpening("gender-harmony", { [questOpeningKey("gender-harmony")]: "We found balance." })).toEqual({ telling: "We found balance.", draft: false });
  });
});
