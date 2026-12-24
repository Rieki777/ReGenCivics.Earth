/**
 * What a film looks like until somebody presses it: a real button, filling its
 * box, over a still picture. Nothing of the film's own is on the page yet, so
 * the company that hosts it has not been asked for anything.
 *
 * Players used to load with the page, and /land and /play kept a hidden one
 * only to print the film's length. Each told YouTube the visitor's address and
 * let it set five cookies, whatever the cookie banner was answered (measured
 * on 24 Dec 2026).
 */
import type { ReactNode } from "react";
import { Play } from "lucide-react";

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
  return (
    <button type="button" onClick={onPress} aria-label={name} className="group relative block h-full w-full cursor-pointer bg-[#1a472a]">
      {picture && (
        <img src={picture} alt={pictureAlt} width="1280" height="720" className="h-full w-full object-cover" loading="lazy" decoding="async" />
      )}
      {/* The site's focus ring is drawn outside a control, where the film's
          rounded box cuts it off, so this one is drawn inside the picture. */}
      <span
        className={`absolute inset-0 transition-colors group-focus-visible:shadow-[inset_0_0_0_4px_#7dd87d,inset_0_0_0_6px_#0a3d1f] ${
          picture ? "bg-black/20 group-hover:bg-black/30" : "group-hover:bg-black/20"
        }`}
      />
      <span
        // tap-audit-ok: inside the button itself; a tap here plays the film
        className="absolute inset-0 flex flex-col items-center justify-center"
      >
        <span className="flex h-16 w-16 items-center justify-center rounded-full bg-[#7dd87d] shadow-lg transition-transform group-hover:scale-110 md:h-20 md:w-20">
          <Play className="ml-1 h-8 w-8 text-[#1a472a] md:h-10 md:w-10" fill="#1a472a" aria-hidden="true" />
        </span>
        {children}
      </span>
    </button>
  );
}
