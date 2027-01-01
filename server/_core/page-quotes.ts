/**
 * Sentences copied word for word from the site's pages, for the words the
 * server serves in their place to a reader without JavaScript
 * (crawler-content.ts).
 *
 * The page is the source. Each sentence names the file under client/src that
 * shows it, and server/served-words.test.ts reads that file and fails when
 * the sentence is no longer there. So an edit to a page that leaves the
 * served words behind does not pass: change the sentence here with it.
 *
 * A sentence that lives in a module both sides can import is not copied here.
 * Those are imported where they are used: shared/fund.ts, shared/bountyCopy.ts,
 * shared/glossaryTerms.ts, shared/connectPaths.ts, shared/evolutionWords.ts,
 * shared/customGamePrice.ts and the page copy in client/src/data/pageCopy.ts.
 */

/** One sentence, or a few that stand together, and the file under client/src that shows them. */
export type PageQuote = { file: string; text: string };

const from = (file: string, text: string): PageQuote => ({ file, text });

const APPLY = "components/apply/ApplySignedOut.tsx";
const TOOLS = "pages/ToolsLibrary.tsx";
const HEAL = "pages/HealTheLand.tsx";
const LAND = "pages/Land.tsx";
const TOKENOMICS = "pages/Tokenomics.tsx";
const BIONOMICS = "pages/Bionomics.tsx";
const GOVERNANCE = "pages/Governance.tsx";
const CUSTOM_GAMES = "pages/CustomGames.tsx";

/** By the address whose served words carry them. A page may quote another page. */
export const PAGE_WORDS = {
  "/": {
    kinds: from(APPLY, "ecovillages, food forests, intentional communities and regenerative farms."),
    /** After the cohort's size, which both sides read from shared/applicationWindow.ts. */
    season: from(APPLY, "land projects spends thirteen weeks designing how each one is governed, owned and funded."),
  },
  "/game": {
    anyOrder: from("pages/Game.tsx", "Do quests in any order that calls to you"),
  },
  "/governance": {
    heading: from(GOVERNANCE, "How We Govern Regenerative Systems"),
    whereVotesHappen: from(GOVERNANCE, "Internal signaling happens here. Formal governance and binding votes happen on Hypha, where vote weight comes from RGVoice held."),
    proposals: from(GOVERNANCE, "Any Co-Creator can submit a proposal. The community signals support. Proposals that reach threshold move to Hypha for formal governance."),
  },
  "/assembly": {
    whoDecides: from(
      "pages/Assembly.tsx",
      "Anyone can read along. Members from Co-Creator up raise proposals, and members signal where they stand and help decide what advances to an on-chain vote.",
    ),
    grows: from("components/assembly/EvolutionEngine.tsx", "The Game grows by the hands of the people playing it."),
    automation: from(
      "components/assembly/EvolutionEngine.tsx",
      "When a proposal passes, our own automation can take it from there: build it, ship it, and let the Game evolve on its own.",
    ),
    personChecks: from(
      "components/assembly/EvolutionEngine.tsx",
      "Right now a person still checks each step while we get the system trustworthy. As that trust builds, the community votes to give the machine more room.",
    ),
  },
  "/tokenomics": {
    regenEarned: from(TOKENOMICS, "Earned through quests, gratitude from other players and seasonal harvests"),
    recorded: from(TOKENOMICS, "The Game credits $ReGen and RGVoice to your account. Each credit is logged with its source: a quest, a gratitude cycle, a harvest or a proposal."),
    onHypha: from(TOKENOMICS, "Once your balance reaches the claim threshold, you can move tokens on-chain to Hypha, where binding votes happen. The move goes one way."),
  },
  "/bionomics": {
    fourReturns: from(BIONOMICS, "The BioFi framework organizes regenerative success around four kinds of return: Inspiration, Ecological, Social, and Economic. Bionomics is built around all four."),
    vouchersAhead: from(
      BIONOMICS,
      "Bioregional vouchers, bioservices banks, advance market commitments for regenerative produce, and obligation clearing for food co-ops are all on the experiment list. We will ship them as the Game grows and the food network is ready for them.",
    ),
  },
  "/land": {
    design: from(LAND, "We help you design the economic, financial, and governance Game your land project needs to thrive."),
    gather: from(LAND, "Then you gather all nine forms of capital through crowdpooling with your season cohort."),
    kinds: from(APPLY, "ecovillages, food forests, intentional communities and regenerative farms"),
  },
  "/team": {
    noFaces: from("pages/Team.tsx", "Many people have helped build this infrastructure. No single face is more important than another, so we list none."),
  },
  "/tools": {
    intro: from(TOOLS, "A curated collection of tools that regenerative land projects and communities actually use."),
    account: from("pages/ToolSubmit.tsx", "You need an account to add tools to the library."),
  },
  "/heal-the-land": {
    food: from(HEAL, "Regeneratively grown food offered free or heavily discounted to anyone in our bioregion who needs it."),
    gardening: from(HEAL, "Regular community days on land project sites."),
    residency: from(HEAL, "For those called to go deeper. Extended time living alongside a land project being restored."),
    beliefs: from(
      HEAL,
      "Our beliefs are simple: we are the land, we are one, and life is meant to be better and better and better. Our land projects are our places of worship. Our quests are our spiritual formation. Healing the land and healing ourselves are the same act.",
    ),
    sponsors: from(LAND, "Host the program on your land. We build a custom civic coordination game for your local food system at no cost."),
  },
  "/ally": {
    pipeline: from("pages/Ally.tsx", "You gain access to a pipeline of regenerative land projects that need exactly what you offer."),
    collaborate: from(
      "pages/Ally.tsx",
      "Begin working with land projects, contributing your expertise, and collaborating with other alliance partners. 3 days a season minimum time demand.",
    ),
  },
  "/marketplace": {
    share: from("pages/Marketplace.tsx", "Share what you can offer the community and what you could use help with. This is how regenerators find each other."),
  },
  "/custom-games": {
    openSource: from(CUSTOM_GAMES, "Village OS is free and open source."),
    hosting: from(CUSTOM_GAMES, "Accepted Season 2 projects can also ask us to host their village."),
  },
} as const satisfies Record<string, Record<string, PageQuote>>;
