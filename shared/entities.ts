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
import { DISCORD_INVITE_URL, TELEGRAM_CHANNEL_URL, YOUTUBE_CHANNEL_URL } from "./communityLinks";
import { SITE_ORIGIN } from "./siteContext";

/** ReGen Civics, by the name its pages use, at its home address. */
export const ORG = { name: "ReGen Civics", home: SITE_ORIGIN } as const;

/**
 * The two names the organisation's entry in structured data gives
 * (client/index.html). Which one is the public name is the lead's to say
 * (section 11 of the plan, item 1), and one edit here and there follows it.
 */
export const ORG_MARKUP_NAMES = { name: "ReGen Civics Alliance", alternateName: ORG.name } as const;

/**
 * The address (@id) structured data gives ReGen Civics, and the one it gives
 * this website. Every page's code describes each of them once under its
 * address (client/index.html, held to this file by
 * server/structured-data.test.ts), and an entry that points at either one, here
 * or on another site, uses the same address.
 */
export const ORG_ID = `${SITE_ORIGIN}/#organization`;
export const WEBSITE_ID = `${SITE_ORIGIN}/#website`;

/** What an entry writes where it names its publisher, provider or organizer, or the site it is part of. */
export const ORG_REF = { "@id": ORG_ID } as const;
export const WEBSITE_REF = { "@id": WEBSITE_ID } as const;

/** The accounts structured data gives for ReGen Civics. shared/communityLinks.ts says which addresses hold. */
export const ORG_ACCOUNTS: readonly string[] = [YOUTUBE_CHANNEL_URL, DISCORD_INVITE_URL, TELEGRAM_CHANNEL_URL];

/**
 * The church, by the words COOP.entities opens with.
 * shared/machinePages.test.ts holds the two together.
 */
export const CHURCH_LABEL = "Church of the Regenerative Earth (CORE)";

/** Rye's own site. A file lists it under its host name. */
export const FOUNDER = { site: "https://multiplayer.earth" } as const;
