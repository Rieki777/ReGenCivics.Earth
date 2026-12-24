/**
 * Where focus goes when a window closes.
 *
 * Radix sends it back to its own Trigger. Most of our windows have none: a
 * button of ours opens them through state. Focus then fell to the top of the
 * page, and someone on a keyboard or a screen reader started over after every
 * window (WCAG 2.4.3). The shared dialog, sheet and alert remember what opened
 * them and give focus back to it.
 */
import * as React from "react";

let pressed: HTMLElement | null = null;
if (typeof document !== "undefined") {
  // Safari doesn't focus a button that is clicked, so what was pressed stands in.
  document.addEventListener("click", (e) => {
    pressed = e.target instanceof Element ? e.target.closest<HTMLElement>("a[href], button, summary, [role=button], [tabindex]") : null;
  }, true);
}

/** The button of the menu or small panel that `el` is in: they are gone when the window closes, it isn't. */
function buttonBehind(el: HTMLElement): HTMLElement | null {
  const controls = [...document.querySelectorAll<HTMLElement>("[aria-controls]")];
  for (let box = el.parentElement; box; box = box.parentElement) {
    const id = box.id;
    const button = id ? controls.find((c) => c.getAttribute("aria-controls") === id && !box!.contains(c)) : undefined;
    if (button) return button;
  }
  return null;
}

/** What to go back to, best first. */
function openers(): HTMLElement[] {
  const active = document.activeElement;
  const from = active instanceof HTMLElement && active !== document.body ? active : pressed;
  return from ? [from, buttonBehind(from)].filter((el): el is HTMLElement => el !== null) : [];
}

/** Drawn inside the window, so it reads the page before anything in the window takes focus. */
export function RememberOpener({ into }: { into: React.RefObject<HTMLElement[]> }) {
  const [from] = React.useState(openers);
  React.useLayoutEffect(() => {
    into.current = from;
  }, [from, into]);
  return null;
}

/** `into` for RememberOpener, and the handler for the window's onCloseAutoFocus. */
export function useOpener(own?: (event: Event) => void) {
  const into = React.useRef<HTMLElement[]>([]);
  const onCloseAutoFocus = (event: Event) => {
    own?.(event);
    if (event.defaultPrevented) return;
    // What was pressed in the window opened something else, which has focus by now.
    const active = document.activeElement;
    if (active && active !== document.body) return event.preventDefault();
    const back = into.current.find((el) => el.isConnected);
    if (!back) return; // Radix's own Trigger, when there is one
    event.preventDefault();
    back.focus({ preventScroll: true });
  };
  return { into, onCloseAutoFocus };
}
