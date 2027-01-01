/**
 * The songs the hub plays, and the address each one has under /hymn-book/. The
 * player and the Hymn Book read this list, and so does the server when it
 * decides whether a song's address names a song (server/lib/recordExists.ts).
 */
export interface Song {
  title: string
  src: string
  page: string
  slug: string
  /** Optional artist/contributor credit shown in the track list. */
  artist?: string
}

// Order is intentional: opening with the most upbeat/affirming track
// (Better & Better) and ending on Cult to Culture as the closing arc.
// Updated 2026-04-27 per Rye's intended sequence.
export const PLAYLIST: Song[] = [
  { title: "Better & Better & Better", src: "/audio/better-and-better-and-better-hymns-of-the-regeneration.mp3", page: "/team", slug: "better-and-better", artist: "Hymns of the ReGeneration" },
  { title: "We are the Land", src: "/audio/we-are-the-land.mp3", page: "/community", slug: "we-are-the-land", artist: "Hymns of the ReGeneration" },
  { title: "Children of the Earth Tribe", src: "/audio/children-of-the-earth-tribe-hymns-of-the-regeneration.mp3", page: "/local-food", slug: "children-of-the-earth-tribe", artist: "Hymns of the ReGeneration" },
  { title: "Wasteland into Wonderland", src: "/audio/wasteland-into-wonderland.mp3", page: "/land", slug: "wasteland-into-wonderland", artist: "Hymns of the ReGeneration" },
  { title: "Addiction 2 Addition", src: "/audio/addiction-2-addition-hymns-of-the-regeneration.mp3", page: "/game", slug: "addiction-2-addition", artist: "Hymns of the ReGeneration" },
  { title: "ReGen Transition Team", src: "/audio/regen-transition-team.mp3", page: "/play", slug: "regen-transition-team", artist: "Hymns of the ReGeneration" },
  { title: "Cult to Culture", src: "/audio/cult-to-culture-hymns-of-the-regeneration.mp3", page: "/governance", slug: "cult-to-culture", artist: "Hymns of the ReGeneration" },
]

export function indexFromSlug(slug: string): number {
  return PLAYLIST.findIndex((s) => s.slug === slug)
}

export function songFromSlug(slug: string): Song | null {
  const i = indexFromSlug(slug)
  return i === -1 ? null : PLAYLIST[i]
}
