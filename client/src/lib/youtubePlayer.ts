/**
 * YouTube players this site talks to (components/ScriptedPlayer.tsx): the one
 * with the guide beside it, which needs to know where the film is, and the one
 * on the week boards, which plays a clip and marks it watched. Everything else
 * is a plain PlayerFrame.
 *
 * Talking to a player takes YouTube's script. It exists only on
 * www.youtube.com, which sets cookies, so it is fetched after somebody pressed
 * play and never before. The player itself comes from youtube-nocookie.com.
 */
import { YOUTUBE_PLAYERS } from "@/lib/youtube";

const SCRIPT = "https://www.youtube.com/iframe_api";
/** Long enough for a slow phone; after it, the film plays without the script. */
const SCRIPT_WAIT_MS = 10_000;
/** What a player reports when the film, or the clip of it that was asked for, is over. */
const ENDED = 0;

export type YouTubePlayer = {
  getCurrentTime: () => number;
  destroy: () => void;
};

type YouTubeApi = {
  Player: new (
    el: HTMLElement,
    opts: {
      host: string;
      videoId: string;
      playerVars: Record<string, string | number>;
      events: { onStateChange: (event: { data: number }) => void };
    },
  ) => YouTubePlayer;
};

let script: Promise<YouTubeApi> | null = null;

function loadScript(): Promise<YouTubeApi> {
  const win = window as unknown as { YT?: YouTubeApi; onYouTubeIframeAPIReady?: () => void; __NONCE__?: string };
  // It may have arrived after an earlier press gave up on it, and it says it is ready only once.
  if (win.YT?.Player) return Promise.resolve(win.YT);
  script ??= new Promise((resolve, reject) => {
    // It comes in two parts. With the first still here from a try that failed, it never asks for the second.
    win.YT = undefined;
    const tag = document.createElement("script");
    const giveUp = () => {
      script = null; // the next press tries again
      reject(new Error("YouTube's player script did not load"));
    };
    const timer = window.setTimeout(giveUp, SCRIPT_WAIT_MS);
    win.onYouTubeIframeAPIReady = () => {
      window.clearTimeout(timer);
      resolve(win.YT!);
    };
    tag.src = SCRIPT;
    if (win.__NONCE__) tag.setAttribute("nonce", win.__NONCE__);
    tag.onerror = () => {
      window.clearTimeout(timer);
      giveUp();
    };
    document.head.appendChild(tag);
  });
  return script;
}

/** Puts a player into `el` and starts it. Returns the way to take it down. */
export function playYouTubeIn(
  el: HTMLElement,
  opts: {
    videoId: string;
    /** Where the clip starts and ends, in seconds. */
    start?: number;
    end?: number | null;
    onPlayer: (player: YouTubePlayer) => void;
    onEnded: () => void;
    /** YouTube's script is blocked or down: show a plain PlayerFrame, so the film still plays. */
    onNoScript: () => void;
  },
): () => void {
  let gone = false;
  let player: YouTubePlayer | null = null;
  loadScript().then(
    (api) => {
      if (gone) return;
      // The script swaps what it is given for a frame, so it gets a box React knows nothing about.
      const spot = document.createElement("div");
      spot.className = "h-full w-full";
      el.append(spot);
      player = new api.Player(spot, {
        host: YOUTUBE_PLAYERS,
        videoId: opts.videoId,
        playerVars: {
          autoplay: 1,
          rel: 0,
          modestbranding: 1,
          playsinline: 1,
          origin: window.location.origin,
          ...(opts.start == null ? {} : { start: opts.start }),
          ...(opts.end == null ? {} : { end: opts.end }),
        },
        events: {
          onStateChange: (event) => {
            if (event.data === ENDED) opts.onEnded();
          },
        },
      });
      opts.onPlayer(player);
    },
    () => {
      if (!gone) opts.onNoScript();
    },
  );
  return () => {
    gone = true;
    try {
      player?.destroy();
    } catch {
      /* its frame is already gone */
    }
  };
}
