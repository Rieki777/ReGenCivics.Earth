/**
 * An outside company's player, shown where the button that asked for it was.
 * Render it only after that press: as soon as it is on the page, the company
 * knows who is watching.
 */
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ExternalLink, Loader2 } from "lucide-react";

const LOADING = "Loading the film";
const STUCK = "This film isn't loading here.";
/** Nothing at all from the company by now: something is in the way. */
const STUCK_MS = 15_000;
/** The film most likely plays by now, and one slow part of the player's page is holding up its "load". */
const LOADED_MS = 30_000;

/** The film's own page, for somebody whose browser won't show the player. */
export type Elsewhere = { name: string; href: string };

/** For the eye only: the box around it carries the same words as its name. */
export function FilmLoading() {
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute left-3 top-3 flex items-center gap-2 rounded-full bg-[#0d2818]/85 px-3 py-1 text-sm font-semibold text-white"
    >
      <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" />
      {LOADING}
    </span>
  );
}

export function FilmStuck({ elsewhere }: { elsewhere: Elsewhere }) {
  return (
    <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-[#0d2818]/85 p-4 text-center">
      <p className="font-semibold text-white">{STUCK}</p>
      <a
        href={elsewhere.href}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#7dd87d] px-5 font-bold text-[#1a472a] hover:bg-[#9de89d]"
      >
        Watch it on {elsewhere.name}
        <ExternalLink className="h-4 w-4" aria-hidden="true" />
      </a>
    </div>
  );
}

/**
 * The box a player fills. On a slow phone line the player takes ten seconds to
 * come, so until then the film's still stays and a line says it is loading. If
 * a content blocker stops it, or nothing comes, the box says so and links to
 * the film's own page.
 *
 * The keyboard waits here too, since the button that had it is gone. It moves
 * into the player once the player's page has loaded: a frame focused earlier
 * looks focused and gets no keys. Somebody typing elsewhere, or already inside
 * the player, keeps their place.
 */
export function PlayerBox({ picture, elsewhere, children }: { picture?: string | null; elsewhere: Elsewhere; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState<"loading" | "stuck" | "there">("loading");
  useLayoutEffect(() => {
    const el = box.current!;
    // Nobody has it, or the window around the film does (the welcome).
    if (document.activeElement?.contains(el)) el.focus({ preventScroll: true });
    const loaded = ({ target }: Event) => {
      // YouTube's script puts its frame there empty, and gives it an address after.
      if (!(target instanceof HTMLIFrameElement) || !target.src) return;
      // Chrome folds a frame up when a content blocker stops it.
      const folded = el.offsetHeight > 0 && target.offsetHeight === 0;
      setStage(folded ? "stuck" : "there");
      if (document.activeElement === el) target.focus({ preventScroll: true });
    };
    // A frame's "load" doesn't bubble up, so it is heard on its way down.
    el.addEventListener("load", loaded, true);
    const stillLoading = (then: "stuck" | "there") => setStage((now) => (now === "loading" ? then : now));
    const timers = [
      window.setTimeout(() => {
        // Until something arrives a frame holds an empty page of ours, which we may look into.
        if (el.querySelector("iframe")?.contentDocument) stillLoading("stuck");
      }, STUCK_MS),
      window.setTimeout(() => stillLoading("there"), LOADED_MS),
    ];
    return () => {
      el.removeEventListener("load", loaded, true);
      timers.forEach((t) => window.clearTimeout(t));
    };
  }, []);
  const words = { loading: LOADING, stuck: STUCK, there: undefined }[stage];
  return (
    <div
      ref={box}
      // A new version of the site waits for it (lib/playing.ts).
      data-film=""
      tabIndex={-1}
      role={words && "group"}
      aria-label={words}
      onKeyDown={(e) => {
        // Space means play or pause here. Before the player can hear it, it would scroll the film away.
        if (e.key === " " && e.target === e.currentTarget) e.preventDefault();
      }}
      // scheme-light: on a page with a dark colour scheme Safari paints an empty frame solid white, over the still.
      className="scheme-light relative h-full w-full bg-cover bg-center"
      style={picture ? { backgroundImage: `url(${JSON.stringify(picture)})` } : undefined}
    >
      {/* First, so Tab meets the way on before the empty frame. */}
      {stage === "stuck" && <FilmStuck elsewhere={elsewhere} />}
      {children}
      {stage === "loading" && <FilmLoading />}
    </div>
  );
}

export function PlayerFrame({
  src,
  title,
  picture,
  elsewhere,
}: {
  src: string;
  title: string;
  /** The film's still, shown until the player is there. */
  picture?: string | null;
  elsewhere: Elsewhere;
}) {
  return (
    <PlayerBox picture={picture} elsewhere={elsewhere}>
      <iframe
        src={src}
        title={title}
        className="h-full w-full border-0"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
        allowFullScreen
      />
    </PlayerBox>
  );
}
