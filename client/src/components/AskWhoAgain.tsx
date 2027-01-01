/**
 * Stands where "Sign in" or somebody's picture stands while nobody knows which
 * of the two it is (useAuth's `answerUnknown`). Pressed, it asks again. With no
 * signal asking gets nowhere, so it says that, and says it again when pressed:
 * in the header it is only an icon, and a press changed nothing to see.
 */
import { useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { onlineManager } from "@tanstack/react-query";
import { toast } from "sonner";
import { useTryAgain, type Question } from "@/components/DidNotLoad";

const NO_SIGNAL = "There is no signal just now. It comes by itself when there is.";

export function AskWhoAgain({ question, className, style, children }: {
  /** useAuth's `question`. Asked through it, so that drawing this asks nothing by itself. */
  question: Question;
  className: string;
  style?: CSSProperties;
  /**
   * Given "Try again", "Trying again" while it asks, or a sentence about the
   * signal, and the same in two words for a small button.
   */
  children: (words: string, short: string) => ReactNode;
}) {
  const { children: asking, onClick, ...button } = useTryAgain(question);
  const online = useSyncExternalStore(onlineManager.subscribe, () => onlineManager.isOnline());
  const noSignal = !!question.isPaused && !online;
  const words = noSignal ? NO_SIGNAL : asking;
  const name = `Your account didn't load. ${words}`;
  return (
    // The span takes no room. When the button goes, the keyboard goes on from
    // the box around its parent, which is then the account's own box.
    <span className="contents">
      <button
        {...button}
        onClick={() => {
          if (noSignal) toast(name, { id: "who-no-signal" });
          onClick();
        }}
        className={`${className} aria-disabled:cursor-wait aria-disabled:opacity-70`}
        style={style}
        aria-label={name}
        title={name}
      >
        {children(words, noSignal ? "No signal" : asking)}
      </button>
    </span>
  );
}
