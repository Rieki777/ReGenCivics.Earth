/**
 * The seven paths on /connect: the title and the sentence on each card, and
 * for the treasury the line above its title, which says what a visitor signs.
 *
 * The page (client/src/pages/Connect.tsx) draws its cards from this list, and
 * the words served for it (server/_core/crawler-content.ts) print the same
 * cards in the same order. A card changed here changes in both.
 */
import { COOP } from "./fund";

export const CONNECT_CARDS = {
  land_partner: {
    title: "Land Partner",
    description: "I (co)steward/own land and would like to explore joining the Alliance",
  },
  create_with_regens: {
    title: "Create with ReGens",
    description: "I want to co-create with one/some of the Alliance Organizations",
  },
  alliance: {
    title: "Alliance Partner",
    description: "I represent an organization and I want to explore joining the Alliance!",
  },
  // The id stays "finance" (database enum); the path leads to the letter of
  // intent (2026-09-27, FUNDING_ENGINE_PLAN v1.2).
  finance: {
    title: "The Cooperative Treasury",
    subtitle: "Sign a letter of intent",
    description: `I, or an organization I represent, want to pool resources with land projects through the ${COOP.name}`,
  },
  live: {
    title: "Live",
    description: "I want to co-create with one/some of the ReGen Land Projects",
  },
  role: {
    title: "Role in ReGen Civics",
    description: "Apply for a role in ReGen Civics directly",
  },
  something_else: {
    title: "Something Else?",
    description: "I have a unique way I would like to contribute",
  },
} as const;
