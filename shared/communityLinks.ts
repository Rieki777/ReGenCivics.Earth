/**
 * Canonical community gather links — one source for emails, /socials, unsubscribe,
 * and digests. Prefer these over hardcoding invites so a rotated WhatsApp (etc.)
 * invite is updated in one place.
 *
 * Preferred gather destinations: Hylo + Holos (primary). WhatsApp / Telegram /
 * Discord remain available; YouTube is media, not a gather place.
 */

export const WHATSAPP_COMMUNITY_URL =
  "https://chat.whatsapp.com/LZCKBKhHRxrJf7LYRGleim";

export const DISCORD_INVITE_URL = "https://discord.gg/8aTzTxH3Qe";

export const TELEGRAM_CHANNEL_URL = "https://t.me/SEEDS_Community";

/** Same channel as shared/sessionLinks SEEDS_YOUTUBE_URL. */
export const YOUTUBE_CHANNEL_URL =
  "https://www.youtube.com/@SEEDSRegenerativeEconomies";

/** Hylo SEEDS group — preferred gather destination. */
export const HYLO_SEEDS_URL = "https://www.hylo.com/groups/seeds/about";

/** Holos Regen Civics holon — preferred gather destination. */
export const HOLOS_REGEN_CIVICS_URL =
  "https://enterholos.com/holon?h=regen-civics-seeds";

/**
 * The places a machine-read file lists, preferred places first. No label is
 * typed: a file prints each address under its own host name.
 */
export const COMMUNITY_PLACES: readonly string[] = [
  HYLO_SEEDS_URL,
  HOLOS_REGEN_CIVICS_URL,
  DISCORD_INVITE_URL,
  TELEGRAM_CHANNEL_URL,
  YOUTUBE_CHANNEL_URL,
];
