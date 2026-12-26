/**
 * Names and homes a machine-read file prints, for the things no other module
 * names: a first, small part of the identity table in
 * docs/planning/LLM_DISCOVERABILITY_PLAN.md (section 4.2).
 *
 * One entry per thing. A sentence that another module owns stays in that
 * module: the three bodies are told apart in COOP.entities (shared/fund.ts),
 * and this file never restates it. United Planet's site has its own name and
 * address in its own modules (shared/upMeta.ts, shared/upRoutes.ts).
 *
 * Data only, so both halves of the app can read it.
 */
import { SITE_ORIGIN } from "./siteContext";

/** ReGen Civics, by the name its pages use, at its home address. */
export const ORG = { name: "ReGen Civics", home: SITE_ORIGIN } as const;

/**
 * The church, by the words COOP.entities opens with.
 * shared/machinePages.test.ts holds the two together.
 */
export const CHURCH_LABEL = "Church of the Regenerative Earth (CORE)";

/** Rye's own site. A file lists it under its host name. */
export const FOUNDER = { site: "https://multiplayer.earth" } as const;
