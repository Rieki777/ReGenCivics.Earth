/**
 * Where YouTube's pictures and players come from.
 *
 * Players come from youtube-nocookie.com, YouTube's address for embeds that
 * set no cookies. Even so, loading one tells YouTube who is on the page, so a
 * player only appears once somebody has pressed play (FilmButton.tsx).
 */
import { sizesFor, type Drawn } from "@shared/pictureAddress";

export const YOUTUBE_PLAYERS = "https://www.youtube-nocookie.com";

/** A film's still picture. Its host sets no cookies. */
export function youtubeStill(videoId: string, size: "hqdefault" | "sddefault" | "maxresdefault" = "hqdefault"): string {
  return `https://i.ytimg.com/vi/${videoId}/${size}.jpg`;
}

/**
 * The largest still weighs 235 KB, and a phone shows it 350 pixels wide. YouTube
 * keeps smaller ones beside it, by name. The middle one has a black bar above
 * and below, which a wide box with object-cover cuts off.
 */
export function stillSizes(address: string, drawn: Drawn): { srcSet?: string; sizes?: string } {
  const film = /^https:\/\/i\.ytimg\.com\/vi\/([\w-]{11})\/maxresdefault\.jpg$/.exec(address);
  if (!film) return {};
  const at = (name: string, w: number) => `https://i.ytimg.com/vi/${film[1]}/${name}.jpg ${w}w`;
  return { srcSet: [at("mqdefault", 320), at("sddefault", 640), at("maxresdefault", 1280)].join(", "), sizes: sizesFor(drawn) };
}

/** The address of a player that starts as soon as it is there. */
export function youtubePlayerUrl(videoId: string, extra: Record<string, string> = {}): string {
  return `${YOUTUBE_PLAYERS}/embed/${videoId}?${new URLSearchParams({ autoplay: "1", rel: "0", playsinline: "1", ...extra })}`;
}

/** The film's own page there, for somebody whose browser won't show the player (PlayerFrame's `elsewhere`). */
export function onYouTube(videoId: string, start?: number): { name: string; href: string } {
  return { name: "YouTube", href: `https://www.youtube.com/watch?v=${videoId}${start ? `&t=${start}s` : ""}` };
}
