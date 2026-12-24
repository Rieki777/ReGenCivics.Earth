/**
 * A YouTube player the page talks to (lib/youtubePlayer.ts). Like PlayerFrame,
 * render it only after a press. When YouTube's script can't be had, the film
 * plays in a plain PlayerFrame, its start and end kept, and the page hears
 * nothing from it.
 */
import { useEffect, useRef, useState } from "react";
import { PlayerBox, PlayerFrame } from "@/components/PlayerFrame";
import { onYouTube, youtubePlayerUrl } from "@/lib/youtube";
import { playYouTubeIn, type YouTubePlayer } from "@/lib/youtubePlayer";

interface ScriptedPlayerProps {
  videoId: string;
  /** For the plain player. YouTube's script gives its frame the film's own title. */
  title: string;
  /** The film's still, shown until the player is there. */
  picture: string;
  /** Where the clip starts and ends, in seconds. */
  start?: number;
  end?: number | null;
  onPlayer?: (player: YouTubePlayer) => void;
  onEnded?: () => void;
  onNoScript?: () => void;
}

export function ScriptedPlayer(props: ScriptedPlayerProps) {
  const { videoId, title, picture, start, end } = props;
  const spot = useRef<HTMLDivElement>(null);
  const [noScript, setNoScript] = useState(false);
  // What to do when it speaks may change between renders; the player stays.
  const now = useRef(props);
  now.current = props;

  useEffect(
    () =>
      playYouTubeIn(spot.current!, {
        videoId,
        start,
        end,
        onPlayer: (player) => now.current.onPlayer?.(player),
        onEnded: () => now.current.onEnded?.(),
        onNoScript: () => {
          setNoScript(true);
          now.current.onNoScript?.();
        },
      }),
    [videoId, start, end],
  );

  if (noScript) {
    const clip = { ...(start == null ? {} : { start: String(start) }), ...(end == null ? {} : { end: String(end) }) };
    return <PlayerFrame src={youtubePlayerUrl(videoId, clip)} title={title} picture={picture} elsewhere={onYouTube(videoId, start)} />;
  }
  return (
    <PlayerBox picture={picture} elsewhere={onYouTube(videoId, start)}>
      <div ref={spot} className="h-full w-full" />
    </PlayerBox>
  );
}
