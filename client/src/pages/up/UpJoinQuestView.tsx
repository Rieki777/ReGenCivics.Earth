import { useEffect, useRef, type ReactNode } from "react";

/**
 * Join a Quest, at the top of its page. The server draws this before anyone
 * knows who is looking (UpQuestView.tsx), so it may import only react, and its
 * two faces take the same space: the button and "You've joined" share one slot
 * as wide as the wider of them, and the line below is always one line high.
 * Nothing moves when the sign-in and the count arrive. A press before the app
 * is there waits for it (shared/upEarlyPress.ts).
 */
export type JoinQuest = {
  slug: string;
  joined: boolean;
  /** How many have joined, or null until it is known. Never who. */
  count: number | null;
  busy?: boolean;
  onJoin?: () => void;
  onLeave?: () => void;
};

const JOIN = "Join this Quest";
const JOINED = "You've joined";

/** The count, only above 0, or what a reader needs before pressing. */
function joinLine({ joined, count }: Pick<JoinQuest, "joined" | "count">): string {
  if (joined) {
    // Their own place may not be in the count yet.
    const others = Math.max(0, (count ?? 0) - 1);
    if (count === null) return "You're in.";
    return others === 0 ? "You're the first." : `You and ${others} ${others === 1 ? "other" : "others"}.`;
  }
  if (!count) return "Open to everyone. Leave any time.";
  return count === 1 ? "1 person has joined." : `${count} people have joined.`;
}

export function UpJoinQuestView({ slug, joined, count, busy = false, onJoin, onLeave, children }: JoinQuest & { children?: ReactNode }) {
  const slot = useRef<HTMLSpanElement>(null);
  const pressed = useRef(false);
  // Whichever face takes the pressed one's place takes the keyboard with it.
  // Joining from a mission's card changes this too, and leaves focus there.
  useEffect(() => {
    if (!pressed.current) return;
    pressed.current = false;
    (slot.current?.firstElementChild as HTMLElement | null)?.focus({ preventScroll: true });
  }, [joined]);
  const press = (act?: () => void) => () => {
    if (busy) return;
    pressed.current = true;
    act?.();
  };
  return (
    <div className="up-join">
      <div className="up-join-row">
        <span className="up-join-slot" ref={slot} data-other={joined ? JOIN : JOINED}>
          {joined ? (
            <span className="up-join-on" tabIndex={-1}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="12" /><path d="M6.8 12.4l3.5 3.5 7-7.4" /></svg>
              {JOINED}
            </span>
          ) : (
            <button type="button" className="up-btn up-btn-lg" data-up-early={`join:${slug}`} aria-busy={busy || undefined} onClick={press(onJoin)}>{JOIN}</button>
          )}
        </span>
        {children}
      </div>
      <p className="up-join-line">
        <span>{joinLine({ joined, count })}</span>
        {joined && (
          <button type="button" className="up-join-leave no-touch-extend" aria-busy={busy || undefined} onClick={press(onLeave)}>Leave this Quest</button>
        )}
      </p>
    </div>
  );
}
