/**
 * YouTube players this site talks to: the one with the guide beside it, which
 * needs to know where the film is, and the one on the week boards, which plays
 * a clip and marks it watched. Everything else is a plain PlayerFrame.
 *
 * Talking to a player takes YouTube's script. It exists only on
 * www.youtube.com, which sets cookies, so it is fetched after somebody pressed
 * play and never before. The player itself comes from youtube-nocookie.com.
 */
import { focusFrame } from "@/lib/focusFrame";
import { YOUTUBE_PLAYERS } from "@/lib/youtube";

const SCRIPT = "https://www.youtube.com/iframe_api";
/** Long enough for a slow phone; after it, the film plays without the script. */
const SCRIPT_WAIT_MS = 10_000;
/** What a player reports when the film, or the clip of it that was asked for, is over. */
const ENDED = 0;

export type YouTubePlayer = {
  getCurrentTime: () => number;
  getIframe: () => HTMLIFrameElement;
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
  script ??= new Promise((resolve, reject) => {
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

/**
 * Puts a player where `el` is and starts it. Keyboard focus waits on the box
 * around it and moves on to the player, unless the person has gone elsewhere
 * meanwhile. Returns the way to take the player down.
 */
export function playYouTubeIn(
  el: HTMLElement,
  opts: {
    videoId: string;
    /** Where the clip starts and ends, in seconds. */
    start?: number;
    end?: number | null;
    onPlayer?: (player: YouTubePlayer) => void;
    onEnded?: () => void;
    /** YouTube's script is blocked or down: show a plain PlayerFrame, so the film still plays. */
    onNoScript: () => void;
  },
): () => void {
  let gone = false;
  let player: YouTubePlayer | null = null;
  const box = el.parentElement;
  if (box) {
    box.tabIndex = -1;
    box.focus({ preventScroll: true });
  }
  loadScript().then(
    (api) => {
      if (gone || !el.isConnected) return;
      player = new api.Player(el, {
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
            if (event.data === ENDED) opts.onEnded?.();
          },
        },
      });
      if (document.activeElement === box || document.activeElement === document.body) focusFrame(player.getIframe());
      opts.onPlayer?.(player);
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
