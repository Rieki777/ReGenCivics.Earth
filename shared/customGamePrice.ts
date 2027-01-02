/**
 * What a custom game costs and how it is paid, in one place.
 *
 * It is the price of a service: our team designs and builds a game for a land
 * project, and the project pays for the work in three parts. Nobody is asked
 * to invest.
 *
 * Read by /custom-games (the page, its description and its structured data),
 * /custom-games/apply, the waitlist form, the offer on /village-os
 * (villageOsOffer.ts, and through it llms.txt), the intake guide's words
 * (companions.ts, server/lib/ship-personas.ts) and the words the server serves
 * to a reader without JavaScript (server/_core/crawler-content.ts).
 * client/src/pages/CustomGames.price.test.tsx fails when one of them types the
 * price.
 */

const USD = 20_000;

/** The price as every page writes it: "$20,000". */
export const CUSTOM_GAME_PRICE = `$${USD.toLocaleString("en-US")}`;

/** The same number as structured data writes it: "20000". */
export const CUSTOM_GAME_PRICE_NUMBER = String(USD);

/** What the price buys, as the pricing card on /custom-games says it. */
export const CUSTOM_GAME_PRICE_BUYS = "Your complete game, fully owned, self-hosted, delivered in 3 to 6 months.";

/** The three payments, as the pricing card on /custom-games shows them. */
export const CUSTOM_GAME_PAYMENTS = [
  { pct: "50%", label: "at kickoff" },
  { pct: "25%", label: "at first draft" },
  { pct: "25%", label: "at handoff" },
] as const;

/** The three payments in one line: "50% at kickoff, 25% at first draft, 25% at handoff". */
export const CUSTOM_GAME_PAYMENTS_LINE = CUSTOM_GAME_PAYMENTS.map((p) => `${p.pct} ${p.label}`).join(", ");

/** The same three payments in words, as /custom-games/apply says them. */
export const CUSTOM_GAME_PAYMENTS_IN_WORDS =
  "half at kickoff, a quarter at first playable draft, a quarter at handoff";
