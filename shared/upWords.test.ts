import { describe, expect, it } from "vitest";
import { getUpGame, getUpLeague, getUpQuest, UP_COUNCIL_ROLES, UP_EMBASSIES, UP_GAMES_2027, UP_LEAGUES, UP_MOVES, UP_QUESTS, UP_STAR_AWARDS, UP_TEN_WAYS } from "./upGame";
import { upPageMeta } from "./upMeta";
import { pageWord, UP_PAGE_KEYS, UP_PAGES, wordParts } from "./upPageWords";
import { upQuestTelling } from "./upQuestFuture";
import { checkUpWords, getUpWordField, readUpgradeWordKey, UP_UPGRADE_FIELDS, UP_WORD_FIELDS } from "./upWordFields";
import { embassyInWords, embassyKey, gameInWords, gameNoteKey, leagueInWords, leagueKey, moveInWords, moveKey, NO_UP_WORDS, questInWords, questLineKey, questOpening, questOpeningKey, roleInWords, roleKey, tenWays, upgradeWordKey, wayKey } from "./upWords";

const line = getUpWordField(questLineKey("nutritious-food"))!;
const story = UP_UPGRADE_FIELDS.story;

describe("what an editor can change", () => {
  it("is every Quest's opening and line, every League's three lines, and the pages' own wording, and nothing else", () => {
    const keys = UP_WORD_FIELDS.map((f) => f.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys.sort()).toEqual(
      [
        ...UP_QUESTS.flatMap((q) => [questOpeningKey(q.slug), questLineKey(q.slug)]),
        ...UP_LEAGUES.flatMap((l) => (["holds", "leads", "dayLine"] as const).map((p) => leagueKey(l.key, p))),
        ...UP_PAGE_KEYS.flatMap((page) => Object.keys(UP_PAGES[page].words).map((name) => `page.${page}.${name}`)),
        ...UP_MOVES.flatMap((m) => [moveKey(m.key, "line"), moveKey(m.key, "here")]),
        ...UP_TEN_WAYS.map((_, i) => wayKey(i + 1)),
        ...UP_COUNCIL_ROLES.map((r) => roleKey(r.key)),
        ...UP_GAMES_2027.map((g) => gameNoteKey(g.slug)),
        ...UP_EMBASSIES.flatMap((e) => [embassyKey(e.slug, "line"), embassyKey(e.slug, "status")]),
      ].sort(),
    );
    for (const key of ["quest.nutritious-food.name", "quest.nutritious-food.stage", "quest.no-such-quest.line", "partner.letter", "__proto__", "constructor"]) {
      expect([key, getUpWordField(key)]).toEqual([key, undefined]);
    }
  });

  it("has no words in the code that an editor couldn't save back unchanged", () => {
    for (const f of UP_WORD_FIELDS) if (f.draft !== null) expect([f.key, checkUpWords(f, f.draft)]).toEqual([f.key, { words: f.draft }]);
  });

  it("leaves the words about Stars, money and partnership to an admin", () => {
    const about = /\b(stars?|money|partners?|cash|treasury|currency|citizenship)\b/i;
    const open = UP_WORD_FIELDS.filter((f) => f.page && !f.admin && about.test(`${f.label} ${f.draft ?? ""}`)).map((f) => f.key);
    // Read one by one, 2026-12-31: one game's own name for itself.
    expect(open).toEqual([gameNoteKey("egypt-eclipse")]);
  });

  it("never offers an editor consent, privacy, sign-in or error wording", () => {
    const about = /\b(consent|privacy|private|read it|reads it|nobody sees|sees? who|sign in|signed in|delete|didn't load|try again)\b/i;
    expect(UP_WORD_FIELDS.filter((f) => about.test(f.draft ?? "") && !f.admin).map((f) => f.key)).toEqual([]);
    // One such promise is on the list, for an admin: who reads a recommendation.
    expect(UP_WORD_FIELDS.filter((f) => about.test(f.draft ?? "")).map((f) => f.key)).toEqual(["page.council.recommendedText"]);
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

  it("keeps what the site fills in, and refuses a bracket it can't fill", () => {
    const earn = getUpWordField("page.how.starsEarn")!;
    expect(checkUpWords(earn, "You get {passport} for your passport.")).toEqual({ words: "You get {passport} for your passport." });
    for (const bad of ["You get {pasport}.", "You get {passport.", "You get passport}."]) expect(checkUpWords(earn, bad).problem).toMatch(/\{passport\}.*Check the curly brackets/);
  });

  it("finds a link, a tag or a mark that an invisible character splits, and keeps a joined emoji", () => {
    const hidden = ["\u200d", "\u200c", "\u2060", "\ufe0f", "\u034f", "\u{E0061}"];
    for (const mark of hidden) {
      expect([mark.codePointAt(0)!.toString(16), checkUpWords(line, `See h${mark}ttps://example.org`).problem]).toEqual([mark.codePointAt(0)!.toString(16), "Links can't go in these words. Take the web address out."]);
      expect(checkUpWords(line, `A <${mark}b>word`).problem).toMatch(/plain words/);
      expect(checkUpWords(line, `A {${mark}{NONCE}}`).problem).toMatch(/curly brackets/);
    }
    // Words spelled out in tag characters are gone, and so is a joiner that joins nothing in Latin.
    expect(checkUpWords(line, "Food\u{E0053}\u{E0045} for\u200c all")).toEqual({ words: "Food for all" });
  });

  it("takes only a number where the page shows one, because other sentences fill it in", () => {
    const games = getUpWordField("page.home.games")!;
    for (const fine of ["44", "1,000+", "~4,000"]) expect(checkUpWords(games, fine)).toEqual({ words: fine });
    for (const bad of ["7% profit", "many", "+"]) expect(checkUpWords(games, bad).problem).toMatch(/a number on its own/);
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

  it("fills in the site's own numbers and names, wherever an editor puts them", () => {
    expect(pageWord("page.home.passportText")).toContain(`adds ${UP_STAR_AWARDS.invitationAccepted} Stars.`);
    expect(pageWord("page.home.passportText", { "page.home.passportText": "{invitation} Stars for each friend." })).toBe(`${UP_STAR_AWARDS.invitationAccepted} Stars for each friend.`);
    expect(pageWord("page.footer.gift")).toBe("This site is a gift from ReGen Civics, built on its open tools.");
    expect(wordParts("{a}{b} {c", { a: "1" })).toEqual([{ fill: "a" }, "{b}", " {c"]);
    expect(wordParts("{constructor}", { a: "1" })).toEqual(["{constructor}"]);
  });

  it("shows the lists in an editor's words, one piece at a time", () => {
    const words = { [moveKey("tell", "here")]: "Told at every game.", [wayKey(10)]: "Listen first", [gameNoteKey("immersive-futures-usa")]: "In California.", [embassyKey("amora", "status")]: "Hosts a circle." };
    const weaver = UP_COUNCIL_ROLES.find((r) => r.key === "weaver")!;
    expect(roleInWords(weaver, { [roleKey("weaver")]: "Brings people together." })).toEqual({ ...weaver, line: "Brings people together." });
    const tell = UP_MOVES.find((m) => m.key === "tell")!;
    expect(moveInWords(tell, words)).toEqual({ ...tell, here: "Told at every game." });
    expect(tenWays(words).map((w) => w.way)).toEqual([...UP_TEN_WAYS.slice(0, 9), "Listen first"]);
    expect(gameInWords(getUpGame("immersive-futures-usa")!, words).note).toBe("In California.");
    expect(gameInWords(getUpGame("egypt-eclipse")!, words)).toBe(getUpGame("egypt-eclipse"));
    const amora = UP_EMBASSIES.find((e) => e.slug === "amora")!;
    expect(embassyInWords(amora, words)).toEqual({ ...amora, status: "Hosts a circle." });
  });

  it("describes a page to search engines and share previews in the same words", () => {
    expect(upPageMeta("/games", null, { "page.games.share": "Thirteen games." }).description).toBe("Thirteen games.");
    for (const path of ["/", "/join/abc"]) expect(upPageMeta(path, null, { "page.home.share": "A game for Earth." }).description).toBe("A game for Earth.");
  });
});
