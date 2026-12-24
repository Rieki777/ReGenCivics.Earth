/**
 * The focus areas a member picks under Settings, kept in the same
 * comma-separated words as the rest of their interests
 * (userProfiles.questInterests): the welcome steps write there, the member
 * directory shows and filters it, and the profile form edits it. The picks used
 * to go to a column of player_profiles that no migration ever made, so opening
 * Settings failed and nothing was saved (PR 254; the member walk, 2026-12-23).
 */
export const FOCUS_AREAS = [
  { slug: "regenerative-agriculture", label: "Regenerative Agriculture" },
  { slug: "water-systems", label: "Water Systems" },
  { slug: "local-food-economy", label: "Local Food Economy" },
  { slug: "bioregional-governance", label: "Bioregional Governance" },
  { slug: "community-health", label: "Community Health" },
  { slug: "education", label: "Education" },
  { slug: "storytelling-media", label: "Storytelling & Media" },
  { slug: "technology-tools", label: "Technology & Tools" },
  { slug: "finance-capital", label: "Finance & Capital" },
  { slug: "legal-structures", label: "Legal Structures" },
  { slug: "land-access", label: "Land Access" },
  { slug: "indigenous-stewardship", label: "Indigenous Stewardship" },
] as const;

const words = (interests: string | null | undefined) => (interests ?? "").split(",").map((w) => w.trim()).filter(Boolean);
/** Saved text has its "&" written out as an entity (cleanText on the server). */
const plain = (word: string) => word.replace(/&amp;/gi, "&").toLowerCase();
const areaFor = (word: string) => FOCUS_AREAS.find((a) => a.label.toLowerCase() === plain(word));

/** The picks among somebody's interests. */
export function focusSlugsIn(interests: string | null | undefined): string[] {
  return words(interests).flatMap((w) => areaFor(w)?.slug ?? []);
}

/** Only the words they wrote themselves: the picks have buttons of their own. */
export function ownInterests(interests: string | null | undefined): string {
  return words(interests).filter((w) => !areaFor(w)).join(", ");
}

/**
 * What to save when somebody writes their interests by hand: those words, with
 * every pick they already had and any they named. The box and the buttons share
 * one list, and saving the box used to wipe the picks (2026-12-23).
 */
export function interestsAsWritten(saved: string | null | undefined, written: string): string {
  return interestsWithFocus(written, [...focusSlugsIn(saved), ...focusSlugsIn(written)]);
}

/** Their interests with these picks and no others. Words they wrote themselves stay. */
export function interestsWithFocus(interests: string | null | undefined, slugs: string[]): string {
  const theirs = words(interests).filter((w) => !areaFor(w));
  const picked = FOCUS_AREAS.filter((a) => slugs.includes(a.slug)).map((a) => a.label);
  return [...theirs, ...picked].join(", ");
}
