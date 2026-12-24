/**
 * useGiveFocusBack. For a window built on Radix or vaul directly, opened by a
 * button of our own (`open` set by state, no Trigger). On closing, Radix sends
 * focus to its Trigger; without one, focus falls to the top of the page and
 * someone on a keyboard starts over. This remembers what opened the window and
 * goes back. The shared dialog, sheet and alert do it themselves
 * (components/ui/opener.tsx).
 *
 *   const focus = useGiveFocusBack();
 *   <Drawer.Content onOpenAutoFocus={focus.remember} onCloseAutoFocus={focus.giveBack}>
 */
import { useMemo, useRef } from "react";

export function useGiveFocusBack() {
  const opener = useRef<HTMLElement | null>(null);
  return useMemo(() => ({
    /** Runs before focus moves into the dialog. */
    remember: () => {
      opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    },
    giveBack: (e: Event) => {
      e.preventDefault();
      // A dialog opened on the way out, such as sign-in from the menu, has it already.
      if (document.activeElement && document.activeElement !== document.body) return;
      opener.current?.focus({ preventScroll: true });
    },
  }), []);
}
