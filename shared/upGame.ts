/**
 * United Planet (UP Games) content: the four Leagues, the 16 Gaian Quests, the
 * 2027 games, the seven moves, the Council roles, the Embassies and the sample
 * Upgrades. Data only, no imports from client or server, so both halves of the
 * app (and the harness) can read it.
 *
 * Source: United Planet's whitepaper "Remember the Future" (December 2026) and
 * its 2027 partner deck. Quest names follow the whitepaper; up.game's older
 * "Nourishing Food" is the same Quest as "Nutritious Food". Copy is written in
 * British English, as United Planet's own papers are. ADR-81,
 * docs/planning/UNITED_PLANET_GAME_SITE_BRIEF.md.
 *
 * Every string here is user-facing: STEERING.md section 1 applies.
 */

export type UpLeagueKey = "water" | "fire" | "air" | "earth";

export const UP_LEAGUE_KEYS: readonly UpLeagueKey[] = ["water", "fire", "air", "earth"] as const;

export interface UpLeague {
  key: UpLeagueKey;
  name: string;
  /** The game day this element holds. */
  day: string;
  /** What the League holds, in the whitepaper's words. */
  holds: string;
  /** What happens when this element leads. */
  leads: string;
  /** What the game day opens. */
  dayLine: string;
}

export const UP_LEAGUES: readonly UpLeague[] = [
  {
    key: "water",
    name: "Water League",
    day: "Water Day",
    holds: "Belonging to the Gaian planetary nation",
    leads: "When Water leads, community deepens.",
    dayLine: "The rise of communities and the commons.",
  },
  {
    key: "fire",
    name: "Fire League",
    day: "Fire Day",
    holds: "Transformation at every fractal",
    leads: "When Fire leads, transformation accelerates.",
    dayLine: "The transformation of culture, society and the economy.",
  },
  {
    key: "air",
    name: "Air League",
    day: "Air Day",
    holds: "Life's potential realised",
    leads: "When Air leads, potential opens.",
    dayLine: "All life reaching its fullest potential.",
  },
  {
    key: "earth",
    name: "Earth League",
    day: "Earth Day",
    holds: "An eco-centric planetary civilisation",
    leads: "When Earth leads, we remember what we are stewarding and why.",
    dayLine: "Planetary thriving and our union with Gaia.",
  },
] as const;

export function getUpLeague(key: string | null | undefined): UpLeague | undefined {
  return UP_LEAGUES.find((l) => l.key === key);
}

/**
 * Where a Quest stands (Lucian, 2026-12-22): Quests open as they find the
 * support they need, so the site promises a launch year for the backed ones
 * only. launching: backed to launch in 2027. next: could follow once it has
 * its support. later: the rest. Any Upgrade can be signalled, whatever its Quest's stage. This replaced
 * "nine Quests launch at Davos", from the whitepaper.
 */
export type UpQuestStageKey = "launching" | "next" | "later";

export interface UpQuest {
  slug: string;
  name: string;
  league: UpLeagueKey;
  stage: UpQuestStageKey;
  /** One line about the achieved future the Quest holds. Draft copy for United Planet to replace. */
  line: string;
  /** Slug of this Quest's own 2027 UP Game, when it has one. */
  gameSlug?: string;
}

export const UP_QUESTS: readonly UpQuest[] = [
  // Water
  { slug: "community-abundance", name: "Community Abundance", league: "water", stage: "launching", gameSlug: "community-abundance-borneo", line: "Communities that hold enough for everyone in them, and share it." },
  { slug: "wealthy-commons", name: "The Wealthy Commons", league: "water", stage: "later", line: "Land, water, knowledge and tools held in common, and growing richer with use." },
  { slug: "regenerative-living", name: "Regenerative Living", league: "water", stage: "launching", gameSlug: "regenerative-living-japan", line: "Homes, villages and cities that give back more than they take." },
  { slug: "water-security", name: "Water Security", league: "water", stage: "later", line: "Clean water for every being, with every watershed cared for." },
  // Fire
  { slug: "peace-and-justice", name: "Peace and Justice", league: "fire", stage: "later", line: "Planetary peace, held by justice that repairs." },
  { slug: "gender-harmony", name: "Gender Harmony", league: "fire", stage: "later", line: "The masculine and feminine in balance, in every person and every institution." },
  { slug: "circular-economies", name: "Circular Economies", league: "fire", stage: "later", line: "Economies where every material comes back around and nothing is wasted." },
  { slug: "systemic-transformation", name: "Systemic Transformation", league: "fire", stage: "next", gameSlug: "systemic-transformation-new-york", line: "Institutions redesigned as whole systems, from the future backwards." },
  // Air
  { slug: "health-and-wellbeing", name: "Health and Wellbeing", league: "air", stage: "later", line: "Health as the ordinary state of people and places." },
  { slug: "nutritious-food", name: "Nutritious Food", league: "air", stage: "launching", gameSlug: "nutritious-food-ibiza", line: "Food that nourishes people, soil and the whole web of life." },
  { slug: "unleashing-potential", name: "Unleashing Potential", league: "air", stage: "next", gameSlug: "unleashing-potential-india-bhutan", line: "Every person finding and living what is theirs to do." },
  { slug: "societal-thriving", name: "Societal Thriving", league: "air", stage: "next", gameSlug: "societal-thriving-bhutan", line: "Societies that measure their success by the wellbeing of all life." },
  // Earth
  { slug: "nature-stewardship", name: "Nature Stewardship", league: "earth", stage: "next", gameSlug: "nature-stewardship-costa-rica", line: "People living as stewards of the living world they belong to." },
  { slug: "ocean-stewardship", name: "Ocean Stewardship", league: "earth", stage: "later", line: "Oceans full of life again, from the reefs to the deep." },
  { slug: "planetary-health", name: "Planetary Health", league: "earth", stage: "next", gameSlug: "planetary-health-nusa-penida", line: "A planet back within the boundaries that keep it stable." },
  { slug: "ubiquitous-energy", name: "Ubiquitous Energy", league: "earth", stage: "next", gameSlug: "ubiquitous-energy-ethiopia", line: "Clean energy for everyone, everywhere, owned close to home." },
] as const;

export function getUpQuest(slug: string | null | undefined): UpQuest | undefined {
  return UP_QUESTS.find((q) => q.slug === slug);
}

/**
 * A Quest's name where a sentence already says "the": "the Wealthy Commons
 * Quest". One Quest's own name starts with "The", and its Council page was
 * headed "The The Wealthy Commons Council" (2026-12-23).
 */
export function afterThe(questName: string): string {
  return questName.replace(/^the /i, "");
}

const WAITING_LINE = "This Quest opens once it has the support it needs.";
const UP_QUEST_STAGES: Record<UpQuestStageKey, { badge: string; line: string }> = {
  launching: { badge: "Launching in 2027", line: "This Quest is preparing to launch in 2027." },
  next: { badge: "Next to launch", line: WAITING_LINE },
  later: { badge: "Launching later", line: WAITING_LINE },
};

/** The one place a Quest's launch words live: every badge, label and server-drawn page reads them here. */
export function upQuestStage(quest: Pick<UpQuest, "stage">): { key: UpQuestStageKey; badge: string; line: string } {
  return { key: quest.stage, ...UP_QUEST_STAGES[quest.stage] };
}

const COUNT_WORDS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"] as const;

/** "Three", for a sentence that opens with how many Quests are launching. */
function launchingCountWord(): string {
  const n = UP_QUESTS.filter((q) => q.stage === "launching").length;
  return COUNT_WORDS[n] ?? String(n);
}

export function upQuestsInLeague(league: UpLeagueKey): UpQuest[] {
  return UP_QUESTS.filter((q) => q.league === league);
}

export const UP_QUEST_SLUGS: readonly string[] = UP_QUESTS.map((q) => q.slug);

export interface UpGame {
  slug: string;
  title: string;
  place: string;
  /** ISO dates, inclusive. */
  start: string;
  end: string;
  /** The Quest this game is for. Absent for partner games and Future Quests. */
  questSlug?: string;
  note?: string;
}

/** The 2027 UP Games. Target dates from the whitepaper; each Quest game aims to be backed before it runs. */
export const UP_GAMES_2027: readonly UpGame[] = [
  { slug: "future-quests-davos", title: "Future Quests", place: "Davos, Switzerland", start: "2027-01-17", end: "2027-01-23", note: "The 44th UP Game, played during the World Economic Forum week." },
  { slug: "unleashing-potential-india-bhutan", title: "Unleashing Potential", place: "Jaipur, India, then Bhutan", start: "2027-03-19", end: "2027-03-25", questSlug: "unleashing-potential" },
  { slug: "societal-thriving-bhutan", title: "Societal Thriving", place: "Paro, Thimphu and Punakha, Bhutan", start: "2027-03-25", end: "2027-03-31", questSlug: "societal-thriving" },
  { slug: "nature-stewardship-costa-rica", title: "Nature Stewardship", place: "Costa Rica", start: "2027-04-18", end: "2027-04-24", questSlug: "nature-stewardship" },
  { slug: "community-abundance-borneo", title: "Community Abundance", place: "Sabah and Sarawak, Borneo, Malaysia", start: "2027-05-16", end: "2027-05-22", questSlug: "community-abundance" },
  { slug: "nutritious-food-ibiza", title: "Nutritious Food", place: "Ibiza, Spain", start: "2027-06-20", end: "2027-06-26", questSlug: "nutritious-food" },
  { slug: "egypt-eclipse", title: "Egypt Eclipse", place: "Egypt", start: "2027-08-01", end: "2027-08-07", note: "A partner game, for the total eclipse of 2 August." },
  { slug: "immersive-futures-usa", title: "Immersive Futures", place: "USA", start: "2027-08-29", end: "2027-09-04" },
  { slug: "systemic-transformation-new-york", title: "Systemic Transformation", place: "New York, during Nature Week", start: "2027-09-19", end: "2027-09-25", questSlug: "systemic-transformation" },
  { slug: "regenerative-living-japan", title: "Regenerative Living", place: "Yugawara, Japan", start: "2027-10-10", end: "2027-10-16", questSlug: "regenerative-living", note: "Dates to confirm." },
  { slug: "planetary-health-nusa-penida", title: "Planetary Health", place: "Nusa Penida, Indonesia", start: "2027-10-17", end: "2027-10-23", questSlug: "planetary-health" },
  { slug: "ubiquitous-energy-ethiopia", title: "Ubiquitous Energy", place: "Ethiopia, host of COP32", start: "2027-11-21", end: "2027-11-27", questSlug: "ubiquitous-energy" },
] as const;

export function getUpGame(slug: string | null | undefined): UpGame | undefined {
  return UP_GAMES_2027.find((g) => g.slug === slug);
}

/** Whole days from today to a date (UTC), and 0 once it has come. */
export function upDaysUntil(isoDate: string, now: Date = new Date()): number {
  return Math.max(0, Math.ceil((Date.parse(`${isoDate}T00:00:00Z`) - now.getTime()) / 86_400_000));
}

/**
 * The game still to come, soonest first, with the whole days until it starts
 * (UTC dates). Shared so the server's first paint and the app count the same.
 */
export function upNextGame(now: Date = new Date()): { game: UpGame; days: number; playing: boolean } | null {
  const today = now.toISOString().slice(0, 10);
  const game = UP_GAMES_2027.find((g) => g.end >= today);
  if (!game) return null;
  return { game, days: upDaysUntil(game.start, now), playing: game.start <= today };
}

/** The home page's "2027 · You are here" line, which changes with Davos. */
export function upNowLine(now: Date = new Date()): string {
  const today = now.toISOString().slice(0, 10);
  const davos = getUpGame("future-quests-davos")!;
  if (today >= davos.start && today <= davos.end) return "The year of Quests. Future Quests is playing in Davos this week.";
  return `The year of Quests. ${launchingCountWord()} are launching, and all sixteen are open to explore.`;
}

/** The nav chip's words for the next game: "Davos in 31 days", or "Live in Davos". */
export function upNextGameChip(now: Date = new Date()): { label: string; ariaLabel: string } | null {
  const next = upNextGame(now);
  if (!next) return null;
  const place = next.game.place.split(",")[0];
  const when = next.playing ? `Live in ${place}` : `${place} in ${next.days} ${next.days === 1 ? "day" : "days"}`;
  return { label: when, ariaLabel: next.playing ? `Playing now in ${place}. See the 2027 games.` : `${when}. See the 2027 games.` };
}

export type UpMoveStatus = "live" | "curators" | "later";

export interface UpMove {
  key: string;
  name: string;
  line: string;
  /** What this site does with the move today. */
  status: UpMoveStatus;
  here: string;
}

/** The seven moves of the World Game, from Imagine to Tell. */
export const UP_MOVES: readonly UpMove[] = [
  { key: "imagine", name: "Imagine", line: "Play an UP Game or join a Quest.", status: "live", here: "Make your passport and choose the Upgrades you want to work on." },
  { key: "name", name: "Name", line: "An Upgrade is recognised from what was said, and credited to its sources.", status: "curators", here: "Curators add Upgrades and credit who said them." },
  { key: "curate", name: "Curate", line: "The Quest's Council validates it, splits it or rescopes it.", status: "curators", here: "Until the Councils gather, curators mark Upgrades as curated." },
  { key: "adopt", name: "Adopt", line: "One or more Circles take it on.", status: "live", here: "People who signal the same Upgrade form an Upgrade team. Circles are planned for 2028." },
  { key: "back", name: "Back", line: "Stars go into its treasury as a Star Bond.", status: "later", here: "Opens after legal advice. No money moves on this site." },
  { key: "deliver", name: "Deliver", line: "Circles do the work, milestone by milestone.", status: "later", here: "Opens with the Circles, planned for 2028." },
  { key: "tell", name: "Tell", line: "The verified outcome becomes a story, which invites the next Gaians.", status: "later", here: "Opens as the first outcomes are verified." },
] as const;

export interface UpCouncilRole {
  key: string;
  name: string;
  line: string;
}

/** The six proposed roles among a Quest Council's twelve. Gaia is the thirteenth member: a voice, never a vote. */
export const UP_COUNCIL_ROLES: readonly UpCouncilRole[] = [
  { key: "convener", name: "Convener", line: "Calls the Council together and holds its agenda." },
  { key: "curator", name: "Curator", line: "Looks after the Quest's Upgrades: validates, splits and rescopes them." },
  { key: "weaver", name: "Weaver", line: "Connects people, Circles and Upgrades across the Quest." },
  { key: "treasurer", name: "Treasurer", line: "Verifies outcomes on independent evidence before money is released." },
  { key: "storyteller", name: "Storyteller", line: "Tells the Quest's story as it happens." },
  { key: "delegate", name: "Delegate", line: "Carries the Council's voice to the council above it." },
] as const;

export const UP_COUNCIL_ROLE_KEYS: readonly string[] = UP_COUNCIL_ROLES.map((r) => r.key);

export interface UpEmbassy {
  slug: string;
  name: string;
  place: string;
  line: string;
  /** What the place is doing with United Planet now. */
  status: string;
  url?: string;
}

/** Planetary Embassies: places of transformation that join United Planet as members. */
export const UP_EMBASSIES: readonly UpEmbassy[] = [
  {
    slug: "costa-rica",
    name: "Costa Rica",
    place: "Costa Rica",
    line: "An eco-retreat centre in the Costa Rican rainforest.",
    status: "Hosts the Nature Stewardship game, 18 to 24 April 2027.",
  },
  {
    slug: "amora",
    name: "Amora",
    place: "Dominicalito, Costa Rica",
    line: "A regenerative village on Costa Rica's Pacific coast, and the first village to run Village OS by ReGen Civics, the open toolkit villages use to run themselves.",
    status: "Brings the Village OS circles, roles and village memory into United Planet, so Upgrades have a living village to land in.",
  },
  {
    slug: "mosteiros-azores",
    name: "Mosteiros",
    place: "Azores, Portugal",
    line: "A GeoShip bioceramic dome village at the westernmost point of Europe, where the old world ends and the new one begins.",
    status: "Planned as a permanent home for UP Games.",
  },
] as const;

export type UpUpgradeStatus = "sample" | "proposed" | "curated" | "retired";

export const UP_UPGRADE_STATUSES: readonly UpUpgradeStatus[] = ["sample", "proposed", "curated", "retired"] as const;

export interface UpUpgradeSeed {
  slug: string;
  title: string;
  /** The achieved future, told in the past tense. */
  story: string;
  questSlugs: string[];
  sourceNote: string;
}

const SAMPLE_NOTE = "A sample for United Planet to replace with an Upgrade spoken in a game.";
const WHITEPAPER_NOTE = "A sample drawn from an example in the United Planet whitepaper.";

/**
 * Sample Upgrades for the nine Quests launching or next to launch, loaded with status "sample" by
 * scripts/seed-up-upgrades.ts so the site works before the real ones arrive.
 * Curators edit, curate or retire them at /curate.
 */
export const UP_SAMPLE_UPGRADES: readonly UpUpgradeSeed[] = [
  { slug: "plastic-left-the-food-chain", title: "Single-use plastic left the food chain", story: "Paper and reusable packaging replaced single-use plastic from farm to table, and then plastic left the water too.", questSlugs: ["nutritious-food", "planetary-health"], sourceNote: WHITEPAPER_NOTE },
  { slug: "school-meals-from-nearby-farms", title: "School meals came from farms nearby", story: "Schools bought from regenerative farms within a day's drive, and children ate food grown in living soil.", questSlugs: ["nutritious-food", "health-and-wellbeing"], sourceNote: SAMPLE_NOTE },
  { slug: "value-chain-circle", title: "A food company brought its whole value chain into one Circle", story: "Suppliers, farmers, customers and investors worked on one shared outcome, and each saw its part in the whole.", questSlugs: ["nutritious-food", "systemic-transformation"], sourceNote: WHITEPAPER_NOTE },
  { slug: "homes-that-give-back", title: "Homes gave back more than they took", story: "New homes were built from local, living materials and made more energy and clean water than they used.", questSlugs: ["regenerative-living"], sourceNote: SAMPLE_NOTE },
  { slug: "villages-as-living-labs", title: "Regenerative villages became living labs", story: "Villages shared what worked, so a practice proven in one place reached the next within a season.", questSlugs: ["regenerative-living", "community-abundance"], sourceNote: SAMPLE_NOTE },
  { slug: "a-commons-in-every-neighbourhood", title: "Every neighbourhood kept a commons", story: "Tools, kitchens, land and skills were shared, and nobody went without what a neighbour could give.", questSlugs: ["community-abundance", "wealthy-commons"], sourceNote: SAMPLE_NOTE },
  { slug: "mutual-credit-at-home", title: "Mutual credit kept wealth circulating at home", story: "Members traded in credit with each other, the way the Swiss WIR network has for ninety years, and value stayed in the community.", questSlugs: ["community-abundance", "circular-economies"], sourceNote: WHITEPAPER_NOTE },
  { slug: "organisations-as-teams-of-teams", title: "Organisations worked as teams of teams", story: "Companies, cities and communities formed Circles around shared outcomes and wrote what they learned to a shared memory.", questSlugs: ["systemic-transformation"], sourceNote: WHITEPAPER_NOTE },
  { slug: "future-generations-on-every-council", title: "Every city council heard from future generations", story: "Councils gave a seat to the voice of future generations, as Japan's Future Design councils did first.", questSlugs: ["systemic-transformation", "peace-and-justice"], sourceNote: WHITEPAPER_NOTE },
  { slug: "a-rite-of-passage-for-every-young-person", title: "Every young person had a rite of passage", story: "Communities held rites of passage that helped each young person find what was theirs to do.", questSlugs: ["unleashing-potential"], sourceNote: SAMPLE_NOTE },
  { slug: "every-gift-recognised", title: "Every kind of gift was recognised", story: "Contribution counted in every form, from building a company to bringing joy as an improviser.", questSlugs: ["unleashing-potential", "societal-thriving"], sourceNote: WHITEPAPER_NOTE },
  { slug: "wellbeing-as-the-measure", title: "Nations measured success by wellbeing", story: "Wellbeing stood beside GDP as the measure of a nation's progress, as Bhutan showed the way.", questSlugs: ["societal-thriving"], sourceNote: SAMPLE_NOTE },
  { slug: "ubuntu-as-everyday-practice", title: "Ubuntu became everyday practice", story: "I am because we are: communities organised their care around belonging.", questSlugs: ["societal-thriving", "community-abundance"], sourceNote: WHITEPAPER_NOTE },
  { slug: "rivers-with-guardians", title: "Rivers were recognised as living beings", story: "Following the Whanganui River, more rivers gained legal personhood, with named guardians to speak for them.", questSlugs: ["nature-stewardship", "water-security"], sourceNote: WHITEPAPER_NOTE },
  { slug: "wildlife-corridors-reconnected", title: "Wildlife corridors joined the forests again", story: "Neighbouring landholders joined their land into corridors, and wildlife moved freely across whole regions.", questSlugs: ["nature-stewardship"], sourceNote: SAMPLE_NOTE },
  { slug: "back-within-the-boundaries", title: "Humanity came back within the planetary boundaries", story: "Each planetary boundary we had crossed was brought back into the safe zone, one at a time.", questSlugs: ["planetary-health"], sourceNote: WHITEPAPER_NOTE },
  { slug: "mediterranean-free-of-microplastics", title: "The Mediterranean was cleared of microplastics", story: "A Circle of coastal cities, companies and fishers removed microplastics from the Mediterranean.", questSlugs: ["planetary-health", "ocean-stewardship"], sourceNote: WHITEPAPER_NOTE },
  { slug: "community-owned-energy", title: "Every community owned its energy", story: "Villages and towns made and shared clean power that they owned together.", questSlugs: ["ubiquitous-energy", "community-abundance"], sourceNote: SAMPLE_NOTE },
  { slug: "clean-power-in-every-home", title: "Clean power reached every home", story: "Solar, wind and water power reached the last homes without electricity, starting with the host country of COP32.", questSlugs: ["ubiquitous-energy"], sourceNote: SAMPLE_NOTE },
] as const;

/**
 * Stars recognise contribution. In 2027 they are recognition only: not
 * transferable, no exchange, no claim, no financial return (whitepaper, Stage
 * 1). Amounts are placeholders for United Planet to set.
 */
export const UP_STAR_AWARDS = {
  passport: 3,
  signal: 1,
  team: 2,
  invitationAccepted: 5,
  upgradeNamed: 2,
} as const;

export type UpStarSource = "up_passport" | "up_signal" | "up_team" | "up_invitation" | "up_upgrade_named";

export const UP_STAR_SOURCE_LABELS: Record<UpStarSource, string> = {
  up_passport: "Made your passport",
  up_signal: "Signalled an Upgrade",
  up_team: "Joined an Upgrade team",
  up_invitation: "Brought someone in",
  up_upgrade_named: "Named an Upgrade",
};

/** Upgrade team sizes. A team needs enough people to meet, and few enough that everyone is heard. */
export const UP_TEAM_SIZE = { min: 3, target: 5, max: 7 } as const;

/** Lead time before a team's first meeting, so everyone sees the invitation first. */
export const UP_TEAM_MEETING_LEAD_HOURS = 48;

/** The Gaian Oath, as taken on Time Day. */
export const UP_GAIAN_OATH =
  "We are a United Planet. I am Gaian. On my honour, I commit to a thriving civilisation in harmony with all life.";

/** The ten ways we play: the culture of the UP Game. */
export const UP_TEN_WAYS: readonly string[] = [
  "Play to win for all",
  "Live the greatest story",
  "Make it a better Game",
  "Come as your timeless best self",
  "Surrender limiting beliefs",
  "Embody humble audacity",
  "Turn the magic all the way up",
  "Welcome your inner child",
  "Remember the ancient future",
  "Listen and share from love",
] as const;

/** United Planet's own public sites, for links out of the app. */
export const UP_LINKS = {
  game: "https://up.game",
  apply: "https://up.game/apply",
  futureQuests: "https://up.game/futurequests",
  nation: "https://unitedplan.et",
  gaia: "https://unitedplan.et/gaia-ai",
  donate: "https://unitedplan.et/donate",
  email: "hello@unitedplan.et",
} as const;

/**
 * Hours of the week, Monday 00:00 UTC = 0, Sunday 23:00 UTC = 167. A person's
 * availability and a team's meeting hour are stored in these units.
 */
export const HOURS_PER_WEEK = 168;

export function isValidHourOfWeek(n: unknown): n is number {
  return typeof n === "number" && Number.isInteger(n) && n >= 0 && n < HOURS_PER_WEEK;
}
