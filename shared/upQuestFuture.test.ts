import { describe, expect, it } from "vitest";
import { UP_QUESTS, UP_SAMPLE_UPGRADES } from "./upGame";
import { UP_QUEST_FUTURES, upQuestIsTold } from "./upQuestFuture";

describe("the future each Quest's page opens on", () => {
  it("is woven only from Upgrades that sit in that Quest", () => {
    for (const quest of UP_QUESTS) {
      const future = UP_QUEST_FUTURES[quest.slug];
      const own = UP_SAMPLE_UPGRADES.filter((u) => u.questSlugs.includes(quest.slug)).map((u) => u.slug);
      expect([quest.slug, upQuestIsTold(quest.slug)]).toEqual([quest.slug, own.length > 0]);
      if (!future) {
        // No Upgrade, no telling: the page says it is still to be told.
        expect([quest.slug, own]).toEqual([quest.slug, []]);
        continue;
      }
      expect(future.from.length).toBeGreaterThan(0);
      expect(own).toEqual(expect.arrayContaining([...future.from]));
    }
  });

  it("says nothing its Upgrades don't: every longer word comes from them", () => {
    // Joining words the weave needs. Anything else new here is an invention, and
    // so is a new subject: "Communities traded" stood where the sample says
    // "Members", whose own example is a network of businesses (2026-12-23).
    const joining = new Set(["with", "made", "more", "them", "together", "then", "room", "their"]);
    const words = (s: string) => s.toLowerCase().match(/[a-z]{4,}/g) ?? [];
    for (const quest of UP_QUESTS) {
      const future = UP_QUEST_FUTURES[quest.slug];
      if (!future) continue;
      const known = new Set(UP_SAMPLE_UPGRADES.filter((u) => future.from.includes(u.slug)).flatMap((u) => words(`${u.title} ${u.story}`)));
      const added = words(future.telling).filter((w) => !known.has(w) && !joining.has(w));
      expect([quest.slug, added]).toEqual([quest.slug, []]);
    }
  });

  it("fits on a phone's first screen with the button", () => {
    for (const quest of UP_QUESTS) expect((UP_QUEST_FUTURES[quest.slug]?.telling ?? "").length).toBeLessThanOrEqual(330);
  });
});
