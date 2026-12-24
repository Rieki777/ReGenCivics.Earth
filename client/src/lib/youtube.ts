/**
 * Where YouTube's pictures and players come from.
 *
 * Players come from youtube-nocookie.com, YouTube's address for embeds that
 * set no cookies. Even so, loading one tells YouTube who is on the page, so a
 * player only appears once somebody has pressed play (FilmButton.tsx).
 */
export const YOUTUBE_PLAYERS = "https://www.youtube-nocookie.com";

/** A film's still picture. Its host sets no cookies. */
export function youtubeStill(videoId: string, size: "hqdefault" | "sddefault" | "maxresdefault" = "hqdefault"): string {
  return `https://i.ytimg.com/vi/${videoId}/${size}.jpg`;
}

/** The address of a player that starts as soon as it is there. */
export function youtubePlayerUrl(videoId: string, extra: Record<string, string> = {}): string {
  return `${YOUTUBE_PLAYERS}/embed/${videoId}?${new URLSearchParams({ autoplay: "1", rel: "0", playsinline: "1", ...extra })}`;
}

/** The film's own page there, for somebody whose browser won't show the player (PlayerFrame's `elsewhere`). */
export function onYouTube(videoId: string, start?: number): { name: string; href: string } {
  return { name: "YouTube", href: `https://www.youtube.com/watch?v=${videoId}${start ? `&t=${start}s` : ""}` };
}
