/**
 * The terms /glossary brings along, each with its built-in definition.
 *
 * The page (client/src/pages/Glossary.tsx) and the words and structured data
 * the server serves for it (server/_core/crawler-content.ts) both read this
 * list, so a definition changed here changes in both. Terms the community has
 * approved come from the database and are added by the page alone, where one
 * takes the place of a built-in term with the same name.
 *
 * Only the glossary page loads this file in the browser. The crowdpooling
 * definition is typed here for that reason: shared/crowdpoolCopy.ts, which
 * holds the wording, is many times the size of this list.
 * server/served-words.test.ts holds the two to the same text.
 */
import { COOP } from "./fund";

export interface GlossaryEntry {
  term: string;
  definition: string;
  category: string;
  relatedLink?: string;
  relatedLabel?: string;
}

export const GLOSSARY_TERMS: readonly GlossaryEntry[] = [
  // Core Concepts
  {
    term: "ReGenerative Renaissance",
    definition: "A global movement to shift from extractive economic systems to ones that restore and regenerate ecological, social, and financial capital. ReGen Civics positions itself as a catalyst for this transition.",
    category: "Core Concepts",
    relatedLink: "/",
    relatedLabel: "Learn more",
  },
  {
    term: "Infinite Game",
    definition: "A concept from James P. Carse's philosophy. Unlike finite games (played to win), infinite games are played to continue playing. ReGen Civics is designed as an infinite game where the goal is perpetual regeneration.",
    category: "Core Concepts",
    relatedLink: "/game",
    relatedLabel: "Game Overview",
  },
  {
    term: "Ecosystemic Development",
    definition: "An approach to development that mimics natural ecosystems, creating interconnected, self-sustaining systems rather than isolated projects. It integrates ecological, social, and economic dimensions.",
    category: "Core Concepts",
  },
  {
    term: "9 Forms of Capital",
    definition: "A framework recognizing nine types of wealth beyond money: Financial, Material, Living (ecological), Social, Intellectual, Experiential, Spiritual, Cultural, and Health capital. The first eight come from Ethan Roland and Gregory Landua's 8 Forms of Capital. ReGen Civics added the ninth, Health, covering body vitality, wellness, movement, rest, and care.",
    category: "Core Concepts",
    relatedLink: "/learn/nine-forms-of-capital",
    relatedLabel: "Why we added a ninth",
  },
  {
    term: "Health Capital",
    definition: "The physical and emotional vitality a person holds, and the work that builds it in others: movement, rest, bodywork, nutrition, recovery, and care. The ninth form of capital, added by ReGen Civics because the standard eight have no place for it.",
    category: "Core Concepts",
    relatedLink: "/learn/nine-forms-of-capital",
    relatedLabel: "The nine forms of capital",
  },
  {
    term: "HEIST Framework",
    definition: "Holistic Ecosystemic Impact and Sustainability Tracking. A proprietary framework used by ReGen Civics to measure, audit, and verify the regenerative impact of land projects across multiple dimensions.",
    category: "Core Concepts",
  },

  // The Cooperative (2026-09-27: the fund and investment terms are retired;
  // every sentence about the cooperative comes from COOP in shared/fund.ts)
  {
    term: "Crowd-Pooling",
    definition: "Crowdpooling coordinates and accounts for what people bring to land projects: time, things, skills, land and money. Money goes through outside partners each project holds, never through ReGen Civics. The campaigns shown today are examples; real campaigns open when Season 2 starts crowdpooling.",
    category: "Program & Community",
    relatedLink: "/crowd-pooling",
    relatedLabel: "Crowd Pooling Tool",
  },
  {
    term: COOP.name,
    definition: COOP.statement,
    category: "The Cooperative",
    relatedLink: "/fund",
    relatedLabel: "How it is being designed",
  },
  {
    term: "One Member, One Vote",
    definition: "A cooperative principle: every member has one vote, whatever they bring. The ReGen Network Cooperative is being designed to govern itself this way.",
    category: "The Cooperative",
    relatedLink: "/fund",
    relatedLabel: "The cooperative",
  },
  {
    term: "Community Land Trust",
    definition: "A way of holding land for the long term: the trust holds the land and leases it long term to the people and projects who live and work on it. It is the leading land design for the ReGen Network Cooperative, and counsel will confirm the structure.",
    category: "The Cooperative",
    relatedLink: "/learn/intentional-community-structures",
    relatedLabel: "Community structures",
  },
  {
    term: "Capital Account",
    definition: "The record a cooperative keeps of what each member contributes. The ReGen Network Cooperative is being designed to recognize contributions across all nine forms of capital, from money to time, skills, tools and relationships.",
    category: "The Cooperative",
    relatedLink: "/learn/nine-forms-of-capital",
    relatedLabel: "The nine forms of capital",
  },

  // Governance & Technology
  {
    term: "Hypha DAO",
    definition: "A Decentralized Autonomous Organization platform that ReGen Civics uses for governance, proposals, and community decision-making. Built on the Base blockchain (Coinbase L2).",
    category: "Governance & Technology",
    relatedLink: "/governance",
    relatedLabel: "Governance",
  },
  {
    term: "DAO (Decentralized Autonomous Organization)",
    definition: "An organization governed by smart contracts and community voting rather than centralized leadership. Decisions are made transparently through proposals and token-weighted voting.",
    category: "Governance & Technology",
    relatedLink: "/governance",
    relatedLabel: "Governance",
  },
  {
    term: "Base Blockchain",
    definition: "A Layer 2 blockchain built by Coinbase, offering low transaction costs and high speed. ReGen Civics chose Base for its accessibility, security, and alignment with mainstream adoption.",
    category: "Governance & Technology",
  },
  // $Regen Token, $RCivics Token, and RGVoice Token entries removed: the prior
  // glossary copy described both as generic "utility tokens" which
  // didn't reflect the Fund/Game split documented in
  // CONTEXT_THE_TWO_GAMES.md. Token model lives on /tokenomics and
  // /bionomics where the full picture is canonical.

  // Program & Community
  {
    term: "Season",
    definition: "Our year turns through four seasons named for what they are for: the Design Season (the 13-week incubator, where land projects design their games), the Resource Season (crowdpooling), the Build Season (on the land), and the Rest Season (harvest and rest). They loosely follow winter, spring, summer, and fall. A numbered Season, like Season 2, is one cohort's full turn of the wheel.",
    category: "Program & Community",
    relatedLink: "/seasons",
    relatedLabel: "Seasons",
  },
  {
    term: "Quest",
    definition: "A specific task or mission within the ReGen Civics game that players can complete to earn tokens and contribute to regenerative outcomes. Quests range from educational to hands-on ecological work.",
    category: "Program & Community",
    relatedLink: "/quest",
    relatedLabel: "Start Questing",
  },
  {
    term: "Player",
    definition: "An active participant in the ReGen Civics infinite game. Players complete quests, earn tokens, contribute to governance, and support land projects through various forms of capital.",
    category: "Program & Community",
    relatedLink: "/play",
    relatedLabel: "Become a Player",
  },
  {
    term: "Alliance Partner",
    definition: "An organization that joins the ReGen Civics network to provide services, expertise, or resources to regenerative land projects. Partners include NGOs, consultancies, and service providers.",
    category: "Program & Community",
    relatedLink: "/ally",
    relatedLabel: "Alliance",
  },
  {
    term: "The Gathering Grove",
    definition: "The community forum within ReGen Civics where players, land projects, supporters, and alliance partners connect, discuss, and collaborate.",
    category: "Program & Community",
    relatedLink: "/community",
    relatedLabel: "Community Forum",
  },
  {
    term: "Seed of Life",
    definition: "A sacred geometry symbol used as the visual identity of ReGen Civics. Represents the interconnected, fractal nature of regenerative systems and the potential for growth from a single seed.",
    category: "Program & Community",
  },

  // Land & Ecology
  {
    term: "Ecovillage",
    definition: "An intentional community designed to be socially, economically, and ecologically sustainable. Many of the land projects in ReGen Civics seasons are ecovillages.",
    category: "Land & Ecology",
    relatedLink: "/land",
    relatedLabel: "Land Projects",
  },
  {
    term: "Regenerative Agriculture",
    definition: "Farming practices that restore soil health, increase biodiversity, improve water cycles, and sequester carbon. Goes beyond sustainability to actively improve the land.",
    category: "Land & Ecology",
  },
  {
    term: "Restoration Ecology",
    definition: "The scientific study and practice of restoring degraded, damaged, or destroyed ecosystems. A key component of many ReGen Civics land projects.",
    category: "Land & Ecology",
  },
  {
    term: "Bioregion",
    definition: "A geographic area defined by natural boundaries (watersheds, ecosystems) rather than political borders. ReGen Civics organizes projects by bioregion to support place-based regeneration.",
    category: "Land & Ecology",
  },

  // Historical
  {
    term: "SEEDS",
    definition: "The predecessor movement to ReGen Civics, focused on building a regenerative economy. Many of the frameworks, community members, and principles of ReGen Civics evolved from the SEEDS ecosystem.",
    category: "Historical",
    relatedLink: "/blog/remembering-our-roots",
    relatedLabel: "Our History",
  },
];
