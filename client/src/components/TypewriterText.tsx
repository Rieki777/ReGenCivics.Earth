/**
 * A line that types itself out once it is on screen.
 *
 * The whole line is there from the start, with the part still to come
 * invisible, so every word already stands where it will stand and nothing
 * below it moves. Typed into an empty box, it pushed /team down five times in
 * its first four seconds on a phone (2026-12-25). A screen reader gets the
 * line once and whole, and with reduced motion it simply stands there.
 */
import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { whenSeen } from "@/lib/whenSeen";

interface TypewriterTextProps {
  text: string;
  className?: string;
  /** Milliseconds for each letter. */
  speed?: number;
  /** Milliseconds before the first one. */
  delay?: number;
  /** A phrase of the line that has a look of its own. */
  highlight?: { phrase: string; className: string };
}

export function TypewriterText({ text, className, speed = 50, delay = 500, highlight }: TypewriterTextProps) {
  const still = useReducedMotion();
  const line = useRef<HTMLSpanElement>(null);
  const [onScreen, setOnScreen] = useState(false);
  const [typed, setTyped] = useState(0);
  const shown = still ? text.length : typed;

  useEffect(() => (line.current ? whenSeen(line.current, () => setOnScreen(true)) : undefined), []);

  useEffect(() => {
    if (!onScreen || still) return;
    let letters: ReturnType<typeof setInterval> | undefined;
    const start = setTimeout(() => {
      let count = 0;
      letters = setInterval(() => {
        count += 1;
        setTyped(count);
        if (count >= text.length) clearInterval(letters);
      }, speed);
    }, delay);
    return () => {
      clearTimeout(start);
      clearInterval(letters);
    };
  }, [onScreen, still, text, speed, delay]);

  const at = highlight ? text.indexOf(highlight.phrase) : -1;
  const parts = at < 0 || !highlight
    ? [{ words: text, look: "" }]
    : [
        { words: text.slice(0, at), look: "" },
        { words: highlight.phrase, look: highlight.className },
        { words: text.slice(at + highlight.phrase.length), look: "" },
      ];
  const caret = onScreen && shown < text.length && (
    // No width of its own, or the line would break differently while it types.
    <span className="relative"><span className="absolute left-0 animate-pulse text-[#7dd87d]">|</span></span>
  );

  let before = 0;
  return (
    <span ref={line} className={className}>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">
        {parts.map(({ words, look }, i) => {
          const here = Math.min(words.length, Math.max(0, shown - before));
          const caretHere = shown >= before && shown < before + words.length;
          before += words.length;
          return (
            <span key={i} className={look || undefined}>
              {words.slice(0, here)}
              {caretHere && caret}
              <span className="invisible">{words.slice(here)}</span>
            </span>
          );
        })}
      </span>
    </span>
  );
}

export default TypewriterText;
