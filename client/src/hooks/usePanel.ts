/**
 * usePanel. What a hand-made pop-up panel owes someone on a keyboard: focus
 * moves into it and stays there, Escape closes it, and focus goes back to
 * whatever opened it. The shared Dialog (components/ui/dialog.tsx) does all of
 * this already, so prefer it for anything new.
 *
 *   const ref = usePanel(open, () => setOpen(false));
 *   <div ref={ref} role="dialog" aria-modal="true" aria-label="...">
 */
import { useEffect, useRef } from "react";
import { useFocusTrap } from "@/hooks/useFocusTrap";

export function usePanel(open: boolean, onClose: () => void) {
  const ref = useFocusTrap(open);
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; });
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      // A list or menu open inside the panel takes the first Escape for itself.
      if (e.key !== "Escape" || e.defaultPrevented) return;
      close.current();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);
  return ref;
}
