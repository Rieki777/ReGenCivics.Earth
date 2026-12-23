/**
 * The achieved future each Quest's page opens on, told in the past tense.
 *
 * Draft copy for United Planet to replace. Its whitepaper and deck name the
 * Quests and describe none of their futures (read 2026-12-23), so these are
 * woven only from the sample Upgrades already on the site, and `from` says
 * which. Nothing here may go further than those stories: upQuestFuture.test.ts
 * checks the sources. A Quest with no Upgrade has no telling, and its page says
 * that instead of making one up.
 */

/**
 * Whether the pages show these drafts, each labelled as an example. False opens
 * every Quest on its purpose line instead, and changes nothing else.
 */
export const UP_SHOW_DRAFT_TELLINGS: boolean = true;

export type UpQuestFuture = { telling: string; from: readonly string[] };

export const UP_QUEST_FUTURES: Readonly<Record<string, UpQuestFuture>> = {
  "community-abundance": {
    telling:
      "Every neighbourhood kept a commons. Tools, kitchens, land and skills were shared, and nobody went without what a neighbour could give. Members traded in credit with each other, and value stayed in the community. Villages and towns made and shared clean power that they owned together.",
    from: ["a-commons-in-every-neighbourhood", "mutual-credit-at-home", "community-owned-energy"],
  },
  "wealthy-commons": {
    telling: "Every neighbourhood kept a commons. Tools, kitchens, land and skills were shared, and nobody went without what a neighbour could give.",
    from: ["a-commons-in-every-neighbourhood"],
  },
  "regenerative-living": {
    telling:
      "New homes were built from local, living materials, and made more energy and clean water than they used. Villages shared what worked, so a practice proven in one place reached the next within a season.",
    from: ["homes-that-give-back", "villages-as-living-labs"],
  },
  "water-security": {
    telling: "Rivers were recognised as living beings. Following the Whanganui River, more of them gained legal personhood, with named guardians to speak for them.",
    from: ["rivers-with-guardians"],
  },
  "peace-and-justice": {
    telling: "Every city council heard from future generations. Councils made room for their voice, as Japan's Future Design councils did first.",
    from: ["future-generations-on-every-council"],
  },
  "circular-economies": {
    telling: "Mutual credit kept wealth circulating at home. Members traded in credit with each other, the way the Swiss WIR network has for ninety years, and value stayed in the community.",
    from: ["mutual-credit-at-home"],
  },
  "systemic-transformation": {
    telling:
      "Companies, cities and communities formed Circles around shared outcomes, and wrote what they learned to a shared memory. A food company brought its suppliers, farmers, customers and investors into one Circle, and each saw its part in the whole. Every city council heard from future generations.",
    from: ["organisations-as-teams-of-teams", "value-chain-circle", "future-generations-on-every-council"],
  },
  "health-and-wellbeing": {
    telling: "School meals came from farms nearby. Schools bought from regenerative farms within a day's drive, and children ate food grown in living soil.",
    from: ["school-meals-from-nearby-farms"],
  },
  "nutritious-food": {
    telling:
      "Schools bought from regenerative farms within a day's drive, and children ate food grown in living soil. Paper and reusable packaging replaced single-use plastic from farm to table, and then plastic left the water too. Suppliers, farmers, customers and investors worked on one shared outcome, and each saw its part in the whole.",
    from: ["school-meals-from-nearby-farms", "plastic-left-the-food-chain", "value-chain-circle"],
  },
  "unleashing-potential": {
    telling:
      "Communities held rites of passage that helped each young person find what was theirs to do. Contribution counted in every form, from building a company to bringing joy as an improviser.",
    from: ["a-rite-of-passage-for-every-young-person", "every-gift-recognised"],
  },
  "societal-thriving": {
    telling:
      "Wellbeing stood beside GDP as the measure of a nation's progress, as Bhutan showed the way. Communities organised their care around belonging, and every kind of gift was recognised, from building a company to bringing joy as an improviser.",
    from: ["wellbeing-as-the-measure", "ubuntu-as-everyday-practice", "every-gift-recognised"],
  },
  "nature-stewardship": {
    telling:
      "Neighbouring landholders joined their land into corridors, and wildlife moved freely across whole regions. Following the Whanganui River, more rivers gained legal personhood, with named guardians to speak for them.",
    from: ["wildlife-corridors-reconnected", "rivers-with-guardians"],
  },
  "ocean-stewardship": {
    telling: "The Mediterranean was cleared of microplastics. A Circle of coastal cities, companies and fishers removed them together.",
    from: ["mediterranean-free-of-microplastics"],
  },
  "planetary-health": {
    telling:
      "Each planetary boundary we had crossed was brought back into the safe zone, one at a time. Single-use plastic left the food chain, then the water, and the Mediterranean was cleared of microplastics.",
    from: ["back-within-the-boundaries", "plastic-left-the-food-chain", "mediterranean-free-of-microplastics"],
  },
  "ubiquitous-energy": {
    telling:
      "Solar, wind and water power reached the last homes without electricity, starting with the host country of COP32. Villages and towns made and shared clean power that they owned together.",
    from: ["clean-power-in-every-home", "community-owned-energy"],
  },
};

/** The words a Quest's page opens on, or null when there are none to show. */
export function upQuestTelling(slug: string): string | null {
  return UP_SHOW_DRAFT_TELLINGS ? (UP_QUEST_FUTURES[slug]?.telling ?? null) : null;
}

/** Whether anyone has told a story of this Quest, whatever the page shows of it: it has missions exactly when they have. */
export function upQuestIsTold(slug: string): boolean {
  return slug in UP_QUEST_FUTURES;
}
