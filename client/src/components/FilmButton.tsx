/**
 * What a film looks like until somebody presses it: a real button, filling its
 * box, over a still picture. Nothing of the film's own is on the page yet, so
 * the company that hosts it has not been asked for anything.
 *
 * Players used to load with the page, one to three megabytes each, and /land
 * and /play kept a hidden one only to print the film's length.
 */
import { useState, type ReactNode } from "react";
import { Play } from "lucide-react";
import { originalOfPicture } from "@shared/pictureAddress";
import { cdnImg } from "@/lib/utils";

export const OFFLINE = "You're offline. This film needs a connection.";

/** One of our own pictures at the sizes a film is shown at. A phone took the one for a large screen, up to 280 KB. */
function sizesOf(picture: string): { srcSet?: string; sizes?: string } {
  const original = originalOfPicture(picture);
  if (!original) return {};
  return { srcSet: [480, 800, 1200, 1600].map((w) => `${cdnImg(original, w)} ${w}w`).join(", "), sizes: "(max-width: 800px) 100vw, 800px" };
}

/**
 * A press on a film. Offline, the player would only be the browser's own error
 * page, so the first press keeps the still and says why. A second one tries
 * anyway, since a browser can be wrong about being offline.
 */
export function useFilmPress(onPress: () => void) {
  const [offline, setOffline] = useState(false);
  return { offline, press: () => (navigator.onLine || offline ? onPress() : setOffline(true)) };
}

export function FilmButton({
  name,
  picture,
  pictureAlt = "",
  onPress,
  children,
}: {
  /** Which film, and what a press does: "Play video: How to play, 1 minute 42 seconds". */
  name: string;
  /** Its still picture. Without one the button is plain dark green. */
  picture?: string | null;
  pictureAlt?: string;
  onPress: () => void;
  /** Words under the play mark, or in a corner. */
  children?: ReactNode;
}) {
  const { offline, press } = useFilmPress(onPress);
  const [missing, setMissing] = useState<string | null>(null);
  const still = picture && picture !== missing ? picture : null;
  return (
    <>
      <button type="button" onClick={press} aria-label={name} className="group relative block h-full w-full cursor-pointer bg-[#1a472a]">
        {still && (
          <img
            src={still}
            {...sizesOf(still)}
            alt={pictureAlt}
            width="1280"
            height="720"
            className="h-full w-full object-cover"
            loading="lazy"
            decoding="async"
            // Blocked or offline: plain green instead of a broken picture.
            onError={() => setMissing(still)}
          />
        )}
        {/* The site's focus ring is drawn outside a control, where the film's
            rounded box cuts it off, so this one is drawn inside the picture.
            An outline, because Windows' contrast themes drop shadows. */}
        <span
          className={`absolute inset-0 transition-colors group-focus-visible:shadow-[inset_0_0_0_6px_#0a3d1f] group-focus-visible:outline-4 group-focus-visible:-outline-offset-4 group-focus-visible:outline-[#7dd87d] ${
            still ? "bg-black/20 group-hover:bg-black/30" : "group-hover:bg-black/20"
          }`}
        />
        <span
          // tap-audit-ok: inside the button itself; a tap here plays the film
          className="absolute inset-0 flex flex-col items-center justify-center"
        >
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-[#7dd87d] text-[#1a472a] shadow-lg transition-transform group-hover:scale-110 md:h-20 md:w-20">
            <Play className="ml-1 h-8 w-8 md:h-10 md:w-10" fill="currentColor" aria-hidden="true" />
          </span>
          {offline ? <span className="mt-3 rounded-full bg-[#0d2818]/85 px-3 py-0.5 text-center text-sm font-semibold text-white">{OFFLINE}</span> : children}
        </span>
      </button>
      {/* The button's name hides the words inside it from a screen reader. */}
      <span role="status" className="sr-only">
        {offline ? OFFLINE : ""}
      </span>
    </>
  );
}
